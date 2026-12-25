"""Public-safe fixture/metric helpers; no provider, evidence output or runtime dependency."""
from collections import Counter
from datetime import datetime
from zoneinfo import ZoneInfo
import json
import re

ZONES = ("Asia/Shanghai", "Asia/Tokyo", "Europe/London",
         "America/New_York", "Asia/Hong_Kong")
SCENARIOS = ("bazi-profile", "daily", "weekly", "monthly", "yearly",
             "romance", "career", "compatibility", "life")

def fixtures():
    """30 synthetic birth instants; no actual personal records."""
    return [
        (datetime(1960+i*2, 1+i%12, 1+i*7%27, i%24, 30,
                  tzinfo=ZoneInfo(ZONES[i%5])).isoformat(), ZONES[i%5])
        for i in range(30)
    ]

def scenario_input(scene, i):
    rows = fixtures()
    birth, zone = rows[i]
    if scene == "bazi-profile":
        return {"value": birth, "zone": zone, "target_year": 2026,
                "traditional_role": ("male", "female")[i % 2]}
    if scene == "compatibility":
        other, other_zone = rows[(i+7) % len(rows)]
        return {"person_a_birth_value": birth, "person_a_zone": zone,
                "person_b_birth_value": other, "person_b_zone": other_zone}
    target = {"daily": ("target_date", "2026-10-04"),
              "weekly": ("anchor_date", "2026-10-04"),
              "monthly": ("target_month", "2026-10")}.get(
                  scene, ("target_year", 2026))
    return {"birth_value": birth, "birth_zone": zone, target[0]: target[1]}

# Only explicit chart facts, not echoed timestamps, names, raw responses,
# evidence IDs or generated prose. Exact equality of selected facts is a
# descriptive diagnostic; some legitimately repeat for different charts.
def at(obj, *keys):
    for key in keys:
        if not isinstance(obj, dict):
            return None
        obj = obj.get(key)
    return obj

def nonblank(value):
    return isinstance(value, str) and bool(value.strip())

def present(value):
    """Reject empty and null-only structures; False and 0 remain facts."""
    if isinstance(value, dict):
        return bool(value) and all(present(v) for v in value.values())
    if isinstance(value, (tuple, list)):
        return bool(value) and all(present(v) for v in value)
    return value is not None and (not isinstance(value, str) or nonblank(value))

def pillars(rows):
    if not isinstance(rows, list) or len(rows) != 4:
        return None
    values = [at(row, "ganzhi") for row in rows]
    return values if all(nonblank(v) for v in values) else None

def day_facts(rows, expected_rows):
    if not isinstance(rows, list) or len(rows) != expected_rows:
        return None
    values = [(at(row, "ganzhi"), at(row, "stem_ten_god")) for row in rows]
    return values if all(nonblank(v) for row in values for v in row) else None

def complete_facts(scene, selected):
    """Validate required members individually, not mere list existence.

    Optional structure_group may be absent for annual and career/life
    reports (no approved group); this does not invalidate the known
    ten-god result. The fixed monthly fixture is October (31 rows).
    """
    if scene == "bazi-profile":
        return present(selected[0]) and nonblank(selected[1])
    if scene == "daily":
        return all(nonblank(v) for v in selected)
    if scene in ("weekly", "monthly"):
        return present(selected[0])
    if scene == "romance":
        return all(isinstance(v, dict) and present(v) for v in selected)
    if scene in ("yearly", "career"):
        return nonblank(selected[0])
    if scene == "compatibility":
        return all(nonblank(v) for v in selected[:2]) and type(selected[2]) is bool
    if scene == "life":
        return (nonblank(selected[0]) and isinstance(selected[2], dict)
                and present(selected[2]))
    return False

def facts(scene, result):
    if scene == "bazi-profile":
        return [pillars(result.get("pillars")), at(result, "day_master", "stem")]
    if scene == "daily":
        return [at(result, "natal", "day_master", "stem"),
                at(result, "target_day", "ganzhi"),
                at(result, "target_day", "stem_ten_god")]
    if scene in ("weekly", "monthly"):
        period = "week" if scene == "weekly" else "month"
        return [day_facts(at(result, period, "days"), 7 if scene == "weekly" else 31)]
    if scene == "romance":
        return [at(result, "xianchi", "targets"),
                at(result, "annual_branch_relations", "counts")]
    if scene in ("yearly", "career"):
        return [at(result, "target_year", "stem_ten_god"),
                at(result, "target_year", "structure_group")]
    if scene == "compatibility":
        return [at(result, "day_master_relations", "a_sees_b", "ten_god"),
                at(result, "day_master_relations", "b_sees_a", "ten_god"),
                at(result, "reviewed_cross_relations", "day_master_five_combination", "matched")]
    if scene == "life":
        return [at(result, "yearly", "target_year", "stem_ten_god"),
                at(result, "career", "target_year", "structure_group"),
                at(result, "romance", "xianchi", "targets")]
    raise ValueError("unknown scene")

PRESENTATIONS = {s: s.replace("bazi-profile", "profile") + "_presentation"
                 for s in SCENARIOS}
TEXT_KEYS = frozenset(("text", "summary", "lines", "conclusion", "headline",
                       "paragraphs", "message", "title"))
def presentation_text(obj, enabled=False):
    """Exact normalized visible-presentation string fingerprint, in memory only."""
    if isinstance(obj, dict):
        return [s for k, v in sorted(obj.items())
                if not any(block in k.lower() for block in ("evidence", "trace", "quote", "citation"))
                for s in presentation_text(v, enabled or k in TEXT_KEYS)]
    if isinstance(obj, list):
        return [s for v in obj for s in presentation_text(v, enabled)]
    if enabled and isinstance(obj, str):
        return [re.sub(r"\s+", " ", obj).strip()] if obj.strip() else []
    return []

class Metric:
    def __init__(self):
        self.status = Counter()
        self.expected_rejections = 0
        self.unexpected = 0
        self.warnings_present = 0
        self.limits_present = 0
        self.missing_facts = 0
        self.structures = Counter()
        self.templates = Counter()
        self.presentation_missing = 0

    def observe(self, scene, status, data, expected=200):
        self.status[str(status)] += 1
        if status != expected:
            self.unexpected += 1
            return
        if expected != 200:
            self.expected_rejections += 1
            return
        self.warnings_present += bool(data.get("warnings"))
        self.limits_present += bool(data.get("limitations"))
        result = data.get("result")
        if not isinstance(result, dict):
            result = {}
        selected = facts(scene, result)
        if not complete_facts(scene, selected):
            self.missing_facts += 1
        else:
            self.structures[json.dumps(selected, ensure_ascii=False)] += 1
        strings = presentation_text(result.get(PRESENTATIONS[scene]))
        if strings:
            self.templates[tuple(strings)] += 1
        else:
            self.presentation_missing += 1

    def summary(self):
        # Counters' raw keys NEVER returned: only aggregate frequencies.
        return {"http_status": dict(sorted(self.status.items())),
                "expected_rejections": self.expected_rejections,
                "unexpected": self.unexpected,
                "warnings_present": self.warnings_present,
                "limitations_present": self.limits_present,
                "missing_structural_facts": self.missing_facts,
                "distinct_structures": len(self.structures),
                "largest_identical_structure_group": max(self.structures.values(), default=0),
                "missing_presentation_text": self.presentation_missing,
                "distinct_exact_presentations": len(self.templates),
                "largest_identical_presentation_group": max(self.templates.values(), default=0)}
