"""Public response boundary: preserve chart facts without internal knowledge IDs.

Identifiers in this projection are response-local display ordinals, not hashes,
persistent database keys, or stable pointers into the private knowledge graph.

TJ-011.3: Strength adjudication display policy is enforced here as the
last line of defense. Even if a research-only strength assessment somehow
reaches this layer, it will not be exposed publicly unless the variant is
in the server-side PUBLIC_STRENGTH_VARIANTS allowlist.
"""
import copy
import importlib
from datetime import datetime
from zoneinfo import ZoneInfo

from .bazi_strength_display import get_display_decision
from .public_text import clean_public_value

# B014: ziwei/qimen/fengshui join the public execution gate (connection only;
# engines already exist with real tests). Out-of-scope tools stay out.
PUBLIC_EXECUTION_DOMAINS = frozenset({'bazi', 'liuyao', 'yijing', 'liuren',
                                      'ziwei', 'qimen', 'fengshui'})
PUBLIC_SCENARIO_STATES = frozenset({'production', 'production_limited'})

_PRIVATE_KEYS = frozenset({
    'canonical_path', 'canonical_paths', 'source_path', 'source_paths',
    'content_path', 'file_path', 'repository', 'repository_url', 'repo_url',
    'commit', 'commit_sha', 'sha256', 'manifest', 'source_refs', 'source_ref',
    'source_url', 'source_id', 'source_ids', 'source_file', 'source_record_id',
    'locator', 'provenance', 'archive_path', 'path', 'retrieval',
    'retrieved_chunks', 'raw_evidence', 'evidence', 'trace', 'rule_matches',
})
_RULE_KEYS = frozenset({'rule_id', 'derived_from_rule_id', 'source_rule_id', 'gate_rule_id'})
_RULE_LIST_KEYS = frozenset({'rule_ids', 'derived_from_rule_ids', 'execution_rule_ids', 'source_rule_ids',
                              'reviewed_rule_ids'})
_EVIDENCE_LIST_KEYS = frozenset({'evidence_ids'})


class _Aliases:
    def __init__(self, evidence):
        self.evidence = {str(key): f'E{index:02d}' for index, key in enumerate(evidence, 1)}
        self.rules = {}

    def rule(self, value):
        if not isinstance(value, str):
            return None
        if value not in self.rules:
            self.rules[value] = f'R{len(self.rules) + 1:02d}'
        return self.rules[value]

    def evidence_id(self, value):
        # Unbound evidence IDs must not reach a public JSON response.
        return self.evidence.get(str(value))


def _public_facts(value, aliases):
    """Recursively remove private provenance without changing calculated facts."""
    if isinstance(value, list):
        return [_public_facts(item, aliases) for item in value]
    if isinstance(value, dict):
        output = {}
        for key, item in value.items():
            if key in _PRIVATE_KEYS:
                continue
            if key in _RULE_KEYS:
                output[key] = aliases.rule(item)
            elif key == 'reviewed_rule_ids' and (not isinstance(item, list)
                    or any(not isinstance(x, str) or not x.strip() for x in item)):
                # This actual public API projection cannot rely on a
                # separate envelope diagnostic. Withhold a malformed
                # registry field, not an invented empty reviewed list.
                continue
            elif key in _RULE_LIST_KEYS and isinstance(item, list):
                output[key] = [aliases.rule(x) for x in item if isinstance(x, str)]
            elif key in _EVIDENCE_LIST_KEYS and isinstance(item, list):
                output[key] = [aliases.evidence_id(x) for x in item
                               if aliases.evidence_id(x) is not None]
            else:
                output[key] = _public_facts(item, aliases)
        return output
    return copy.deepcopy(value)


def rule_aliases_for_facts(facts):
    """Return the same first-seen rule registry used by public fact projection.

    The rule and evidence registries are independent; collecting rule aliases
    does not expose an evidence record or need a private evidence map.
    """
    aliases = _Aliases({})
    _public_facts(facts, aliases)
    return dict(aliases.rules)


def _compatibility_hits_match(presentation, projected_result):
    """A lifted compatibility matrix is released only if its copy matches."""
    try:
        inner = presentation['sections'][1]['facts'][
            'cross_pillar_relation_matrix']['hits']
        outer = projected_result['cross_relation_matrix']['hits']
        return (isinstance(inner, list) and isinstance(outer, list)
                and inner == outer)
    except (KeyError, IndexError, TypeError):
        return False


def project_evidence(evidence, aliases):
    output = {}
    for original_id, ref in evidence.items():
        public_id = aliases.evidence_id(original_id)
        title = str(ref.get('classic_title') or '')
        text = str(ref.get('original_text') or '')
        output[public_id] = {
            'classic_title': title[:120],
            'original_text': text[:120],
            'evidence_level': str(ref.get('evidence_level') or '')[:24],
            # TJ-031.5 (Track C LOW-1): the 120-char cap above is a
            # public-boundary size limit, not the complete citation.
            # Flag every truncated field explicitly so a projected
            # excerpt is never presented as the full original text.
            'classic_title_excerpt': len(title) > 120,
            'original_text_excerpt': len(text) > 120,
        }
    return output


# TJ-031.5 (Track C LOW-3): the liuyao 'judgment' field carries the
# verbatim Zhouyi hexagram text from the reviewed classic corpus, not
# an adjudicated verdict about the querent. The field name is kept
# (the public page and existing consumers read it), and its scope is
# stated explicitly beside it in the public projection.
_LIUYAO_JUDGMENT_SCOPE = 'verbatim_classical_hexagram_text_not_a_verdict'

# TJ-031.14: the liuyao 'special_use' field (Qian Yongjiu / Kun Yongliu,
# present only when all six lines move) is likewise verbatim text from
# the reviewed classic corpus. State its scope beside the field in the
# same way, so it is never presented as an adjudicated verdict either.
_LIUYAO_SPECIAL_USE_SCOPE = 'verbatim_classical_special_use_text_not_a_verdict'


def _annotate_judgment_scope(node):
    if isinstance(node, dict):
        classic = node.get('zhouyi_classic')
        if isinstance(classic, dict):
            for part in ('original', 'changed'):
                entry = classic.get(part)
                if isinstance(entry, dict) and isinstance(entry.get('judgment'), str):
                    entry['judgment_scope'] = _LIUYAO_JUDGMENT_SCOPE
            original_entry = classic.get('original')
            if (isinstance(original_entry, dict)
                    and isinstance(original_entry.get('special_use'), dict)):
                original_entry['special_use_scope'] = _LIUYAO_SPECIAL_USE_SCOPE
        for item in node.values():
            _annotate_judgment_scope(item)
    elif isinstance(node, list):
        for item in node:
            _annotate_judgment_scope(item)


def _apply_strength_display_policy(chart):
    """Apply TJ-011.3 display policy to chart's strength assessment.
    
    This is the wiring point for bazi_strength_display.get_display_decision().
    The variant, day_master, and month_branch are extracted from the
    server-computed chart data, never from client input.
    
    If the assessment is not authorized for public display, the
    classification is removed and replaced with a display state indicator.
    The full assessment details (blockers, evidence) are already stripped
    by _public_facts; this ensures the verdict itself doesn't leak.
    
    TJ-011.3 final fix: Also handles strength_factor_graph.overall_strength,
    which is a second projection path for the research conclusion
    (set in bazi_chart.py when strength_variant == ADJUDICATION_VARIANT).
    """
    from .bazi_strength_display import PUBLIC_STRENGTH_VARIANTS
    
    assessment = chart.get('strength_assessment')
    if isinstance(assessment, dict):
        _apply_policy_to_assessment(chart, assessment)
    
    # Second leak path: strength_factor_graph.overall_strength
    # Set in operations/bazi_chart.py when adjudication variant runs.
    graph = chart.get('strength_factor_graph')
    if isinstance(graph, dict):
        _apply_policy_to_factor_graph(graph)


def _apply_policy_to_assessment(chart, assessment):
    """Apply display policy to the strength_assessment dict."""
    # Trusted sources: variant from assessment (server-generated),
    # day_master/month_branch from computed pillars.
    variant = assessment.get('variant')
    day_master = None
    month_branch = None
    try:
        pillars = chart.get('pillars') or []
        if len(pillars) >= 3:
            day_pillar = pillars[2] if isinstance(pillars[2], dict) else {}
            month_pillar = pillars[1] if isinstance(pillars[1], dict) else {}
            day_stem = day_pillar.get('stem')
            month_br = month_pillar.get('branch')
            if isinstance(day_stem, dict):
                day_master = day_stem.get('value')
            elif isinstance(day_stem, str):
                day_master = day_stem
            if isinstance(month_br, dict):
                month_branch = month_br.get('value')
            elif isinstance(month_br, str):
                month_branch = month_br
    except (IndexError, AttributeError, TypeError):
        pass
    
    decision = get_display_decision(
        assessment,
        variant=variant,
        day_master=day_master,
        month_branch=month_branch,
    )
    
    if decision['may_display_classification']:
        assessment['display_state'] = 'public_result'
    else:
        assessment.pop('classification', None)
        assessment['display_state'] = decision['display_state']
        assessment['display_message'] = decision['user_message']
        for key in ('blockers', 'why_not_indeterminate', 'conflict_ids',
                    'unresolved_evidence', 'supported_classifications',
                    'decision_status'):
            assessment.pop(key, None)


def _apply_policy_to_factor_graph(graph):
    """Apply display policy to strength_factor_graph.
    
    TJ-011.3 final fix: The adjudication variant sets
    graph['overall_strength'] = assessment['classification'] in
    operations/bazi_chart.py. This is a second leak path that must
    be closed. When the graph's variant is not in the public allowlist,
    remove all adjudication-specific verdict fields.
    """
    from .bazi_strength_display import PUBLIC_STRENGTH_VARIANTS
    
    # Fail-closed: research verdict fields are removed unless the variant
    # is EXPLICITLY in the server-side public allowlist. A missing, empty,
    # or unknown variant must NOT bypass filtering.
    # Research verdict fields (set in operations/bazi_chart.py when
    # strength_variant == ADJUDICATION_VARIANT):
    _RESEARCH_GRAPH_FIELDS = ('overall_strength', 'variant_dependencies',
                              'adjudication_fact_ref')
    
    variant = graph.get('variant')
    
    # Explicitly authorized: leave untouched.
    if variant is not None and variant in PUBLIC_STRENGTH_VARIANTS:
        return
    
    # Check if any research verdict fields are present.
    has_research_fields = any(k in graph for k in _RESEARCH_GRAPH_FIELDS)
    if not has_research_fields:
        # Regular structural factor graph (root visibility, etc.):
        # no research verdicts to filter, pass through unchanged.
        return
    
    # Research fields present but not explicitly authorized:
    # strip them. This covers missing/empty/unknown/forged variants.
    for key in _RESEARCH_GRAPH_FIELDS:
        graph.pop(key, None)
    # Mark as research-filtered for transparency.
    # Structural factor data (root candidates, etc.) remains intact.
    graph['display_state'] = 'research_only'
    graph['display_message'] = "该结论尚在研究审核中，暂不公开展示"



def project_execution(data):
    # TJ-013.3 staged-opening phase 1 (adjudication E0371, implementation
    # E0372): the single scoped release in this projection. Only a
    # bazi-profile envelope may carry the phase-1 presentation, and only
    # in exactly the adjudicated shape; the validated object is lifted
    # out verbatim before the fact projection runs (the projection drops
    # evidence/source keys by design) and re-attached untouched below.
    # Every other carrier, shape or scenario is stripped as usual.
    # TJ-0422 phase 2: the same scoped-release discipline extends to
    # the career and life envelopes, which lift the identical
    # validated objects from the bazi-profile gate for the same
    # birth instant (strength / xiyong / pattern). Only these three
    # scenarios may carry them, and only in exactly the adjudicated
    # shapes; anything else is stripped below.
    scoped_presentation = None
    scoped_dayun_presentation = None
    scoped_strength_presentation = None
    scoped_pattern_presentation = None
    if data.get('scenario_id') in ('bazi-profile', 'career', 'life') \
            and isinstance(data.get('result'), dict):
        candidate = data['result'].get('xiyong_presentation')
        if candidate is not None:
            # Imported inside the branch, not at module level: the
            # builder's import chain reaches the calendar module
            # (lunar_python), which the public CI installs only after
            # this module's early projection-contract steps; the
            # release check must not widen the import surface for
            # non-scenario payloads.
            from .bazi_xiyong_public import is_valid_public_presentation
            if is_valid_public_presentation(candidate):
                scoped_presentation = copy.deepcopy(candidate)
        # U1 Batch B (user adjudication 2026-11-02, Q1=A): the same
        # scoped-release discipline for the strength presentation --
        # only a bazi-profile, career or life envelope (TJ-0422
        # phase 2 extension), only in exactly the adjudicated
        # shape; anything else is stripped below. TJ-003.3: the
        # release is an allowlist projection, never a verbatim copy:
        # the public shape carries no internal reference fields
        # (``evidence_ids`` / ``source_ids``), because the D-1
        # evidence is not in the public envelope's admitted evidence
        # -- aliasing it would dangle. Mirrors the pattern release.
        strength_candidate = data['result'].get('strength_presentation')
        if strength_candidate is not None:
            from .bazi_strength_public import (
                is_valid_public_strength_presentation,
                to_public_strength_presentation,
            )
            if is_valid_public_strength_presentation(strength_candidate):
                scoped_strength_presentation = \
                    to_public_strength_presentation(strength_candidate)
        # TJ-012.3 Stage B (user 2026-11-10, limited exception to
        # the U1 pattern-field ban): the same scoped-release
        # discipline for the pattern presentation -- only a
        # bazi-profile, career or life envelope (TJ-0422 phase 2
        # extension), only in exactly the adjudicated
        # shape; anything else is stripped below. The research raw
        # block stays stripped (see the pop below). The release is
        # an allowlist projection, never a verbatim copy: the public
        # shape carries no internal reference fields (rule_ids /
        # source_sections / evidence_ids / source_ids), because the
        # D-1 evidence is not in the public envelope's admitted
        # evidence -- aliasing it would dangle.
        pattern_candidate = data['result'].get('pattern_presentation')
        if pattern_candidate is not None:
            from .bazi_pattern_public import (
                is_valid_public_pattern_presentation,
                to_public_pattern_presentation,
            )
            if is_valid_public_pattern_presentation(pattern_candidate):
                scoped_pattern_presentation = \
                    to_public_pattern_presentation(pattern_candidate)
    # T-D1 (E0409): the same scoped-release discipline for the dayun
    # presentation, extended beyond bazi-profile to the career and
    # life scenarios (first period only, role-gated, exactly the
    # adjudicated §4 shape). TJ-0422 phase 2: the xiyong/strength/
    # pattern release above now shares this same three-scenario
    # scope. Any other carrier is stripped below as usual.
    # TJ-031.25 R9 (E0433, user decision 2026-12-06): the dedicated
    # dayun sub-function joins the dayun release only -- a full
    # 8-period presentation, because the yearly page must locate its
    # year inside the dayun timeline without first visiting the bazi
    # page. The yearly scenario itself does NOT join: it still
    # rejects traditional_role (G10 contract) and carries no dayun.
    # The xiyong / strength / pattern releases above deliberately do
    # NOT extend to the dayun sub-function.
    if data.get('scenario_id') in ('bazi-profile', 'career', 'life',
                                   'dayun') \
            and isinstance(data.get('result'), dict):
        dayun_candidate = data['result'].get('dayun_presentation')
        if dayun_candidate is not None:
            from .bazi_dayun_public import (
                is_valid_public_dayun_presentation,
            )
            if is_valid_public_dayun_presentation(dayun_candidate):
                scoped_dayun_presentation = copy.deepcopy(dayun_candidate)
    # TJ-031.19 (E0427): the same scoped-release discipline for the
    # five plain-language presentations -- one per scenario page,
    # each released only on its own scenario and only in exactly
    # its validated shape; any other carrier is stripped below as
    # usual. The release is an allowlist projection, never a verbatim
    # copy (each module's to_public_* builds the public shape).
    # The gate is a single tuple-membership check and dispatch goes
    # through the release table below -- the scoped-release discipline
    # pins scenario gating to tuple form (see
    # test_projection_strips_raw_research_statements), so no
    # single-scenario equality check may appear here. Imports stay
    # inside the branch, as above (importlib keeps the import lazy:
    # the builders' import chains reach the calendar module, which
    # the public CI installs only after this module's early
    # projection-contract steps).
    _TJ03119_RELEASES = {
        'bazi-profile': ('profile_presentation',
                         'bazi_profile_presentation',
                         'is_valid_bazi_profile_presentation',
                         'to_public_bazi_profile_presentation'),
        'career': ('career_presentation', 'career_presentation',
                   'is_valid_career_presentation',
                   'to_public_career_presentation'),
        'romance': ('romance_presentation', 'romance_presentation',
                    'is_valid_romance_presentation',
                    'to_public_romance_presentation'),
        'compatibility': ('compatibility_presentation',
                          'compatibility_presentation',
                          'is_valid_compatibility_presentation',
                          'to_public_compatibility_presentation'),
        'life': ('life_presentation', 'life_presentation',
                 'is_valid_life_presentation',
                 'to_public_life_presentation'),
        # TJ-031.19 (E0427): the true-solar comparison is released
        # only on its own scenario, only in exactly its validated
        # allowlisted shape (bazi_true_solar_public). The raw
        # research record is stripped from every container below;
        # the single validated copy lifted here is the only one
        # re-attached. The scenario itself is not in the SCENARIOS
        # registry (no page of its own); the public endpoint
        # dispatches it to execute_true_solar_scenario.
        'true-solar': ('true_solar_comparison', 'bazi_true_solar_public',
                       'is_valid_public_true_solar_comparison',
                       'to_public_true_solar_comparison'),
    }
    _released_presentations = {}
    if data.get('scenario_id') in ('bazi-profile', 'career', 'romance',
                                    'compatibility', 'life', 'true-solar') \
            and isinstance(data.get('result'), dict):
        _release_key, _release_module, _validator_name, \
            _converter_name = _TJ03119_RELEASES[data.get('scenario_id')]
        _release_candidate = data['result'].get(_release_key)
        if _release_candidate is not None:
            _release_module_obj = importlib.import_module(
                '.' + _release_module, __package__)
            _release_validator = getattr(
                _release_module_obj, _validator_name)
            if _release_validator(_release_candidate):
                _release_converter = getattr(
                    _release_module_obj, _converter_name)
                _released_presentations[_release_key] = \
                    _release_converter(_release_candidate)
    scoped_profile_presentation = _released_presentations.get(
        'profile_presentation')
    scoped_career_presentation = _released_presentations.get(
        'career_presentation')
    scoped_romance_presentation = _released_presentations.get(
        'romance_presentation')
    scoped_compatibility_presentation = _released_presentations.get(
        'compatibility_presentation')
    scoped_life_presentation = _released_presentations.get(
        'life_presentation')
    scoped_true_solar_comparison = _released_presentations.get(
        'true_solar_comparison')
    # TJ-031.20 (E0428): the same scoped-release discipline for the
    # AI interpretation: only a scenario page that may carry one
    # (bazi-profile, career, romance, compatibility, life, daily,
    # weekly, monthly, yearly -- the four period scenes added by
    # TJ-031.36 / E0446), only in exactly the validated allowlisted
    # shape; any other carrier is stripped below as usual. The release
    # is an allowlist projection, never a verbatim copy.
    scoped_ai_interpretation = None
    if data.get('scenario_id') in ('bazi-profile', 'career', 'romance',
                                    'compatibility', 'life', 'daily',
                                    'weekly', 'monthly', 'yearly') \
            and isinstance(data.get('result'), dict):
        _ai_candidate = data['result'].get('ai_interpretation')
        if _ai_candidate is not None:
            _ai_module = importlib.import_module(
                '.ai_interpretation', __package__)
            _ai_scene = ("bazi" if data.get('scenario_id') == "bazi-profile"
                         else data.get('scenario_id'))
            _ai_context = dict(expected_scene=_ai_scene,
                               deterministic=data['result'],
                               evidence=data.get('evidence'))
            if _ai_module.is_valid_public_ai_interpretation(_ai_candidate, **_ai_context):
                scoped_ai_interpretation = \
                    _ai_module.to_public_ai_interpretation(_ai_candidate, **_ai_context)
    aliases = _Aliases(data['evidence'])
    fact_data = data
    if data.get('scenario_id') == 'compatibility' and \
            isinstance(data.get('result'), dict):
        # The lifted presentation already contains response-local aliases.
        # Do not treat those display ordinals as fresh raw rule identifiers.
        fact_data = dict(data)
        fact_data['result'] = {key: value for key, value in data['result'].items()
                               if key != 'compatibility_presentation'}
    result = {key: _public_facts(value, aliases)
              for key, value in fact_data.items()
              if key not in ('evidence', 'rule_matches', 'trace')}
    result['evidence'] = project_evidence(data['evidence'], aliases)
    result['rule_matches'] = [
        _public_facts(
            {key: row[key] for key in
             ('rule_id', 'matched', 'kind', 'evidence_scope', 'evidence_ids')
             if key in row},
            aliases,
        ) for row in data['rule_matches']
    ]
    result['trace'] = [{'step': f'计算步骤 {index:02d}'}
                       for index, _ in enumerate(data['trace'], 1)]
    # TJ-031.5 (Track C LOW-3): state the liuyao judgment field's scope
    # beside the field wherever the Zhouyi classic reading is projected.
    _annotate_judgment_scope(result)
    # TJ-011.3: enforce strength display policy on the public chart.
    chart = result.get('chart')
    if isinstance(chart, dict):
        _apply_strength_display_policy(chart)
    # TJ-013.1: tiaohou entry statements are research-only (C-level
    # single-lineage reviewed excerpts, public_enabled=false). Last line
    # of defense, mirroring the TJ-011.3 display gate: never let a
    # tiaohou assessment reach a public response, whichever result
    # container carries it. TJ-013: same for the bingyao structural
    # candidates (bingyao-shenfeng-v1, research-only).
    for container in (result.get('chart'), result.get('result')):
        if isinstance(container, dict):
            container.pop('tiaohou_assessment', None)
            container.pop('bingyao_assessment', None)
            container.pop('conflict_presentation', None)
            container.pop('readable_hints', None)
            # TJ-013.3 phase 1: the presentation key is stripped from
            # every container here; the single validated copy lifted
            # above (bazi-profile, career or life only) is the only
            # one re-attached (below).
            container.pop('xiyong_presentation', None)
            # TJ-017.3 phase 2: same for the dayun presentation key.
            container.pop('dayun_presentation', None)
            # U1 Batch B: same for the strength presentation key.
            # Note the research strength assessment itself is NOT
            # popped anywhere here: in a chart container it stays
            # under the TJ-011.3 display policy (classification
            # stripped, display_state research_only -- pinned by
            # test_tj0113_strength_display), and in a result
            # container it likewise passes through unchanged --
            # pinned by
            # test_tj0112_bing_yin_changsheng
            # .test_public_projection_and_display_isolation.
            # The Batch B guarantee is gate-side instead: the
            # strength gate never attaches strength_assessment to
            # a scenario result (pinned by the sealed equivalence
            # test), so the pass-through is unreachable from the
            # public scenario path.
            container.pop('strength_presentation', None)
            # TJ-012.3 Stage B: same for the pattern presentation
            # key. The research D-1 determination itself stays
            # stripped by the pop below (it is never lifted); the
            # single validated copy lifted above (bazi-profile,
            # career or life only) is the only one re-attached
            # (below).
            container.pop('pattern_presentation', None)
            # TJ-031.19 (E0427): same for the five plain-language
            # presentation keys. Each is stripped from every
            # container here; the single validated copy lifted above
            # (its own scenario only) is the only one re-attached
            # (below).
            container.pop('profile_presentation', None)
            container.pop('career_presentation', None)
            container.pop('romance_presentation', None)
            container.pop('compatibility_presentation', None)
            container.pop('life_presentation', None)
            # TJ-031.19 (E0427): same for the true-solar comparison
            # key. The raw research record is stripped from every
            # container here; the single validated allowlisted copy
            # lifted above (the true-solar scenario only) is the
            # only one re-attached (below).
            container.pop('true_solar_comparison', None)
            # TJ-031.36 (E0446): same for the four period presentation
            # keys. They are AI-input organizers only: the pages render
            # the same facts from the scenario result keys, and the
            # interpret endpoint reads the raw scenario result, so the
            # raw presentation never reaches a public response.
            container.pop('daily_presentation', None)
            container.pop('weekly_presentation', None)
            container.pop('monthly_presentation', None)
            container.pop('yearly_presentation', None)
            # TJ-031.20 (E0428): same for the AI interpretation key.
            # The raw value is stripped from every container here;
            # the single validated allowlisted copy lifted above
            # (its own scenarios only) is the only one re-attached
            # (below).
            container.pop('ai_interpretation', None)
            # TJ-012.3 Slice A: the 禄刃 route exclusion is research-only
            # (pending Phase1 registration); never let it reach a public
            # response either.
            container.pop('pattern_route', None)
            # TJ-012.3 Slice B: the 杂气 selection statement is likewise
            # research-only (pending Phase1 registration).
            container.pop('pattern_zaqi', None)
            # TJ-017.3: the Dayun timeline view is a research-layer
            # view model over the TJ-017.4 composition (whole chain
            # public_enabled=false); never let it reach a public
            # response either.
            container.pop('dayun_timeline_view', None)
            container.pop('dayun_timeline_views', None)
            # TJ-017.1 / E0346 / E0348: the registered classical
            # Dayun blocks (direction and the Sanming and Shenfeng
            # measurement conversions) are research-only outputs of
            # explicit input claims; never let them reach a public
            # response.
            container.pop('dayun_classical_direction', None)
            container.pop('dayun_sanming_conversion', None)
            container.pop('dayun_shenfeng_conversion', None)
            # TJ-012.3 Slice C step 2: the 寅月 siling pilot is a
            # research-only Variant (pending Phase1 registration,
            # internal research display only per the C+E ruling);
            # never let a pilot block reach a public response either.
            container.pop('siling_pilot', None)
            # TJ-012.3 Slice C 巳月试点: the 巳月 siling pilot is a
            # research-only Variant (pending Phase1 registration,
            # internal research display only per the Option B ruling);
            # never let a pilot block reach a public response either.
            container.pop('siling_si_pilot', None)
            # TJ-012.3 Slice C 卯月试点 (E0427): the 卯月 siling pilot
            # is a research-only Variant (pending Phase1 registration,
            # internal research display only per the 2026-11-27
            # ruling ① option A); never let a pilot block reach a
            # public response either.
            container.pop('siling_mao_pilot', None)
            # TJ-012.3 Slice D-1: the Ren-branch 寅月 true-pattern
            # determination is a research-only composition (pending
            # Phase1 registration); never let it reach a public
            # response either.
            container.pop('pattern_determination_ren_yin', None)
            # TJ-012.3 sanxing fact layer: the branch punishment
            # facts are a research-only structural fact layer
            # (pending Phase1 registration, public_enabled=false);
            # never let a fact block reach a public response either.
            container.pop('branch_punishment_facts', None)
    # The same punishment fact layer, nested inside the result's
    # chart: the chart is a sub-container of the result, not one of
    # the two top-level containers above, so a forged chart-level
    # punishment key would otherwise survive the projection
    # (defensive whole stripping per the sanxing fact layer's
    # registered boundary). Only the chart-level key is named here:
    # the confinement test (test_tj0123_sanxing_fact) forbids this
    # module from referencing the reviewed_ fact function name.
    _nested_chart = result.get('result')
    if isinstance(_nested_chart, dict):
        _nested_chart = _nested_chart.get('chart')
        if isinstance(_nested_chart, dict):
            _nested_chart.pop('branch_punishment_facts', None)
    if scoped_presentation is not None \
            and isinstance(result.get('result'), dict):
        result['result']['xiyong_presentation'] = scoped_presentation
    if scoped_dayun_presentation is not None \
            and isinstance(result.get('result'), dict):
        result['result']['dayun_presentation'] = \
            scoped_dayun_presentation
    if scoped_strength_presentation is not None \
            and isinstance(result.get('result'), dict):
        result['result']['strength_presentation'] = \
            scoped_strength_presentation
    if scoped_pattern_presentation is not None \
            and isinstance(result.get('result'), dict):
        result['result']['pattern_presentation'] = \
            scoped_pattern_presentation
    # TJ-031.19 (E0427): re-attach the five scoped presentations,
    # each only on its own scenario (lifted above).
    if scoped_profile_presentation is not None \
            and isinstance(result.get('result'), dict):
        result['result']['profile_presentation'] = \
            scoped_profile_presentation
    if scoped_career_presentation is not None \
            and isinstance(result.get('result'), dict):
        result['result']['career_presentation'] = \
            scoped_career_presentation
    if scoped_romance_presentation is not None \
            and isinstance(result.get('result'), dict):
        result['result']['romance_presentation'] = \
            scoped_romance_presentation
    if scoped_compatibility_presentation is not None \
            and isinstance(result.get('result'), dict) \
            and _compatibility_hits_match(scoped_compatibility_presentation,
                                          result['result']):
        result['result']['compatibility_presentation'] = \
            scoped_compatibility_presentation
    if scoped_life_presentation is not None \
            and isinstance(result.get('result'), dict):
        result['result']['life_presentation'] = \
            scoped_life_presentation
    # TJ-031.19 (E0427): re-attach the validated allowlisted
    # true-solar comparison, only on its own scenario (lifted
    # above). Any other carrier -- including a forged copy on a
    # registered scenario -- stays stripped.
    if scoped_true_solar_comparison is not None \
            and isinstance(result.get('result'), dict):
        result['result']['true_solar_comparison'] = \
            scoped_true_solar_comparison
    # TJ-031.20 (E0428): re-attach the validated allowlisted AI
    # interpretation, only on its own scenarios (lifted above).
    if scoped_ai_interpretation is not None \
            and isinstance(result.get('result'), dict):
        result['result']['ai_interpretation'] = scoped_ai_interpretation
    # TJ-031.43 (E0452): presentation-layer token mapping, last step.
    # Internal task numbers / engineering caliber words / constant
    # None-0 field names inside Chinese presentation prose are mapped
    # to user-readable wording; enum and identifier values (status,
    # kind, rule ids) are internal fields and pass through untouched.
    # Calculation and adjudication semantics do not change.
    return clean_public_value(result)


# TJ-031.7 (Track B evidence gap): backend calendar conversion for
# 1900-1948 has never been independently cross-checked, while the
# frontend already limits birth years to 1949-2099
# (web/visual-prototype/src/public/birthProfile.ts: MIN_YEAR = 1949,
# validateBirthInput rejects earlier years). The public production
# boundary therefore refuses that period explicitly instead of
# returning unverified results. These helpers only DECIDE; the public
# handlers in api.py enforce after a successful execution, so every
# pre-existing rejection (tz audit, range, contracts) keeps its exact
# original behaviour and the internal/eval paths never pass through
# here at all.
UNVERIFIED_PERIOD_MIN_YEAR = 1900
UNVERIFIED_PERIOD_MAX_YEAR = 1948
UNVERIFIED_PERIOD_CODE = 'unverified_birth_period'
UNVERIFIED_PERIOD_MESSAGE = (
    '1900–1948 年期间的历法换算未经独立核对，'
    '公开生产路径不提供该时段的计算结果。'
)


def unverified_period_year(year):
    """True when a local civil year falls in the unverified period."""
    return (isinstance(year, int)
            and UNVERIFIED_PERIOD_MIN_YEAR <= year <= UNVERIFIED_PERIOD_MAX_YEAR)


def calendar_local_year(calendar):
    """Local civil year from a calendar_for_zone result, or None."""
    if not isinstance(calendar, dict):
        return None
    local = calendar.get('local_datetime')
    if not isinstance(local, str):
        return None
    try:
        return datetime.fromisoformat(local).year
    except ValueError:
        return None


# Birth input fields per the reviewed scenario contracts in
# scenario_engine.py. The question scenario's 'value' is a divination
# instant, not a birth, and is deliberately absent here; the
# bazi-profile scenario's 'value' IS a birth instant and is added by
# scenario_birth_instants for that scenario only.
_SCENARIO_BIRTH_FIELDS = (
    ('birth_value', 'birth_zone'),
    ('person_a_birth_value', 'person_a_zone'),
    ('person_b_birth_value', 'person_b_zone'),
)


def scenario_birth_instants(inputs, scenario_id):
    """(value, zone) pairs for a scenario's birth inputs."""
    pairs = list(_SCENARIO_BIRTH_FIELDS)
    if scenario_id == 'bazi-profile':
        pairs.append(('value', 'zone'))
    found = []
    for value_key, zone_key in pairs:
        value = inputs.get(value_key)
        if isinstance(value, str):
            found.append((value, inputs.get(zone_key)))
    return found


def scenario_unverified_period_years(inputs, scenario_id):
    """Local years of a scenario's birth inputs inside 1900-1948.

    The local year uses the birth zone frame (missing zone defaults to
    Asia/Shanghai, exactly as calendar_for_zone resolves it). Inputs
    that cannot be parsed are skipped: this runs only after a
    successful execution, whose own validation already rejected any
    incoherent birth input.
    """
    years = []
    for value, zone in scenario_birth_instants(inputs, scenario_id):
        try:
            instant = datetime.fromisoformat(value)
            if instant.tzinfo is None:
                continue
            year = instant.astimezone(
                ZoneInfo(zone or 'Asia/Shanghai')).year
        except Exception:
            continue
        if unverified_period_year(year):
            years.append(year)
    return years
