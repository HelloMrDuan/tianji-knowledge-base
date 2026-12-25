#!/usr/bin/env python3
"""Fixed public Liuyao calendar/structure HTTP acceptance; no prediction."""
import copy
import http.client
import json
import re
import sys
from datetime import datetime, timezone

AI = "/api/v1/ai/status"
EXEC = "/api/v1/public/execute"
QUESTION = "/api/v1/scenarios/public"
VARIANT = "jingfang-eight-palaces-v1"
ZONE = "Asia/Shanghai"
NAJIA = ("甲子", "甲寅", "甲辰", "壬午", "壬申", "壬戌")
LIXIA = datetime(1990, 5, 5, 18, 35, 26, tzinfo=timezone.utc)
CASES = (
    ("1990-05-06T03:05:26+09:00", "辛未", "庚辰", (), (6,)),
    ("1990-05-06T03:35:26+09:00", "辛未", "辛巳", (), ()),
    ("1990-05-06T04:05:26+09:00", "辛未", "辛巳", (), ()),
    ("2000-01-07T12:00:00+08:00", "甲子", "丁丑", (), ()),
    ("2000-01-07T12:00:00+08:00", "甲子", "丁丑", (4,), ()),
)
SUMMARY = dict(schema=1, success=False, checks=0, posts=0, status_200=0,
               status_422=0, status_other=0, execute_calls=0, question_calls=0,
               lines_checked=0, month_break_hits=0, moving_lines=0,
               rule_matches=0, evidence_refs=0, scenario_equal=0,
               ai_before=None, ai_after=None, failure_check=None)


class Rejected(Exception):
    pass


def check(ok, tag):
    if ok is not True:
        raise Rejected(tag)
    SUMMARY["checks"] += 1


def port_of(value):
    match = re.fullmatch(r"http://127\.0\.0\.1:([1-9][0-9]{0,4})", value)
    check(match is not None and int(match[1]) <= 65535, "explicit_loopback")
    return int(match[1])


def request(port, endpoint, body=None, expected=200):
    check((endpoint == AI and body is None) or
          (endpoint in (EXEC, QUESTION) and type(body) is dict), "request_allowlist")
    connection = http.client.HTTPConnection("127.0.0.1", port, timeout=90)
    try:
        if body is None:
            connection.request("GET", endpoint, headers={"Accept": "application/json"})
        else:
            SUMMARY["posts"] += 1
            SUMMARY["execute_calls" if endpoint == EXEC else "question_calls"] += 1
            connection.request("POST", endpoint, body=json.dumps(body).encode("utf-8"),
                               headers={"Accept": "application/json", "Content-Type": "application/json"})
        response = connection.getresponse()
        if body is not None:
            SUMMARY["status_200" if response.status == 200 else
                    "status_422" if response.status == 422 else "status_other"] += 1
        check(response.status == expected and response.getheader("Location") is None,
              "http_status_no_redirect")
        raw = response.read(8 * 1024 * 1024 + 1)
        check(len(raw) <= 8 * 1024 * 1024, "bounded_response")
        data = json.loads(raw)
        check(type(data) is dict, "response_object")
        return data
    finally:
        connection.close()


def values(case):
    return [9 if i in case[3] else 7 for i in range(1, 7)]


def input_for(case):
    return dict(value=case[0], zone=ZONE, yao_values=values(case))


def execute_input(inp):
    return dict(domain="liuyao", variant=VARIANT, mode="production", explain=False, input=inp)


def stamp(value):
    t = datetime.fromisoformat(value)
    check(t.utcoffset() is not None, "aware_calendar_time")
    return t


def calendar(data, case):
    cal = data["calendar"]
    check(cal["tz_name"] == ZONE, "calendar_zone")
    local = stamp(cal["local_datetime"])
    expected = stamp(case[0])
    check(local == expected and local.utcoffset() == expected.utcoffset(), "calendar_instant_offset")
    check(cal["day_ganzhi"] == case[1] and cal["month_ganzhi"] == case[2], "calendar_day_month")
    term = stamp(cal["solar_term_started_at"])
    check(term <= expected and term.utcoffset() == expected.utcoffset(), "calendar_term_not_future")
    if case[0].startswith("1990"):
        if expected >= LIXIA:
            check(term == LIXIA and cal["solar_term"] == "立夏", "exact_lixia")
        else:
            check(term < LIXIA and cal["solar_term"] != "立夏", "before_lixia")


def alias(value, prefix):
    return type(value) is str and re.fullmatch(prefix + r"[0-9]{2,}", value) is not None


def refs(data, broken):
    evidence = data["evidence"]
    check(type(evidence) is dict and bool(evidence) and
          all(alias(k, "E") for k in evidence), "public_evidence_aliases")
    for record in evidence.values():
        check(type(record) is dict and set(record) == {
            "classic_title", "original_text", "evidence_level",
            "classic_title_excerpt", "original_text_excerpt"}, "public_evidence_fields")
        check(type(record["classic_title_excerpt"]) is bool and
              type(record["original_text_excerpt"]) is bool, "evidence_excerpt_flags")
    rows = data["rule_matches"]
    check(type(rows) is list and len(rows) == 7 + len(broken), "exact_match_count")
    rules, used = [], set()
    for i, row in enumerate(rows):
        check(set(row) == {"rule_id", "matched", "kind", "evidence_ids",
                          "evidence_scope"} if i < 7 else
              set(row) == {"rule_id", "matched", "kind", "evidence_ids"}, "rule_projection_fields")
        check(row["matched"] is True and alias(row["rule_id"], "R"), "public_rule_id")
        ids = row["evidence_ids"]
        check(type(ids) is list and bool(ids) and all(alias(x, "E") and x in evidence for x in ids),
              "evidence_resolves")
        used.update(ids)
        if i < 7:
            check(row["kind"] == "executed_calculation" and row["rule_id"] not in rules,
                  "seven_distinct_executed_rules")
            rules.append(row["rule_id"])
        else:
            # The actual seventh executed rule is month_break (reviewed provider execution order).
            check(row["kind"] == "algorithm_selection" and row["rule_id"] == rules[-1] and
                  ids == rows[6]["evidence_ids"], "month_break_alias_and_evidence_binding")
        SUMMARY["rule_matches"] += 1
        SUMMARY["evidence_refs"] += len(ids)
    check(used == set(evidence), "every_evidence_referenced")
    check(data["trace"] == [{"step": f"计算步骤 {i:02d}"} for i in range(1, 8)], "public_trace_only")


def structure(chart, case):
    moving, broken = case[3:]
    check(chart["original"]["number"] == 1, "original_qian")
    check(tuple(chart["changing_lines"]) == moving and
          all(type(i) is int for i in chart["changing_lines"]), "changing_lines")
    check(chart["changed"]["number"] == (9 if moving else 1), "changed_number")
    check(chart["empty_branches"] == ["戌", "亥"] or chart["empty_branches"] == ("戌", "亥"), "empty_branches")
    lines = chart["lines"]
    check(type(lines) is list and len(lines) == 6, "six_lines")
    for i, line in enumerate(lines, 1):
        check(type(line["position"]) is int and line["position"] == i, "line_position")
        check(type(line["value"]) is int and line["value"] == values(case)[i - 1], "line_value")
        check(line["najia"] == NAJIA[i - 1], "line_najia")
        check(line["moving"] is (i in moving), "line_moving")
        check(line["empty"] is (i == 6), "line_empty")
        check(line["month_break"] is (i in broken), "line_month_break")
        check(not {"day_clash", "day_break", "wangshuai"}.intersection(line), "research_not_public")
        SUMMARY["lines_checked"] += 1
    readings = chart["zhouyi_classic"]
    check(readings["source_level"] == "L0-public-domain-classic" and
          readings["scope"] == "verbatim_classical_excerpts_only" and
          readings["personal_prediction"] is False, "no_prediction_scope")
    check(readings["original"]["number"] == 1 and
          readings["changed"]["number"] == chart["changed"]["number"], "classical_number_binding")
    check([x["line"] for x in readings["original"]["moving_line_texts"]] == list(moving),
          "classical_moving_line_binding")
    SUMMARY["month_break_hits"] += len(broken)
    SUMMARY["moving_lines"] += len(moving)


def positive(data, case, question=False):
    check(data["deterministic"] is True, "deterministic")
    if question:
        check(data["scenario_id"] == "question" and data["status"] == "production" and
              data["public_release"] is True and "calendar" not in data, "question_public_contract")
    else:
        check(data["domain"] == "liuyao" and data["variant"] == VARIANT and data["mode"] == "production" and
              data["explanation_status"] == "disabled" and data["explanation"] is None and
              data["explanation_error"] is None, "execute_public_contract")
        calendar(data, case)
    chart = data["result" if question else "chart"]
    structure(chart, case)
    refs(data, case[4])


def compare(a, b):
    check(a["chart"] == b["result"] and all(a[k] == b[k] for k in
          ("rule_matches", "evidence", "trace")), "question_equals_execute")
    SUMMARY["scenario_equal"] += 1


def run(port):
    check(request(port, AI)["ai_enabled"] is False, "ai_disabled_before")
    SUMMARY["ai_before"] = False
    saved = None
    try:
        for i, case in enumerate(CASES):
            data = request(port, EXEC, execute_input(input_for(case)))
            positive(data, case)
            if i == 1:
                saved = data
        question = request(port, QUESTION, dict(scenario_id="question", input=input_for(CASES[1])))
        positive(question, CASES[1], question=True)
        compare(saved, question)
        bad = input_for(CASES[0])
        bad["value"] = "1990-05-06T03:05:26+08:00"
        check(request(port, EXEC, execute_input(bad), 422)["detail"]["code"] == "invalid_input", "bad_offset_422")
        bad = input_for(CASES[0])
        bad["month_branch"] = "辰"
        check(request(port, EXEC, execute_input(bad), 422)["detail"]["code"] == "invalid_input", "mixed_month_422")
    finally:
        check(request(port, AI)["ai_enabled"] is False, "ai_disabled_after")
        SUMMARY["ai_after"] = False
    check(SUMMARY["posts"] == 8 and SUMMARY["status_200"] == 6 and SUMMARY["status_422"] == 2 and
          SUMMARY["execute_calls"] == 7 and SUMMARY["question_calls"] == 1 and
          SUMMARY["lines_checked"] == 36 and SUMMARY["rule_matches"] == 43 and
          SUMMARY["month_break_hits"] == 1 and SUMMARY["moving_lines"] == 1 and
          SUMMARY["scenario_equal"] == 1, "fixed_matrix_counts")


def fixture(case):
    # Synthetic projection only; deliberately not a replacement for reviewed source data.
    local = stamp(case[0])
    term = LIXIA.astimezone(local.tzinfo) if local >= LIXIA and local.year == 1990 else local.replace(hour=0, minute=0, second=0)
    cal = dict(tz_name=ZONE, local_datetime=local.isoformat(), day_ganzhi=case[1],
               month_ganzhi=case[2], solar_term_started_at=term.isoformat(),
               solar_term="立夏" if local.year == 1990 and local >= LIXIA else "fixture")
    rows = [dict(rule_id=f"R{i+20:02d}", matched=True, kind="executed_calculation",
                 evidence_scope="fixture", evidence_ids=[f"E{i+30:02d}"]) for i in range(7)]
    evidence = {row["evidence_ids"][0]: dict(classic_title="fixture", original_text="fixture",
                evidence_level="fixture", classic_title_excerpt=False, original_text_excerpt=False) for row in rows}
    if case[4]:
        rows.append(dict(rule_id=rows[6]["rule_id"], matched=True, kind="algorithm_selection",
                         evidence_ids=rows[6]["evidence_ids"][:]))
    moving = case[3]
    chart = dict(original={"number":1}, changed={"number":9 if moving else 1},
                 changing_lines=list(moving), empty_branches=["戌", "亥"],
                 lines=[dict(position=i,value=values(case)[i-1],moving=i in moving,najia=NAJIA[i-1],
                             empty=i==6,month_break=i in case[4]) for i in range(1,7)],
                 zhouyi_classic=dict(source_level="L0-public-domain-classic",
                                    scope="verbatim_classical_excerpts_only",personal_prediction=False,
                                    original=dict(number=1,moving_line_texts=[{"line":i} for i in moving]),
                                    changed=dict(number=9 if moving else 1)))
    return dict(domain="liuyao",variant=VARIANT,mode="production",deterministic=True,
                explanation_status="disabled",explanation=None,explanation_error=None,calendar=cal,
                chart=chart,rule_matches=rows,evidence=evidence,
                trace=[{"step":f"计算步骤 {i:02d}"} for i in range(1,8)])


def selftest():
    for case in CASES:
        positive(fixture(case), case)
    a=fixture(CASES[1])
    b={k:copy.deepcopy(a[k]) for k in ("deterministic","rule_matches","evidence","trace")}
    b.update(scenario_id="question",status="production",public_release=True,result=copy.deepcopy(a["chart"]))
    positive(b,CASES[1],question=True)
    compare(a,b)
    bads = (
        (0,lambda d:d["calendar"].update(month_ganzhi="辛巳")),
        (1,lambda d:d["calendar"].update(solar_term_started_at="1990-05-06T02:35:26+09:00")),
        (0,lambda d:d["chart"]["lines"][5].update(month_break=False)),
        (0,lambda d:d["chart"]["lines"][5].update(empty=False)),
        (0,lambda d:d["chart"]["lines"][0].update(najia="乙丑")),
        (4,lambda d:d["chart"]["lines"][3].update(moving=False)),
        (4,lambda d:d["chart"]["lines"][3].update(day_break=False)),
        (0,lambda d:d["rule_matches"][-1].update(rule_id=d["rule_matches"][0]["rule_id"])),
        (0,lambda d:d["rule_matches"][-1].update(evidence_ids=d["rule_matches"][0]["evidence_ids"])),
        (0,lambda d:d["rule_matches"][0].update(evidence_ids=["E999"])),
        (0,lambda d:d["rule_matches"][0].update(rule_id="raw.fixture")),
        (0,lambda d:d["chart"]["zhouyi_classic"].update(personal_prediction=True)),
    )
    for index, tamper in bads:
        data=fixture(CASES[index])
        tamper(data)
        try:
            positive(data,CASES[index])
        except Rejected:
            continue
        raise Rejected("negative_not_rejected")
    urls=("https://127.0.0.1:80","http://localhost:80","http://127.0.0.1:80/path",
          "http://0.0.0.0:80","http://example.invalid:80","http://127.0.0.1:65536")
    for url in urls:
        try:
            port_of(url)
        except Rejected:
            continue
        raise Rejected("nonloopback_not_rejected")
    check(port_of("http://127.0.0.1:8000")==8000,"loopback_selftest")
    print(json.dumps(dict(schema=1,mode="synthetic_fixture_only",success=True,
                          positive_fixtures=6,negative_rejected=len(bads),nonloopback_rejected=len(urls),
                          checks=SUMMARY["checks"],posts=0),sort_keys=True))


def main():
    try:
        if sys.argv[1:]==["--check-public-contract"]:
            selftest()
            return 0
        if len(sys.argv)!=2:
            raise Rejected("arguments")
        run(port_of(sys.argv[1]))
        SUMMARY["success"]=True
    except Rejected as e:
        SUMMARY["failure_check"]=str(e)
    except Exception:
        SUMMARY["failure_check"]="runtime_or_response_error"
    print(json.dumps(SUMMARY,sort_keys=True))
    return 0 if SUMMARY["success"] else 1


if __name__=="__main__":
    raise SystemExit(main())
