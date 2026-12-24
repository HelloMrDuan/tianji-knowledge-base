#!/usr/bin/env python3
"""Public-only calendar/DST acceptance. No service startup, private logs or raw output."""
import argparse
import http.client
import json
import re
import sys
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

UTC = timezone.utc
LIXIA = datetime(1990, 5, 5, 18, 35, 26, tzinfo=UTC)
XIAOSHU = datetime(1990, 7, 7, 9, 0, 28, tzinfo=UTC)
ZONES = ("Asia/Shanghai", "Europe/London", "Asia/Tokyo")
OFFSETS_DST = (540, 60, 540)
OFFSETS_WINTER = (480, 0, 540)
EXEC = "/api/v1/public/execute"
SCENARIO = "/api/v1/scenarios/public"
MAX_BYTES = 8 * 1024 * 1024
SUMMARY = {"schema": 1, "success": False, "checks": 0, "posts": 0,
           "status_200": 0, "status_422": 0, "status_other": 0,
           "chart_calls": 0, "dayun_calls": 0, "no_role_calls": 0,
           "ai_status_before": None, "ai_status_after": None,
           "failure_check": None}

class Rejected(Exception):
    pass

def check(ok, tag):
    if ok is not True:
        raise Rejected(tag)
    SUMMARY["checks"] += 1

def obj(value, tag):
    check(type(value) is dict, tag)
    return value

def iso(value, tag):
    check(type(value) is str, tag)
    try:
        stamp = datetime.fromisoformat(value)
        check(stamp.tzinfo is not None and stamp.utcoffset() is not None, tag)
        return stamp
    except (ValueError, TypeError):
        raise Rejected(tag) from None

def local_input(instant, zone):
    return instant.astimezone(ZoneInfo(zone)).isoformat()

def exact_offset(instant, minutes, tag):
    check(instant.utcoffset() == timedelta(minutes=minutes), tag)

def parse_base(value):
    m = re.fullmatch(r"http://127\.0\.0\.1:([1-9][0-9]{0,4})", value or "")
    check(m is not None and int(m[1]) <= 65535, "explicit_loopback")
    return int(m[1])

def request(port, path, payload=None, expected=200, kind=None):
    check(path in (EXEC, SCENARIO, "/api/v1/ai/status"), "approved_path")
    check((payload is None) == (path == "/api/v1/ai/status"), "approved_method")
    con = http.client.HTTPConnection("127.0.0.1", port, timeout=90)
    try:
        if payload is None:
            con.request("GET", path, headers={"Accept": "application/json"})
        else:
            SUMMARY["posts"] += 1
            SUMMARY[kind] += 1
            con.request("POST", path, body=json.dumps(payload).encode(),
                        headers={"Content-Type": "application/json", "Accept": "application/json"})
        res = con.getresponse()
        if payload is not None:
            SUMMARY["status_200" if res.status == 200 else
                    "status_422" if res.status == 422 else "status_other"] += 1
        check(res.status == expected, "http_expected_status")
        check(res.getheader("Location") is None, "no_redirect")
        raw = res.read(MAX_BYTES + 1)
        check(len(raw) <= MAX_BYTES, "response_bounded")
        result = json.loads(raw)
        return obj(result, "response_object")
    finally:
        con.close()

def chart_payload(instant, zone):
    return {"domain": "bazi", "variant": "ziping-structural-v1",
            "mode": "production", "explain": False,
            "input": {"value": local_input(instant, zone), "zone": zone}}

def chart_fact(data, instant, zone, minutes, month, term=None, term_at=None,
               precision=None, tag="chart"):
    data = obj(data, tag + "_envelope")
    check(data.get("domain") == "bazi" and data.get("deterministic") is True
          and data.get("mode") == "production", tag + "_deterministic")
    check(data.get("explanation") is None and data.get("explanation_status") == "disabled",
          tag + "_explanation_disabled")
    cal = obj(data.get("calendar"), tag + "_public_calendar_present")
    check(cal.get("tz_name") == zone, tag + "_iana_zone")
    birth = iso(cal.get("local_datetime"), tag + "_civil_timestamp")
    exact_offset(birth, minutes, tag + "_birth_offset")
    check(birth.astimezone(UTC) == instant, tag + "_birth_absolute")
    check(cal.get("month_ganzhi") == month if month else type(cal.get("month_ganzhi")) is str,
          tag + "_calendar_month")
    pillars = obj(data.get("chart"), tag + "_chart").get("pillars")
    check(type(pillars) is list and len(pillars) == 4, tag + "_four_pillars")
    check(obj(pillars[1], tag + "_month_pillar").get("ganzhi") == cal["month_ganzhi"],
          tag + "_chart_calendar_month_agree")
    started = iso(cal.get("solar_term_started_at"), tag + "_term_timestamp")
    check(started.utcoffset() == started.astimezone(ZoneInfo(zone)).utcoffset(),
          tag + "_term_iana_offset")
    started = started.astimezone(UTC)
    check(started <= instant, tag + "_term_not_future")
    if term is not None:
        check(cal.get("solar_term") == term, tag + "_term_name")
    if term_at is not None:
        check(started == term_at, tag + "_term_exact_utc")
    if precision is not None:
        note = cal.get("solar_term_precision_note")
        check((type(note) is str and bool(note.strip())) if precision else note is None,
              tag + "_precision_note")
    return started, cal["month_ganzhi"]

def dayun_payload(instant, zone, role):
    return {"scenario_id": "dayun", "input": {
        "birth_value": local_input(instant, zone), "birth_zone": zone,
        **({"traditional_role": role} if role is not None else {})}}

def dayun_fact(data, instant, role, direction, seconds, tag):
    check(data.get("scenario_id") == "dayun" and data.get("status") == "production_limited"
          and data.get("public_release") is False and data.get("deterministic") is True,
          tag + "_scenario")
    result = obj(data.get("result"), tag + "_result")
    check(result.get("release_scope") == "dayun_presentation_only", tag + "_scope")
    pres = obj(result.get("dayun_presentation"), tag + "_presentation")
    check(obj(pres.get("role"), tag + "_role").get("traditional_role") == role,
          tag + "_role_matches")
    methods = obj(pres.get("methods"), tag + "_methods")
    sm = obj(methods.get("sanming"), tag + "_sanming")
    sf = obj(methods.get("shenfeng"), tag + "_shenfeng")
    d = obj(sm.get("direction"), tag + "_direction")
    check(d.get("value") == direction and d.get("counting_target") ==
          ("future_jie" if direction == "forward" else "past_jie"), tag + "_direction_expected")
    check(sf.get("direction") == d, tag + "_methods_same_direction")
    counted = obj(d.get("counted_jie"), tag + "_counted_jie")
    check(counted.get("name") == "立夏", tag + "_counted_jie_name")
    target = iso(counted.get("at"), tag + "_counted_jie_at").astimezone(UTC)
    check(target == LIXIA, tag + "_counted_jie_exact_utc")
    elapsed = (target - instant if direction == "forward" else instant - target).total_seconds()
    check(elapsed == seconds, tag + "_absolute_elapsed")
    duration = obj(sm.get("duration"), tag + "_duration")
    rows = sm.get("entries")
    check(type(rows) is list and len(rows) == 8, tag + "_eight_sanming_entries")
    if seconds:
        check(pres.get("status") == "presented" and sm.get("status") == "converted"
              and duration.get("status") == "converted", tag + "_sanming_converted")
        count = obj(duration.get("counting"), tag + "_public_counting")
        check(count.get("whole_shichen_counted") == 0
              and count.get("sub_shichen_remainder_seconds") == seconds,
              tag + "_public_elapsed_components")
        check(duration.get("interval_days") == {"min_days": 0, "max_days": 10,
                                                "max_inclusive": False},
              tag + "_interval_not_single_point")
        check(all(type(row) is dict and row.get("period_index") == i
                  and row.get("state") == "interval"
                  and type(row.get("start_interval")) is dict
                  for i, row in enumerate(rows, 1)), tag + "_eight_real_intervals")
    else:
        check(pres.get("status") == sm.get("status") == duration.get("status") == "unresolved",
              tag + "_zero_unresolved")
        check(sm.get("reason") == duration.get("reason") ==
              "zero_jie_boundary_convention_unreviewed", tag + "_zero_reason")
        check(duration.get("interval_days") is None, tag + "_zero_no_duration")
        check(all(type(row) is dict and row.get("period_index") == i
                  and row.get("state") == "unresolved" and row.get("start_interval") is None
                  for i, row in enumerate(rows, 1)), tag + "_zero_no_handover")
        check(any(type(n) is dict and n.get("code") == "zero_jie_boundary"
                  for n in sm.get("notices", [])), tag + "_zero_notice")
    check(sf.get("status") == "unresolved"
          and sf.get("reason") == "zero_day_count_not_exemplified_in_text",
          tag + "_shenfeng_zero_whole_day_unresolved")
    sfrows = sf.get("entries")
    check(type(sfrows) is list and len(sfrows) == 8
          and all(type(r) is dict and r.get("start_interval") is None for r in sfrows),
          tag + "_shenfeng_no_fabricated_interval")

def chart_matrix(port):
    for index, delta in enumerate((-1800, 0, 1800)):
        instant = LIXIA + timedelta(seconds=delta)
        before = delta < 0
        tag = ("before", "at", "after")[index]
        facts = []
        for i, (zone, minutes) in enumerate(zip(ZONES, OFFSETS_DST)):
            data = request(port, EXEC, chart_payload(instant, zone), kind="chart_calls")
            facts.append(chart_fact(data, instant, zone, minutes, "庚辰" if before else "辛巳",
                                    "谷雨" if before else "立夏", None if before else LIXIA,
                                    delta == 0, tag + str(i)))
        check(facts[0] == facts[1] == facts[2], tag + "_same_term_utc_month")
    # July repeats cross-zone equality with a second independently checked Jie.
    for i, (zone, minutes) in enumerate(zip(ZONES, OFFSETS_DST)):
        data = request(port, EXEC, chart_payload(XIAOSHU + timedelta(seconds=1800), zone),
                       kind="chart_calls")
        chart_fact(data, XIAOSHU + timedelta(seconds=1800), zone, minutes, "癸未",
                   "小暑", XIAOSHU, False, "xiaoshu" + str(i))
    # Non-DST winter comparison does not assume an unverified term instant.
    winter = datetime(1990, 1, 15, 12, tzinfo=UTC)
    facts = []
    for i, (zone, minutes) in enumerate(zip(ZONES, OFFSETS_WINTER)):
        data = request(port, EXEC, chart_payload(winter, zone), kind="chart_calls")
        facts.append(chart_fact(data, winter, zone, minutes, None, tag="winter" + str(i)))
    check(facts[0] == facts[1] == facts[2], "winter_same_term_utc_month")

def scenarios(port):
    for i, zone in enumerate(ZONES):
        for delta, role, direction, tag in ((-1800, "male", "forward", "forward"),
                                            (1800, "female", "backward", "backward"),
                                            (0, "female", "backward", "zero")):
            instant = LIXIA + timedelta(seconds=delta)
            data = request(port, SCENARIO, dayun_payload(instant, zone, role), kind="dayun_calls")
            dayun_fact(data, instant, role, direction, abs(delta), tag + str(i))
    dat = request(port, SCENARIO, {"scenario_id": "bazi-profile", "input": {
        "value": local_input(LIXIA - timedelta(seconds=1800), ZONES[0]),
        "zone": ZONES[0]}}, kind="no_role_calls")
    check(dat.get("scenario_id") == "bazi-profile" and dat.get("deterministic") is True,
          "profile_no_role_deterministic")
    check("dayun_presentation" not in obj(dat.get("result"), "profile_no_role_result"),
          "profile_no_role_no_dayun")
    dat = request(port, SCENARIO, dayun_payload(LIXIA, ZONES[0], None),
                  expected=422, kind="no_role_calls")
    check(obj(dat.get("detail"), "missing_role_detail").get("code") == "invalid_scenario_input",
          "missing_role_rejected")

def run(port):
    for when in ("before",):
        data = request(port, "/api/v1/ai/status")
        check(data.get("ai_enabled") is False, "ai_disabled_before")
        SUMMARY["ai_status_before"] = 200
    chart_matrix(port)
    scenarios(port)
    data = request(port, "/api/v1/ai/status")
    check(data.get("ai_enabled") is False, "ai_disabled_after")
    SUMMARY["ai_status_after"] = 200
    check(SUMMARY["posts"] == 26 and SUMMARY["chart_calls"] == 15
          and SUMMARY["dayun_calls"] == 9 and SUMMARY["no_role_calls"] == 2
          and SUMMARY["status_200"] == 25 and SUMMARY["status_422"] == 1
          and SUMMARY["status_other"] == 0, "request_matrix_exact")

def selftest():
    # Synthetic public-contract fixtures; NOT a real service or live calculation.
    import copy
    def rejects(fn):
        try:
            fn()
        except Rejected:
            return True
        return False
    check(parse_base("http://127.0.0.1:4186") == 4186, "fixture_loopback")
    for bad in ("https://127.0.0.1:4186", "http://example.com:4186",
                "http://127.0.0.1:4186/path", "http://127.0.0.1:65536"):
        check(rejects(lambda: parse_base(bad)), "fixture_reject_nonloopback")
    instant = LIXIA + timedelta(seconds=1800); zone = ZONES[0]
    fixture = {"domain": "bazi", "mode": "production", "deterministic": True,
               "explanation": None, "explanation_status": "disabled",
               "calendar": {"tz_name": zone, "local_datetime": local_input(instant, zone),
                            "month_ganzhi": "辛巳", "solar_term": "立夏",
                            "solar_term_started_at": local_input(LIXIA, zone),
                            "solar_term_precision_note": None},
               "chart": {"pillars": [{}, {"ganzhi": "辛巳"}, {}, {}]}}
    def cf(x):
        return chart_fact(x, instant, zone, 540, "辛巳", "立夏", LIXIA, False)
    check(cf(fixture)[0] == LIXIA, "fixture_chart_accept")
    for key, value in (("local_datetime", "1990-05-06T03:05:26+08:00"),
                       ("solar_term_started_at", local_input(LIXIA + timedelta(hours=1), zone)),
                       ("month_ganzhi", "庚辰")):
        x = copy.deepcopy(fixture); x["calendar"][key] = value
        check(rejects(lambda: cf(x)), "fixture_chart_reject")
    x = copy.deepcopy(fixture); del x["calendar"]
    check(rejects(lambda: cf(x)), "fixture_calendar_absent_reject")
    d = {"value":"backward","counting_target":"past_jie",
         "counted_jie":{"name":"立夏","at":LIXIA.isoformat()}}
    fixture = {"scenario_id":"dayun","status":"production_limited","public_release":False,
               "deterministic":True,"result":{"release_scope":"dayun_presentation_only",
               "dayun_presentation":{"status":"presented","role":{"traditional_role":"female"},
               "methods":{"sanming":{"status":"converted","direction":d,
                   "duration":{"status":"converted","counting":{"whole_shichen_counted":0,
                   "sub_shichen_remainder_seconds":1800},"interval_days":{
                   "min_days":0,"max_days":10,"max_inclusive":False}},
                   "entries":[{"period_index":i,"state":"interval","start_interval":{}} for i in range(1,9)]},
                   "shenfeng":{"status":"unresolved","reason":"zero_day_count_not_exemplified_in_text",
                   "direction":d,"entries":[{"start_interval":None} for _ in range(8)]}}}}}
    def df(x, n=1800):
        return dayun_fact(x, LIXIA + timedelta(seconds=n), "female", "backward", n, "fixture")
    df(fixture)
    for bad in ("wrong_count", "wrong_role", "wrong_target"):
        x = copy.deepcopy(fixture); p = x["result"]["dayun_presentation"]
        if bad == "wrong_count": p["methods"]["sanming"]["duration"]["counting"]["sub_shichen_remainder_seconds"] = 5400
        if bad == "wrong_role": p["role"]["traditional_role"] = "male"
        if bad == "wrong_target": p["methods"]["sanming"]["direction"]["counted_jie"]["at"] = (LIXIA + timedelta(hours=1)).isoformat()
        check(rejects(lambda: df(x)), "fixture_dayun_reject")
    x = copy.deepcopy(fixture); p=x["result"]["dayun_presentation"]; p["status"]="unresolved"
    sm=p["methods"]["sanming"]; sm["status"]="unresolved"
    sm["reason"]="zero_jie_boundary_convention_unreviewed"
    sm["duration"]={"status":"unresolved","reason":sm["reason"],"interval_days":None}
    sm["entries"]=[{"period_index":i,"state":"unresolved","start_interval":None} for i in range(1,9)]
    sm["notices"]=[{"code":"zero_jie_boundary"}]
    df(x,0)
    y=copy.deepcopy(x); y["result"]["dayun_presentation"]["methods"]["sanming"]["entries"][0]["start_interval"]={}
    check(rejects(lambda: df(y,0)), "fixture_zero_fabrication_reject")

def main():
    try:
        if sys.argv[1:] == ["--check-public-contract"]:
            selftest()
            print(json.dumps({"schema":1,"mode":"synthetic_fixture_only","success":True,"checks":SUMMARY["checks"]}))
            return 0
        if len(sys.argv) != 2:
            raise Rejected("arguments")
        run(parse_base(sys.argv[1]))
        SUMMARY["success"] = True
    except Rejected as exc:
        SUMMARY["failure_check"] = str(exc)
    except Exception:
        SUMMARY["failure_check"] = "runtime_or_response_error"
    print(json.dumps(SUMMARY, sort_keys=True))
    return 0 if SUMMARY["success"] else 1

if __name__ == "__main__":
    raise SystemExit(main())
