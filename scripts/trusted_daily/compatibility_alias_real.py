#!/usr/bin/env python3
"""Real compatibility evidence-alias gate; public synthetic births, loopback only."""
import copy
import http.client
import json
import re
import sys
from collections import Counter

AI = "/api/v1/ai/status"
SCENARIO = "/api/v1/scenarios/public"
BIRTHS = ("2024-02-11T16:27:07+08:00", "1995-06-15T08:30:00+08:00")
ZONE = "Asia/Shanghai"
KINDS = ("stem_five_combination", "six_harmony", "harm", "clash")
SECTIONS = ("charts", "relations", "patterns_and_xiyong", "dayun",
            "cross_person_narrative", "inference_boundary")
RULE_FIELDS = {"rule_id", "derived_from_rule_id", "source_rule_id", "gate_rule_id"}
RULE_LIST_FIELDS = {"rule_ids", "derived_from_rule_ids", "execution_rule_ids", "source_rule_ids"}
PRIVATE_FIELDS = {"source_id", "source_ids", "source_ref", "source_refs", "source_path",
                  "canonical_path", "canonical_paths", "raw_evidence", "source_url",
                  "repository_url", "source_file", "source_record_id", "source_sections",
                  "section_id", "section_ids", "source_section_id",
                  "locator", "provenance", "sha256", "commit_sha"}
SUMMARY = {"schema": 1, "success": False, "checks": 0, "posts": 0,
           "status_200": 0, "status_other": 0, "orders": 0, "hits": 0,
           "named_hits": 0, "rule_refs": 0, "evidence_refs": 0,
           "ai_status_before": None, "ai_status_after": None, "failure_check": None}

class Rejected(Exception):
    pass

def check(ok, tag):
    if ok is not True:
        raise Rejected(tag)
    SUMMARY["checks"] += 1

def port_of(value):
    m = re.fullmatch(r"http://127\.0\.0\.1:([1-9][0-9]{0,4})", value)
    check(m is not None and int(m[1]) <= 65535, "explicit_loopback")
    return int(m[1])

def request(port, endpoint, body=None):
    check((endpoint == AI and body is None) or
          (endpoint == SCENARIO and type(body) is dict), "request_allowlist")
    c = http.client.HTTPConnection("127.0.0.1", port, timeout=90)
    try:
        if body is None:
            c.request("GET", endpoint, headers={"Accept": "application/json"})
        else:
            SUMMARY["posts"] += 1
            c.request("POST", endpoint, body=json.dumps(body).encode(),
                      headers={"Accept": "application/json", "Content-Type": "application/json"})
        r = c.getresponse()
        if body is not None:
            SUMMARY["status_200" if r.status == 200 else "status_other"] += 1
        else:
            SUMMARY["ai_status_before" if SUMMARY["ai_status_before"] is None
                    else "ai_status_after"] = r.status
        check(r.status == 200 and r.getheader("Location") is None, "http_200_no_redirect")
        raw = r.read(8 * 1024 * 1024 + 1)
        check(len(raw) <= 8 * 1024 * 1024, "bounded_response")
        data = json.loads(raw)
        check(type(data) is dict, "response_object")
        return data
    finally:
        c.close()

def alias(x, prefix):
    return type(x) is str and re.fullmatch(prefix + r"[0-9]{2,}", x) is not None

def seq(prefix, n):
    return {f"{prefix}{i:02d}" for i in range(1, n + 1)}

def scan(node, rules, ev):
    if type(node) is list:
        for item in node:
            scan(item, rules, ev)
    elif type(node) is dict:
        for key, value in node.items():
            check(key not in PRIVATE_FIELDS, "private_reference_field_absent")
            if key in RULE_FIELDS:
                check(alias(value, "R") and value in rules, "rule_reference_resolves")
                SUMMARY["rule_refs"] += 1
            elif key in RULE_LIST_FIELDS or key == "evidence_ids":
                targets, prefix = (ev, "E") if key == "evidence_ids" else (rules, "R")
                check(type(value) is list, "reference_list")
                for v in value:
                    check(alias(v, prefix) and v in targets, "list_reference_resolves")
                    SUMMARY["evidence_refs" if prefix == "E" else "rule_refs"] += 1
            else:
                scan(value, rules, ev)

def facts(data, reverse):
    check(data["scenario_id"] == "compatibility" and data["status"] == "production_limited"
          and data["public_release"] is False and data["deterministic"] is True, "scenario_contract")
    result = data["result"]
    check(result["report_version"] == "compatibility-structure-v5" and
          result["release_scope"] == "two_person_structure_only", "result_scope")
    matrix = result["cross_relation_matrix"]
    hits = matrix["hits"]
    check(type(hits) is list and len(hits) >= 3, "nonvacuous_real_hits")
    rows = result["relation_evidence_matrix"]
    check(type(rows) is list and len(rows) == 8, "roleless_evidence_matrix")
    row_by_id = {r["id"]: r for r in rows}
    check(len(row_by_id) == len(rows), "unique_matrix_rows")
    relation = row_by_id["cross-pillar-relation-matrix"]
    check(relation["facts"] == matrix and relation["interpretation_allowed"] is False
          and relation["status"] == "matched", "matrix_facts_deep_equal")
    # Order of the public derived-from list follows the four actual cross-relation rules.
    ordered = relation["derived_from_rule_ids"]
    check(type(ordered) is list and len(ordered) == 4 and
          len(set(ordered)) == 4 and all(alias(r, "R") for r in ordered), "matrix_rule_registry")
    mapping = dict(zip(KINDS, ordered))
    all_derived = {r for row in rows for r in row["derived_from_rule_ids"]}
    check(len(all_derived) >= 4 and all(alias(r, "R") for r in all_derived),
          "all_matrix_rule_targets")
    composites = data["rule_matches"]
    check(type(composites) is list and len(composites) == 1, "unique_composite_rule")
    compose = composites[0]
    rid = compose["rule_id"]
    check(compose["kind"] == "scenario_composition" and compose["matched"] is True
          and alias(rid, "R") and rid not in all_derived, "composite_rule_distinct")
    rules = all_derived | {rid}
    check(rules == seq("R", len(rules)) and
          rid == f"R{len(rules):02d}", "no_ghost_rule_alias")
    evidence = data["evidence"]
    check(type(evidence) is dict and bool(evidence), "nonempty_projected_evidence")
    ev = set(evidence)
    check(ev == seq("E", len(ev)), "response_local_evidence_registry")
    for entry in evidence.values():
        check(type(entry) is dict and "classic_title" in entry and
              "original_text" in entry and "evidence_level" in entry, "public_evidence_target")
    composed_ev = compose["evidence_ids"]
    matrix_ev = {e for row in rows for e in row["evidence_ids"]}
    check(type(composed_ev) is list and bool(composed_ev) and
          set(composed_ev) == matrix_ev == ev, "composite_evidence_resolves")
    check(bool(relation["evidence_ids"]), "cross_matrix_evidence_present")
    for row in rows:
        check(row["interpretation_allowed"] is False, "matrix_structure_only")
    pres = result["compatibility_presentation"]
    check(pres["presentation_version"] == "compatibility-presentation-v1" and
          pres["scenario_id"] == "compatibility" and pres["interpretation_allowed"] is False
          and pres["unified_verdict"] is None and
          pres["compatibility_inference"]["status"] == "not_available", "unified_not_adjudicated")
    sections = pres["sections"]
    check([s["id"] for s in sections] == list(SECTIONS), "scoped_sections")
    scoped = {s["id"]: s["facts"] for s in sections}
    scoped_matrix = scoped["relations"]["cross_pillar_relation_matrix"]
    check(scoped_matrix["hits"] == hits, "scoped_hits_deep_equal")
    check(scoped_matrix["summary"] == matrix["summary"] and
          scoped_matrix["tier_policy"] == matrix["tier_policy"] and
          matrix["interpretation_allowed"] is False, "scoped_summary_and_tier")
    check(scoped["relations"]["punishment"]["status"] == "not_evaluated", "punishment_not_evaluated")
    check(scoped["dayun"]["periods_opened"] == "first_only", "dayun_scope")
    for person in ("person_a", "person_b"):
        check(scoped["dayun"][person]["status"] == "not_available" and
              result[person]["traditional_spouse_star_lens"] is None, "roleless_no_dayun_or_spouse_star")
        check(scoped["patterns_and_xiyong"][person]["xiyong"]["unified_verdict"] is None,
              "person_xiyong_unadjudicated")
    named = {("six_harmony", "month", "year", ("寅", "亥")),
             ("clash", "day", "year", ("巳", "亥")),
             ("harm", "hour", "year", ("申", "亥"))}
    if reverse:
        named = {(kind, b, a, pair[::-1]) for kind, a, b, pair in named}
    seen = set()
    counts = Counter()
    structural = []
    for h in hits:
        kind, a, b = h["relation_type"], h["person_a_pillar"], h["person_b_pillar"]
        check(kind in mapping and h["rule_id"] == mapping[kind], "rule_matches_relation_kind")
        check(a in ("year","month","day","hour") and b in ("year","month","day","hour"),
              "hit_pillars")
        tier = "core" if a == b == "day" else "day_context" if "day" in (a,b) else "supplemental"
        check(h["tier"] == tier, "hit_tier")
        field = "stems" if kind == "stem_five_combination" else "branches"
        pair = h[field]
        check(type(pair) is list and len(pair) == 2 and
              all(type(x) is str and len(x) == 1 for x in pair), "hit_pair_shape")
        pa = next(p for p in result["person_a"]["pillars"] if p["name"] == a)
        pb = next(p for p in result["person_b"]["pillars"] if p["name"] == b)
        k = "stem" if field == "stems" else "branch"
        check(pair == [pa[k]["value"], pb[k]["value"]], "hit_pair_matches_chart")
        seen.add((kind, a, b, tuple(pair)))
        counts[tier] += 1
        counts[kind] += 1
        structural.append((kind, b if reverse else a, a if reverse else b,
                           tuple(pair[::-1] if reverse else pair), tier,
                           h.get("traditional_result_element")))
    check(named <= seen, "known_three_cross_branch_facts")
    check(matrix["summary"] == {k: counts[k] for k in
          ("core", "day_context", "supplemental", *KINDS)}, "summary_counts_all_hits")
    # All rule/evidence IDs exposed in the public envelope must be response-local,
    # and every typed reference must bind to an actual declared public target.
    scan(result, rules, ev)
    scan(composites, rules, ev)
    SUMMARY["orders"] += 1
    SUMMARY["hits"] += len(hits)
    SUMMARY["named_hits"] += len(named)
    return Counter(structural)

def run(port):
    check(request(port, AI)["ai_enabled"] is False, "ai_disabled_before")
    try:
        orders = []
        for reverse in (False, True):
            a, b = BIRTHS[::-1] if reverse else BIRTHS
            payload = {"scenario_id": "compatibility", "input": {
                "person_a_birth_value": a, "person_b_birth_value": b,
                "person_a_zone": ZONE, "person_b_zone": ZONE}}
            orders.append(facts(request(port, SCENARIO, payload), reverse))
        check(orders[0] == orders[1], "reverse_facts_preserved")
        check(SUMMARY["posts"] == SUMMARY["status_200"] == SUMMARY["orders"] == 2
              and SUMMARY["named_hits"] == 6 and SUMMARY["status_other"] == 0,
              "complete_request_matrix")
    finally:
        check(request(port, AI)["ai_enabled"] is False, "ai_disabled_after")

def fixture(reverse):
    # Synthetic validator plumbing only; deliberately use a different-size
    # registry from the live response (five derived rules + one composite).
    pillars_a = ["甲辰", "丙寅", "乙巳", "甲申"]
    pillars_b = ["乙亥", "壬午", "丁酉", "丁未"]
    def person(values):
        return {"traditional_spouse_star_lens": None, "pillars": [
            {"name": name, "stem": {"value": v[0]}, "branch": {"value": v[1]}}
            for name, v in zip(("year","month","day","hour"), values)]}
    rows = []
    for kind, a, b, pair in (("six_harmony","month","year","寅亥"),
                              ("clash","day","year","巳亥"),
                              ("harm","hour","year","申亥")):
        if reverse:
            a, b, pair = b, a, pair[::-1]
        row = {"relation_type": kind, "rule_id": f"R{KINDS.index(kind)+1:02d}",
               "person_a_pillar": a, "person_b_pillar": b, "branches": list(pair),
               "tier": "day_context" if "day" in (a,b) else "supplemental"}
        if kind == "six_harmony":
            row["traditional_result_element"] = "木"
        rows.append(row)
    m = {"hits": rows, "summary": {"core":0,"day_context":1,"supplemental":2,
           "stem_five_combination":0,"six_harmony":1,"harm":1,"clash":1},
         "tier_policy": {"core":"synthetic only"}, "interpretation_allowed":False}
    mx = [{"id": f"fixture-{i}", "derived_from_rule_ids":["R05"],
           "evidence_ids":["E01"], "interpretation_allowed":False}
          for i in range(7)]
    mx.append({"id":"cross-pillar-relation-matrix","facts":copy.deepcopy(m),
               "status":"matched","derived_from_rule_ids":["R01","R02","R03","R04"],
               "evidence_ids":["E01"],"interpretation_allowed":False})
    section_facts = {name: {} for name in SECTIONS}
    section_facts["relations"] = {"cross_pillar_relation_matrix": {
        k: copy.deepcopy(m[k]) for k in ("hits","summary","tier_policy")},
        "punishment":{"status":"not_evaluated"}}
    section_facts["dayun"] = {"periods_opened":"first_only",
        **{k:{"status":"not_available"} for k in ("person_a","person_b")}}
    section_facts["patterns_and_xiyong"] = {
        k:{"xiyong":{"unified_verdict":None}} for k in ("person_a","person_b")}
    pres = {"presentation_version":"compatibility-presentation-v1","scenario_id":"compatibility",
            "interpretation_allowed":False,"unified_verdict":None,
            "compatibility_inference":{"status":"not_available"},
            "sections":[{"id":k,"facts":section_facts[k]} for k in SECTIONS]}
    pa,pb = (pillars_b,pillars_a) if reverse else (pillars_a,pillars_b)
    return {"scenario_id":"compatibility","status":"production_limited","public_release":False,
            "deterministic":True,"result":{"report_version":"compatibility-structure-v5",
            "release_scope":"two_person_structure_only","cross_relation_matrix":m,
            "relation_evidence_matrix":mx,"compatibility_presentation":pres,
            "person_a":person(pa),"person_b":person(pb)},
            "rule_matches":[{"rule_id":"R06","kind":"scenario_composition","matched":True,
                             "evidence_ids":["E01"]}],
            "evidence":{"E01":{"classic_title":"fixture only","original_text":"fixture only",
                               "evidence_level":"fixture only"}}}

def selftest():
    check(facts(fixture(False), False) == facts(fixture(True), True), "fixture_reverse")
    def scoped(x):
        return x["result"]["compatibility_presentation"]["sections"][1]["facts"]["cross_pillar_relation_matrix"]
    def allhits(x):
        return (x["result"]["cross_relation_matrix"]["hits"],
                x["result"]["relation_evidence_matrix"][-1]["facts"]["hits"],
                scoped(x)["hits"])
    def bad(kind, x):
        if kind == "scoped_alias":
            scoped(x)["hits"][0]["rule_id"]="R04"
        elif kind == "wrong_kind":
            for rows in allhits(x):
                rows[0]["rule_id"]="R04"
        elif kind == "ghost":
            x["rule_matches"][0]["rule_id"]="R09"
        elif kind == "dangling":
            x["rule_matches"][0]["evidence_ids"]=["E99"]
        elif kind == "raw":
            for rows in allhits(x):
                rows[0]["rule_id"]="fixture_raw_id"
        elif kind == "verdict":
            x["result"]["compatibility_presentation"]["unified_verdict"]="fixture forbidden"
        elif kind == "roleless":
            x["result"]["compatibility_presentation"]["sections"][3]["facts"]["person_a"]["status"]="presented"
        elif kind == "missing":
            del x["result"]["compatibility_presentation"]
        elif kind == "matrix":
            x["result"]["relation_evidence_matrix"][-1]["facts"]["hits"]=[]
        elif kind == "wrong_pair":
            for rows in allhits(x):
                rows[0]["branches"]=["寅","子"]
        else:
            raise AssertionError
    for kind in ("scoped_alias","wrong_kind","ghost","dangling","raw","verdict",
                 "roleless","missing","matrix","wrong_pair"):
        x=fixture(False)
        bad(kind,x)
        try:
            facts(x,False)
        except (Rejected, KeyError, TypeError):
            continue
        raise Rejected("selftest_negative_not_rejected")
    for denied in ("https://127.0.0.1:80","http://localhost:80","http://127.0.0.1:80/path",
                   "http://0.0.0.0:80","http://example.invalid:80","http://127.0.0.1:65536"):
        try:
            port_of(denied)
        except Rejected:
            continue
        raise Rejected("selftest_loopback_not_rejected")
    check(port_of("http://127.0.0.1:8000")==8000,"selftest_loopback_allowed")
    print(json.dumps({"schema":1,"mode":"synthetic_fixture_only","success":True,
                      "positive_orders":2,"negative_rejected":10,"nonloopback_rejected":6,
                      "checks":SUMMARY["checks"]},sort_keys=True))

def main():
    try:
        if sys.argv[1:] == ["--check-public-contract"]:
            selftest()
            return 0
        if len(sys.argv) != 2:
            raise Rejected("arguments")
        run(port_of(sys.argv[1]))
        SUMMARY["success"] = True
    except Rejected as e:
        SUMMARY["failure_check"] = str(e)
    except Exception:
        SUMMARY["failure_check"] = "runtime_or_response_error"
    print(json.dumps(SUMMARY, sort_keys=True))
    return 0 if SUMMARY["success"] else 1

if __name__ == "__main__":
    raise SystemExit(main())
