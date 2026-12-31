"""AI interpretation service (TJ-031.20 / E0428, Lane B).

AI INTERPRETS ONLY, behind the enablement gate.

- Every service function takes an injected ``call_fn`` with the
  contract Lane A implements in ``ai_call_manager.py``::

      complete_text(prompt, *, system=None, max_tokens=384,
                    timeout_s=20.0) -> AiCallResult

  ``call_fn`` defaults to ``None``. When it is ``None`` -- or when
  AI is not enabled -- the service returns the honest ``not_enabled``
  shape with zero model calls. It never calls a model on its own.
- ``ai_call_manager`` is NEVER imported at module import time: it is
  imported lazily inside :func:`resolve_call_fn` /
  :func:`is_ai_enabled`, with a fallback to ``not_enabled``, because
  Lane A builds it in parallel and it may not exist yet.
- The service never recomputes a chart and never modifies a
  deterministic result: it only builds a prompt from the
  deterministic payload it is given (see ``ai_interpret_prompts``),
  calls ``call_fn`` once, validates the reply, and returns the
  interpretation beside the untouched deterministic facts.
- On model failure or reply-validation failure the deterministic
  result stays intact: the response is ``degraded`` with an honest
  notice and no model text.
- No real model calls happen in this module's tests: every test uses
  an injected mock ``call_fn``, clearly labelled as a test double.
"""
import asyncio
import dataclasses
import importlib
import inspect

from .ai_xiyong_refusal import A_SCENES, reviewed_quote_records, text_admitted

from .ai_interpret_prompts import (
    SCENES,
    InterpretValidationError,
    attach_citation_titles,
    build_interpret_prompt,
    copy_facts_for_basis,
    extract_domain_facts,
    extract_dream_facts,
    extract_scenario_facts,
    verify_interpretation_text,
)

NOT_ENABLED_MESSAGE = "AI 解读尚未启用。确定性结果不受影响。"
DEGRADED_MESSAGE = "AI 解读暂时不可用，确定性结果不受影响，请稍后再试。"
INTERPRETED_MESSAGE = "AI 解读仅供文化参考，不代表对个人未来的判断；确定性结果如上。"
_NO_FACT_MESSAGE = "没有可供 AI 解读的确定性依据，确定性结果不受影响。"
_A_DEGRADED_REASONS = frozenset((
    "unreviewed_bazi_ai_text", "empty_text", "forbidden_content",
    "citation_not_verbatim", "unknown_classical_title",
    "no_deterministic_facts", "call_failed: error", "call_failed: timeout",
    "call_failed: rate_limited", "call_failed: RuntimeError",
    "ai_interpretation_not_available",
))
MAX_MODEL_TOKENS = 384
MODEL_TIMEOUT_S = 20.0


@dataclasses.dataclass
class AiCallResult:
    """One controlled model call result (the Lane A contract).

    ``status`` is ``"ok"`` on success, otherwise a failure kind
    (``"error"``, ``"timeout"``, ``"rate_limited"``). ``text`` is
    the model reply on success, else ``None``.
    """

    text: str | None = None
    status: str = "ok"
    model: str | None = None
    error: str | None = None


def normalize_call_result(raw):
    """Normalize whatever ``call_fn`` returned into an AiCallResult.

    Accepts an AiCallResult, a dict with ``text``/``status`` keys, or
    a plain string (treated as a successful reply). Anything else is
    a failed call, never a silent success.
    """
    if isinstance(raw, AiCallResult):
        return raw
    if isinstance(raw, dict):
        text = raw.get("text")
        error = raw.get("error")
        if isinstance(error, str) and error:
            return AiCallResult(text=None, status="error", error=error,
                                model=raw.get("model")
                                if isinstance(raw.get("model"), str)
                                else None)
        return AiCallResult(
            text=text if isinstance(text, str) else None,
            status=str(raw.get("status") or
                       ("ok" if isinstance(text, str) else "error")),
            model=raw.get("model") if isinstance(
                raw.get("model"), str) else None,
            error=None,
        )
    # Lane A's AiCallResult (ai_call_manager.py): success is
    # ``error is None`` with non-empty ``text``; failure carries
    # ``error`` and empty text. Duck-typed so either result class
    # normalizes the same way.
    text = getattr(raw, "text", None)
    error = getattr(raw, "error", None)
    if isinstance(text, str) or isinstance(error, str):
        if isinstance(error, str) and error:
            lowered = error.lower()
            if "timeout" in lowered:
                status = "timeout"
            elif "rate" in lowered or "429" in lowered:
                status = "rate_limited"
            else:
                status = "error"
            return AiCallResult(text=None, status=status, error=error,
                                model=getattr(raw, "model", None)
                                if isinstance(getattr(raw, "model", None),
                                              str) else None)
        return AiCallResult(text=text if isinstance(text, str) else None,
                            status="ok",
                            model=getattr(raw, "model", None)
                            if isinstance(getattr(raw, "model", None), str)
                            else None)
    if isinstance(raw, str):
        return AiCallResult(text=raw, status="ok")
    return AiCallResult(text=None, status="error",
                        error="unexpected_call_result")


def resolve_call_fn():
    """Lazily resolve Lane A's ``complete_text`` callable, or None.

    Tries the names Lane A may expose; when the module does not exist
    yet (parallel lane) or exposes none of them, returns None and the
    caller stays in the ``not_enabled`` shape. Never raises.
    """
    try:
        manager = importlib.import_module(".ai_call_manager", __package__)
    except ImportError:
        return None
    except Exception:
        return None
    for name in ("get_call_fn", "get_complete_text_fn", "create_call_fn"):
        factory = getattr(manager, name, None)
        if callable(factory):
            try:
                candidate = factory()
            except Exception:
                return None
            return candidate if callable(candidate) else None
    direct = getattr(manager, "complete_text", None)
    return direct if callable(direct) else None


def is_ai_enabled():
    """Whether the centralized AI gate reports AI as enabled.

    False unless Lane A's manager exists AND reports enabled. The
    gate stays closed by default: no manager, no enablement, no
    model call. The manager's checker is ``is_ai_enabled`` (the
    contract name); ``is_enabled`` is accepted as a legacy alias.
    """
    try:
        manager = importlib.import_module(".ai_call_manager", __package__)
    except Exception:
        return False
    checker = getattr(manager, "is_ai_enabled", None)
    if not callable(checker):
        checker = getattr(manager, "is_enabled", None)
    if not callable(checker):
        return False
    try:
        return bool(checker())
    except Exception:
        return False


def get_vendor_status():
    """Lazily read Lane A's vendor status, or None when unavailable.

    Lane A's ``get_vendor_status`` returns a per-vendor list; this
    returns only an allowlisted, secret-free summary of that list
    (names, access flags, model ids, quota strings, notes). When the
    manager does not exist or provides nothing, returns None and the
    caller shows an honest unavailable state; values are never
    invented.
    """
    try:
        manager = importlib.import_module(".ai_call_manager", __package__)
    except Exception:
        return None
    getter = getattr(manager, "get_vendor_status", None)
    if not callable(getter):
        return None
    try:
        raw = getter()
    except Exception:
        return None
    vendors = []
    entries = raw if isinstance(raw, list) else [raw]
    for entry in entries:
        if not isinstance(entry, dict):
            continue
        item = {}
        name = entry.get("name")
        if isinstance(name, str) and name:
            item["name"] = name
        if isinstance(entry.get("access_ok"), bool):
            item["access_ok"] = entry["access_ok"]
        models = entry.get("models")
        if isinstance(models, list):
            item["models"] = [str(model) for model in models
                              if isinstance(model, str)][:12]
        for key in ("quota", "balance", "expiry", "notes"):
            value = entry.get(key)
            if isinstance(value, str) and value:
                item[key] = value[:200]
        if item:
            vendors.append(item)
    return {"vendors": vendors} if vendors else None


def not_enabled_result(scene, basis=None):
    """The honest disabled shape: enabled False, zero model calls."""
    return {
        "scene": scene,
        "status": "not_enabled",
        "enabled": False,
        "text": None,
        "citations": [],
        "notice": NOT_ENABLED_MESSAGE,
        "model_calls": 0,
        "reason": None,
        "basis": basis if isinstance(basis, dict) else {},
    }


def _degraded_result(scene, basis, reason):
    """Model failure / rejected reply: no model text, facts intact."""
    if scene in A_SCENES and reason not in _A_DEGRADED_REASONS:
        reason = "ai_interpretation_not_available"
    return {
        "scene": scene,
        "status": "degraded",
        "enabled": True,
        "text": None,
        "citations": [],
        "notice": DEGRADED_MESSAGE,
        "model_calls": 1,
        "reason": reason,
        "basis": basis if isinstance(basis, dict) else {},
    }


def _basis_for(scene, deterministic, *, evidence=None):
    """Deterministic display context; A-scene prompts use a narrower slice."""
    if scene == "dream":
        facts, _ = extract_dream_facts(deterministic)
        return copy_facts_for_basis(facts)
    if SCENES[scene]["kind"] == "scenario":
        return copy_facts_for_basis(extract_scenario_facts(deterministic))
    chart = deterministic.get("chart") if isinstance(deterministic, dict) \
        else None
    return copy_facts_for_basis(extract_domain_facts(chart or {}))


async def _run_call(call_fn, system, prompt):
    """Run one injected call, sync or async, normalizing the result."""
    raw = call_fn(prompt, system=system, max_tokens=MAX_MODEL_TOKENS,
                  timeout_s=MODEL_TIMEOUT_S)
    if inspect.isawaitable(raw):
        raw = await raw
    return normalize_call_result(raw)


async def interpret_scene(scene, deterministic, *, call_fn=None,
                          ai_enabled=False, evidence=None, dream_text=None):
    """Interpret one scene's deterministic result with AI (or refuse).

    ``scene`` is one of :data:`SCENES`; ``deterministic`` is the real
    scenario result / domain execution / dream retrieval for that
    scene. With ``call_fn`` None or ``ai_enabled`` False the honest
    ``not_enabled`` shape is returned with zero model calls and the
    deterministic payload is never sent anywhere. With AI enabled
    exactly one model call is made; its reply is validated against
    the hard rules (see ``ai_interpret_prompts``) and any failure
    degrades to an honest notice with the deterministic result
    intact. The returned ``basis`` is the allowlisted facts the
    prompt was built from.
    """
    if scene not in SCENES:
        raise ValueError(f"unsupported_scene: {scene}")
    basis = _basis_for(scene, deterministic, evidence=evidence)
    if call_fn is None or not ai_enabled:
        return not_enabled_result(scene, basis)
    try:
        system, prompt, evidence_texts, allowed_titles = \
            build_interpret_prompt(scene, deterministic,
                                   evidence=evidence,
                                   dream_text=dream_text)
    except ValueError as error:
        # No reviewed interpretation / no deterministic facts: there
        # is nothing honest for the model to interpret, so no call
        # is made at all.
        return {
            "scene": scene,
            "status": "degraded",
            "enabled": True,
            "text": None,
            "citations": [],
            "notice": _NO_FACT_MESSAGE,
            "model_calls": 0,
            "reason": (str(error) if scene not in A_SCENES or str(error) in _A_DEGRADED_REASONS
                       else "ai_interpretation_not_available"),
            "basis": basis,
        }
    try:
        result = await _run_call(call_fn, system, prompt)
    except Exception as error:
        return _degraded_result(scene, basis, f"call_failed: {type(error).__name__}")
    if result.status != "ok" or not isinstance(result.text, str) \
            or not result.text.strip():
        return _degraded_result(
            scene, basis,
            f"call_failed: {result.status or 'error'}")
    if scene in A_SCENES:
        records = reviewed_quote_records(deterministic, evidence)
        evidence_texts = [record["original_text"] for record in records.values()]
        allowed_titles = {record["classic_title"].removeprefix("《").removesuffix("》")
                          for record in records.values()}
    try:
        citations = verify_interpretation_text(
            result.text, evidence_texts=evidence_texts,
            allowed_titles=allowed_titles, scene=scene,
            deterministic=deterministic, evidence=evidence)
    except InterpretValidationError as error:
        return _degraded_result(scene, basis, error.code)
    evidence_map = evidence
    if evidence_map is None and scene == "dream":
        _, evidence_map = extract_dream_facts(deterministic)
    if scene in A_SCENES:
        evidence_map = reviewed_quote_records(deterministic, evidence)
    citations = attach_citation_titles(citations, evidence_map or {})
    return {
        "scene": scene,
        "status": "interpreted",
        "enabled": True,
        "text": result.text.strip(),
        "citations": citations,
        "notice": INTERPRETED_MESSAGE,
        "model_calls": 1,
        "reason": None,
        "basis": basis,
    }


# --- Public projection allowlist (additive) ---------------------------
#
# The public projection keeps exactly this shape for a result-level
# ``ai_interpretation`` key, and only on the scenario pages that may
# carry one. Anything else is stripped by project_execution.

_PUBLIC_AI_INTERPRETATION_STATUSES = ("not_enabled", "interpreted",
                                      "degraded")
_PUBLIC_AI_INTERPRETATION_KEYS = frozenset({
    "scene", "status", "enabled", "text", "citations", "notice",
    "model_calls", "reason", "basis",
})
_PUBLIC_AI_CITATION_KEYS = frozenset({"quote", "source_title"})
AI_INTERPRETATION_SCENARIOS = ("bazi-profile", "career", "romance",
                               "compatibility", "life",
                               # TJ-031.36 (E0446): the four period
                               # scenes. Keep in sync with the
                               # allowlist tuple in
                               # public_projection.project_execution.
                               "daily", "weekly", "monthly", "yearly")


def is_valid_public_ai_interpretation(value, *, expected_scene=None,
                                      deterministic=None, evidence=None):
    """True when ``value`` is exactly the public AI-interpretation shape."""
    if not isinstance(value, dict):
        return False
    if set(value.keys()) - _PUBLIC_AI_INTERPRETATION_KEYS:
        return False
    if value.get("scene") not in SCENES:
        return False
    if expected_scene is not None and value["scene"] != expected_scene:
        return False
    if value.get("status") not in _PUBLIC_AI_INTERPRETATION_STATUSES:
        return False
    if not isinstance(value.get("enabled"), bool):
        return False
    text = value.get("text")
    if text is not None and not isinstance(text, str):
        return False
    if value.get("status") == "interpreted" and not (text or "").strip():
        return False
    citations = value.get("citations")
    if not isinstance(citations, list):
        return False
    for citation in citations:
        if not isinstance(citation, dict):
            return False
        if set(citation.keys()) - _PUBLIC_AI_CITATION_KEYS:
            return False
        if not isinstance(citation.get("quote"), str) \
                or not citation["quote"]:
            return False
        if not isinstance(citation.get("source_title"), str):
            return False
    if not isinstance(value.get("notice"), str) or not value["notice"]:
        return False
    if not isinstance(value.get("model_calls"), int) \
            or value["model_calls"] < 0:
        return False
    reason = value.get("reason")
    if reason is not None and not isinstance(reason, str):
        return False
    if not isinstance(value.get("basis"), dict):
        return False
    if value["scene"] in A_SCENES:
        status = value["status"]
        if status == "not_enabled":
            return (value["enabled"] is False and value["model_calls"] == 0
                    and text is None and citations == [] and reason is None
                    and value["notice"] == NOT_ENABLED_MESSAGE)
        if status == "degraded":
            return (value["enabled"] is True and value["model_calls"] in (0, 1)
                    and text is None and citations == []
                    and reason in _A_DEGRADED_REASONS
                    and value["notice"] in (DEGRADED_MESSAGE, _NO_FACT_MESSAGE))
        if not (value["enabled"] is True and value["model_calls"] == 1
                and reason is None and value["notice"] == INTERPRETED_MESSAGE):
            return False
        if not text_admitted(value["scene"], text, deterministic, evidence):
            return False
        # Recheck the complete final text and each quote against the
        # real request, not an echoed basis or model-provided citation.
        records = reviewed_quote_records(deterministic, evidence)
        titles = {record["classic_title"].removeprefix("《").removesuffix("》")
                  for record in records.values()}
        try:
            verified = verify_interpretation_text(
                text, evidence_texts=[r["original_text"] for r in records.values()],
                allowed_titles=titles, scene=value["scene"],
                deterministic=deterministic, evidence=evidence)
        except InterpretValidationError:
            return False
        if citations != attach_citation_titles(verified, records):
            return False
    return True


def to_public_ai_interpretation(value, *, expected_scene=None,
                                deterministic=None, evidence=None):
    """Allowlist projection of a validated AI-interpretation value."""
    if not is_valid_public_ai_interpretation(
            value, expected_scene=expected_scene,
            deterministic=deterministic, evidence=evidence):
        raise ValueError("invalid_public_ai_interpretation")
    return {
        "scene": value["scene"],
        "status": value["status"],
        "enabled": value["enabled"],
        "text": value.get("text"),
        "citations": [{"quote": item["quote"],
                       "source_title": item["source_title"]}
                      for item in value["citations"]],
        "notice": value["notice"],
        "model_calls": value["model_calls"],
        "reason": value.get("reason"),
        # A-scene candidates never get to inject their own structured
        # basis into the public envelope. Rebuild it from the same
        # server execution (possibly empty for older envelopes).
        "basis": (_basis_for(value["scene"], deterministic, evidence=evidence)
                  if value["scene"] in A_SCENES
                  else copy_facts_for_basis(value["basis"])),
    }
