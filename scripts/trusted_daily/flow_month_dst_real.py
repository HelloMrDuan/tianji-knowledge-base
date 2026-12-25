#!/usr/bin/env python3
"""Real B1/B2 daily/monthly solar-term UTC acceptance, fixed public inputs."""
import copy
import http.client
import json
import re
import sys
from calendar import monthrange
from datetime import datetime, date, timedelta, timezone
from zoneinfo import ZoneInfo

AI = "/api/v1/ai/status"
SCENARIO = "/api/v1/scenarios/public"
UTC=timezone.utc
CHINA=ZoneInfo("Asia/Shanghai")
LONDON=ZoneInfo("Europe/London")
# Exact independent pinned-provider values also used by the public calendar
# DST acceptance; no private data and no new approximation of these instants.
LIXIA=datetime(1990,5,5,18,35,26,tzinfo=UTC)
XIAOSHU=datetime(1990,7,7,9,0,28,tzinfo=UTC)
BIRTH="1990-06-15T08:30:00+09:00"  # Existing B1/B2/E0440 public fixture, Shanghai DST
CASES=((LIXIA,"庚辰","辛巳","1990-05",("清明","立夏","芒种")),
       (XIAOSHU,"壬午","癸未","1990-07",("芒种","小暑","立秋")))
NORMAL=((datetime(2026,12,10,4,tzinfo=UTC),"己亥","庚子","2026-12",2026,"丙午",("立冬","大雪","小寒"),datetime(2026,12,7,2,52,32,tzinfo=UTC)),
        (datetime(2027,1,15,4,tzinfo=UTC),"庚子","辛丑","2027-01",2026,"丙午",("大雪","小寒","立春"),datetime(2027,1,5,14,9,58,tzinfo=UTC)))
# Existing public B2 pure 2099-06-15 noon year cross-check fixture;
# the B1 year-range refusal is separate; daily API still must be exercised.
OUTSIDE=datetime(2099,6,15,4,tzinfo=UTC)
SUMMARY={"schema":1,"success":False,"checks":0,"posts":0,"status_200":0,"status_422":0,
         "status_other":0,"daily_calls":0,"monthly_calls":0,"daily_resolved":0,
         "monthly_resolved":0,"daily_unresolved":0,"monthly_unresolved":0,
         "dst_daily":0,"fractional_daily":0,"monthly_rows":0,"month_flags_checked":0,
         "equivalent_offsets":0,"cross_scene_exact":0,"no_observation":0,
         "zi_hour_unresolved":0,"ai_status_before":None,"ai_status_after":None,
         "failure_check":None}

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

def request(port, endpoint, body=None, expected=200):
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
            SUMMARY["status_200" if r.status == 200 else "status_422" if r.status == 422 else "status_other"] += 1
        else:
            SUMMARY["ai_status_before" if SUMMARY["ai_status_before"] is None
                    else "ai_status_after"] = r.status
        check(r.status == expected and r.getheader("Location") is None, "http_expected_status_no_redirect")
        raw = r.read(8 * 1024 * 1024 + 1)
        check(len(raw) <= 8 * 1024 * 1024, "bounded_response")
        data = json.loads(raw)
        check(type(data) is dict, "response_object")
        return data
    finally:
        c.close()

def alias(x, prefix):
    return type(x) is str and re.fullmatch(prefix + r"[0-9]{2,}", x) is not None

def stamp(v):
    check(type(v) is str,"timestamp_type")
    try:
        x=datetime.fromisoformat(v)
        check(x.tzinfo is not None and x.utcoffset() is not None,"aware_timestamp")
        return x
    except (ValueError,TypeError):
        raise Rejected("timestamp_parse") from None

def endpoint(v):
    x=stamp(v)
    check(x.utcoffset()==x.astimezone(CHINA).utcoffset(),"shanghai_civil_endpoint_offset")
    check(x.microsecond==0,"provider_second_endpoint")
    return x.astimezone(UTC)

def month_interval(block,ganzhi,derivation):
    check(block["ganzhi"]==ganzhi and block["stem"]==ganzhi[0] and
          block["branch"]==ganzhi[1],"flow_month_exact_ganzhi")
    check(block["derivation"]==derivation,"flow_month_derivation")
    a,b=(endpoint(block[x]) for x in ("start_inclusive","end_exclusive"))
    check(a<b and timedelta(days=25)<=b-a<=timedelta(days=40),"utc_interval_length")
    return a,b,ganzhi

def envelope(data,scene):
    check(data["scenario_id"]==scene and data["status"]=="production_limited"
          and data["public_release"] is False and data["deterministic"] is True,"scenario_contract")
    result=data["result"]
    check(result["release_scope"]==scene+"_structure_only","structure_scope")
    ev=data["evidence"]
    check(type(ev) is dict and bool(ev) and all(alias(k,"E") for k in ev),"public_evidence")
    return result,ev

def day_fact(data,instant,expected,year_ganzhi=None,flow_year=None,term=None,side=None,zi=False):
    result,ev=envelope(data,"daily")
    local=instant.astimezone(CHINA)
    day=result["target_day"]
    check(day["date"]==local.date().isoformat() and day["ganzhi"]==day["stem"]+day["branch"],
          "target_gregorian_day")
    check(result["dayun_linkage"]["status"]=="traditional_role_not_given" and
          "dayun_presentation" not in result,"daily_roleless_no_dayun")
    check(result["flow_day_xiyong_presence"]["unified_verdict"] is None and
          result["strength_side_by_side"]["derivation_between_layers"] is False,
          "daily_no_unreviewed_verdict")
    year=result["flow_year_linkage"]["flow_year"]
    check(stamp(year["observation_instant"]).astimezone(UTC)==instant.astimezone(UTC),
          "daily_actual_observation")
    check(year["derivation"]=="observation_instant","daily_year_derivation")
    if year_ganzhi is not None:
        check(year["ganzhi"]==year_ganzhi and year["year"]==flow_year and
              year["boundary_cross_checked"] is True,"daily_flow_year_agreement")
    h=result["hour_layer"]
    if zi:
        check(local.hour==23 and h["status"]=="uncertain_zi_hour" and h["target_hour"]==23 and
              "hour_ganzhi" not in h and "hour_branch" not in h,"zi_hour_stays_unresolved")
        SUMMARY["zi_hour_unresolved"]+=1
    else:
        check(h["status"]=="not_provided","no_hour_inferred")
    x=result["flow_month_linkage"]
    SUMMARY["daily_calls"]+=1
    if expected is None:
        check(x["status"]=="unresolved" and type(x["reason"]) is str and bool(x["reason"]) and
              "flow_month" not in x and "stem_pair" not in x and "branch_pair_hits" not in x,
              "daily_outside_range_unresolved")
        check(year["ganzhi"]=="己未" and year["year"] is None and
              year["boundary_cross_checked"] is False and year["lichun_interval"] is None,
              "daily_outside_year_crosscheck_absent")
        SUMMARY["daily_unresolved"]+=1
        return None,day["ganzhi"]
    check(x["status"]=="resolved","daily_flow_month_resolved")
    a,b,ganzhi=month_interval(x["flow_month"],expected,"observation_instant")
    moment=instant.astimezone(UTC)
    check(a<=moment<b,"daily_utc_half_open_contains")
    if term is not None:
        check((b==term and moment<term) if side=="before" else
              (a==term and moment>=term),"daily_exact_term_endpoint")
    pair=x["stem_pair"]
    check(pair["day_stem"]==day["stem"] and pair["flow_stem"]==ganzhi[0] and
          pair["five_combination"]["transformation_effectiveness_assessed"] is False,
          "daily_stem_pair_actual_month")
    hits=x["branch_pair_hits"]
    check(type(hits) is list,"daily_branch_hits_shape")
    for hit in hits:
        check(hit["day_branch"]==day["branch"] and hit["flow_branch"]==ganzhi[1] and
              hit["branches"]==[day["branch"],ganzhi[1]] and
              hit["relation_type"] in ("six_harmony","harm","clash") and
              alias(hit["rule_id"],"R") and bool(hit["evidence_ids"]) and
              all(alias(e,"E") and e in ev for e in hit["evidence_ids"]),"daily_month_hit_bound")
        if hit["relation_type"]=="six_harmony":
            check(hit["transformation_effectiveness_assessed"] is False,"daily_no_transformation")
    SUMMARY["daily_resolved"]+=1
    return (a,b,ganzhi),day["ganzhi"]

def window(target_month):
    first=date.fromisoformat(target_month+"-01")
    days=monthrange(first.year,first.month)[1]
    start=datetime(first.year,first.month,1,tzinfo=CHINA)
    end=(start+timedelta(days=days)).astimezone(UTC)
    return start.astimezone(UTC),end,first,days

def monthly_fact(data,target_month,expected,terms,year,year_ganzhi,instant=None,term=None):
    result,ev=envelope(data,"monthly")
    start,end,first,n=window(target_month)
    greg=result["month"]
    check(greg["target_month"]==target_month and greg["day_count"]==n and
          [d["date"] for d in greg["days"]]==[(first+timedelta(days=i)).isoformat() for i in range(n)],
          "monthly_gregorian_days_preserved")
    check(sum(result["summary"]["structure_group_counts"].values())==n,
          "monthly_gregorian_aggregate_count")
    day_map={d["date"]:d["ganzhi"] for d in greg["days"]}
    for d in greg["days"]:
        check(d["ganzhi"]==d["stem"]+d["branch"],"monthly_gregorian_day_shape")
    x=result["flow_month_linkage"]
    check(x["target_month"]==target_month and x["basis"]=="gregorian_month_overlap" and
          x["dayun_linkage"]["status"]=="traditional_role_not_given" and
          "dayun_presentation" not in result,"monthly_distinct_scope_roleless")
    check(x["observation_instant"] is None if instant is None else
          stamp(x["observation_instant"]).astimezone(UTC)==instant.astimezone(UTC),
          "monthly_observation_echo")
    SUMMARY["monthly_calls"]+=1
    if expected is None:
        check(x["status"]=="unresolved" and x["months"]==[] and
              type(x["reason"]) is str and bool(x["reason"]),
              "monthly_outside_range_unresolved")
        SUMMARY["monthly_unresolved"]+=1
        return [],day_map
    check(x["status"]=="resolved" and
          x["strength_side_by_side"]["derivation_between_layers"] is False,"monthly_resolved_no_verdict")
    rows=x["months"]
    check(type(rows) is list and len(rows)==len(expected)==2,"monthly_two_real_intervals")
    facts=[]
    previous=None
    flags=[]
    for i,(row,gz) in enumerate(zip(rows,expected)):
        fm=row["flow_month"]
        a,b,g=month_interval(fm,gz,"solar_term_month_interval")
        check(fm["start_term"]==terms[i] and fm["end_term"]==terms[i+1] and
              fm["flow_year"]==year and fm["flow_year_ganzhi"]==year_ganzhi,
              "monthly_term_and_flow_year")
        check(a<end and b>start,"monthly_actual_overlap")
        oa,ob=(endpoint(row[k]) for k in ("overlap_start_inclusive","overlap_end_exclusive"))
        check((oa,ob)==(max(a,start),min(b,end)) and oa<ob,"monthly_utc_clipped_overlap")
        if previous is not None:
            check(a==previous,"monthly_utc_contiguous")
        previous=b
        flag=row["contains_observation"]
        check(flag is (None if instant is None else a<=instant.astimezone(UTC)<b),
              "monthly_half_open_observation_flag")
        flags.append(flag)
        check(row["xiyong_presence"]["unified_verdict"] is None,"monthly_no_unified_verdict")
        SUMMARY["month_flags_checked"]+=1
        facts.append((a,b,g))
    check(facts[0][0]<=start<facts[0][1] and facts[-1][0]<end<=facts[-1][1],
          "monthly_window_fully_covered")
    if term is not None:
        check(facts[0][1]==facts[1][0]==term,"monthly_exact_term_join")
    if instant is None:
        check(flags==[None,None],"monthly_observation_not_invented")
        SUMMARY["no_observation"]+=1
    else:
        check(sum(f is True for f in flags)==1,"monthly_observation_unique_month")
    SUMMARY["monthly_resolved"]+=1
    SUMMARY["monthly_rows"]+=len(rows)
    return facts,day_map

def payload(scene,instant=None,target_month=None,observation=None,zi=False):
    if scene=="daily":
        inp={"birth_value":BIRTH,"birth_zone":"Asia/Shanghai",
             "target_date":instant.astimezone(CHINA).date().isoformat()}
        if zi:
            inp["target_hour"]=23
    else:
        inp={"birth_value":BIRTH,"birth_zone":"Asia/Shanghai","target_month":target_month}
    if observation is not None:
        inp["observation_date"]=observation
    return {"scenario_id":scene,"input":inp}

def match_days(daily,monthly,instant):
    interval,ganzhi=daily
    intervals,days=monthly
    check(interval in intervals and
          days[instant.astimezone(CHINA).date().isoformat()]==ganzhi,
          "daily_monthly_exact_same_interval_and_day")
    SUMMARY["cross_scene_exact"]+=1

def run(port):
    check(request(port,AI)["ai_enabled"] is False,"ai_disabled_before")
    try:
        for term,before,after,target,terms in CASES:
            results={}
            for delta in (-1800,0,1800):
                instant=term+timedelta(seconds=delta)
                expected=before if delta<0 else after
                variants=[]
                for zone in ((CHINA,LONDON,UTC) if delta==-1800 else (LONDON,) if delta==0 else (UTC,)):
                    ob=instant.astimezone(zone).isoformat()
                    variants.append(day_fact(request(port,SCENARIO,payload("daily",instant,observation=ob)),
                        instant,expected,"庚午",1990,term,"before" if delta<0 else "after"))
                    SUMMARY["dst_daily"]+=1
                if delta==-1800:
                    check(variants[0]==variants[1]==variants[2],"three_equivalent_offset_results")
                    SUMMARY["equivalent_offsets"]+=1
                results[delta]=variants[0]
            check(results[-1800][0][1]==results[0][0][0]==term and
                  results[0][0]==results[1800][0],"daily_half_open_change_only_at_boundary")
            for delta in ((-0.5,0.5) if term==LIXIA else ()):
                instant=term+timedelta(seconds=delta)
                value=day_fact(request(port,SCENARIO,payload("daily",instant,observation=instant.isoformat())),
                        instant,before if delta<0 else after,"庚午",1990,term,"before" if delta<0 else "after")
                check(value==results[-1800 if delta<0 else 0],"daily_fraction_preserves_exact_boundary")
                results[delta]=value
                SUMMARY["fractional_daily"]+=1
            month_baseline=None
            for delta,zone in ((-1800,CHINA),(0,LONDON),(1800,UTC)):
                instant=term+timedelta(seconds=delta)
                data=request(port,SCENARIO,payload("monthly",target_month=target,observation=instant.astimezone(zone).isoformat()))
                got=monthly_fact(data,target,(before,after),terms,1990,"庚午",instant,term)
                match_days(results[delta],got,instant)
                if month_baseline is None:
                    month_baseline=got
                else:
                    check(got==month_baseline,"monthly_interval_facts_observation_independent")
            if term==LIXIA:
                for delta in (-0.5,):
                    instant=term+timedelta(seconds=delta)
                    got=monthly_fact(request(port,SCENARIO,payload("monthly",target_month=target,observation=instant.isoformat())),
                                      target,(before,after),terms,1990,"庚午",instant,term)
                    match_days(results[delta],got,instant)
                noobs=monthly_fact(request(port,SCENARIO,payload("monthly",target_month=target)),
                                    target,(before,after),terms,1990,"庚午",None,term)
                check(noobs==month_baseline,"monthly_no_observation_same_intervals")
        for instant,before,after,target,year,ygz,terms,term in NORMAL:
            day=day_fact(request(port,SCENARIO,payload("daily",instant,observation=instant.isoformat())),
                         instant,after,ygz,year,term,"after")
            month=monthly_fact(request(port,SCENARIO,payload("monthly",target_month=target,observation=instant.isoformat())),
                               target,(before,after),terms,year,ygz,instant,term)
            match_days(day,month,instant)
        zi=datetime(2026,2,5,15,tzinfo=UTC)
        day_fact(request(port,SCENARIO,payload("daily",zi,observation=zi.isoformat(),zi=True)),
                 zi,"庚寅","丙午",2026,zi=True)
        day_fact(request(port,SCENARIO,payload("daily",OUTSIDE,observation=OUTSIDE.isoformat())),
                 OUTSIDE,None)
        monthly_fact(request(port,SCENARIO,payload("monthly",target_month="2099-12")),
                     "2099-12",None,None,None,None,None)
        for bad in (payload("monthly",target_month="1990-05",observation="1990-07-07T09:00:28Z"),):
            d=request(port,SCENARIO,bad,expected=422)
            check(d["detail"]["code"]=="invalid_scenario_input","input_rejection_code")
        check(SUMMARY["posts"]==28 and SUMMARY["status_200"]==27 and SUMMARY["status_422"]==1
              and SUMMARY["status_other"]==0 and SUMMARY["daily_calls"]==16
              and SUMMARY["monthly_calls"]==11 and SUMMARY["daily_resolved"]==15
              and SUMMARY["monthly_resolved"]==10 and SUMMARY["daily_unresolved"]==1
              and SUMMARY["monthly_unresolved"]==1 and SUMMARY["dst_daily"]==10
              and SUMMARY["fractional_daily"]==2 and SUMMARY["equivalent_offsets"]==2
              and SUMMARY["cross_scene_exact"]==9 and SUMMARY["monthly_rows"]==20
              and SUMMARY["month_flags_checked"]==20 and SUMMARY["no_observation"]==1
              and SUMMARY["zi_hour_unresolved"]==1,"complete_request_matrix")
    finally:
        check(request(port,AI)["ai_enabled"] is False,"ai_disabled_after")
# Synthetic contract self-test only. It is deliberately not a service, chart
# calculator, or substitute for the real sealed API. The non-boundary endpoints
# below are made-up validator values and never enter a real request.
def fixture_envelope(scene,result):
    return {"scenario_id":scene,"status":"production_limited","public_release":False,
            "deterministic":True,"result":{"release_scope":scene+"_structure_only",**result},
            "evidence":{"E01":{"fixture":True}}}

def fixture_flow(a,b,gz,derivation):
    return {"ganzhi":gz,"stem":gz[0],"branch":gz[1],
            "start_inclusive":a.astimezone(CHINA).isoformat(),
            "end_exclusive":b.astimezone(CHINA).isoformat(),"derivation":derivation}

FAKE_START=datetime(1990,4,5,0,tzinfo=UTC)
FAKE_END=datetime(1990,6,5,0,tzinfo=UTC)

def fixture_daily(instant,after=False,unresolved=False,zi=False):
    gz="辛巳" if after else "庚辰"
    a,b=(LIXIA,FAKE_END) if after else (FAKE_START,LIXIA)
    linkage={"status":"resolved","flow_month":fixture_flow(a,b,gz,"observation_instant"),
             "stem_pair":{"day_stem":"甲","flow_stem":gz[0],
                          "five_combination":{"transformation_effectiveness_assessed":False}},
             "branch_pair_hits":[]}
    if unresolved:
        linkage={"status":"unresolved","reason":"synthetic only","note":"synthetic only"}
    return fixture_envelope("daily",{
        "target_day":{"date":instant.astimezone(CHINA).date().isoformat(),
                      "ganzhi":"甲子","stem":"甲","branch":"子"},
        "dayun_linkage":{"status":"traditional_role_not_given"},
        "flow_day_xiyong_presence":{"unified_verdict":None},
        "strength_side_by_side":{"derivation_between_layers":False},
        "flow_year_linkage":{"flow_year":{"year":None if unresolved else 1990,
            "ganzhi":"己未" if unresolved else "庚午","observation_instant":instant.isoformat(),
            "derivation":"observation_instant","boundary_cross_checked":not unresolved,
            "lichun_interval":None if unresolved else {}}},
        "hour_layer":{"status":"uncertain_zi_hour","target_hour":23} if zi else {"status":"not_provided"},
        "flow_month_linkage":linkage})

def fixture_monthly(instant,target="1990-05",unresolved=False):
    start,end,first,n=window(target)
    rows=[]
    for a,b,gz,st,et in ((FAKE_START,LIXIA,"庚辰","清明","立夏"),(LIXIA,FAKE_END,"辛巳","立夏","芒种")):
        rows.append({"flow_month":{**fixture_flow(a,b,gz,"solar_term_month_interval"),
                     "start_term":st,"end_term":et,"flow_year":1990,"flow_year_ganzhi":"庚午"},
                     "overlap_start_inclusive":max(a,start).astimezone(CHINA).isoformat(),
                     "overlap_end_exclusive":min(b,end).astimezone(CHINA).isoformat(),
                     "contains_observation":None if instant is None else a<=instant<b,
                     "xiyong_presence":{"unified_verdict":None}})
    linkage={"status":"unresolved" if unresolved else "resolved","target_month":target,
             "basis":"gregorian_month_overlap","dayun_linkage":{"status":"traditional_role_not_given"},
             "observation_instant":None if instant is None else instant.isoformat(),
             "months":[] if unresolved else rows,
             "strength_side_by_side":{"derivation_between_layers":False}}
    if unresolved:
        linkage["reason"]="synthetic only"
    return fixture_envelope("monthly",{"month":{"target_month":target,"day_count":n,
                "days":[{"date":(first+timedelta(days=i)).isoformat(),"ganzhi":"甲子",
                         "stem":"甲","branch":"子"} for i in range(n)]},"summary":{"structure_group_counts":{"fixture":n}},"flow_month_linkage":linkage})

def selftest():
    check(LIXIA.astimezone(CHINA).isoformat()=="1990-05-06T03:35:26+09:00" and
          XIAOSHU.astimezone(CHINA).isoformat()=="1990-07-07T18:00:28+09:00",
          "fixture_known_utc_civil_conversion")
    # Verify real fixed input dates via standard-library timezone conversion.
    for term,_,_,target,_ in CASES:
        for zone in (CHINA,LONDON,UTC):
            ob=term.astimezone(zone).isoformat()
            check(stamp(ob).astimezone(UTC)==term and
                  payload("daily",term,observation=ob)["input"]["target_date"]==term.astimezone(CHINA).date().isoformat() and
                  payload("monthly",target_month=target,observation=ob)["input"]["target_month"]==target,
                  "fixture_equivalent_offset_request")
    terms=("清明","立夏","芒种")
    for delta in (-1800,-0.5,0,0.5,1800):
        instant=LIXIA+timedelta(seconds=delta)
        day=day_fact(fixture_daily(instant,after=delta>=0),instant,
                     "辛巳" if delta>=0 else "庚辰","庚午",1990,LIXIA,
                     "after" if delta>=0 else "before")
        month=monthly_fact(fixture_monthly(instant),"1990-05",("庚辰","辛巳"),terms,1990,"庚午",instant,LIXIA)
        match_days(day,month,instant)
    monthly_fact(fixture_monthly(None),"1990-05",("庚辰","辛巳"),terms,1990,"庚午",None,LIXIA)
    day_fact(fixture_daily(OUTSIDE,unresolved=True),OUTSIDE,None)
    monthly_fact(fixture_monthly(None,"2099-12",True),"2099-12",None,None,None,None,None)
    fixture_zi=datetime(1990,5,5,14,tzinfo=UTC)
    day_fact(fixture_daily(fixture_zi,zi=True),fixture_zi,"庚辰","庚午",1990,LIXIA,"before",zi=True)
    def negative(kind):
        instant=LIXIA-timedelta(seconds=1800)
        d=fixture_daily(instant)
        m=fixture_monthly(instant)
        fm=d["result"]["flow_month_linkage"]["flow_month"]
        rows=m["result"]["flow_month_linkage"]["months"]
        if kind=="wrong_ganzhi": fm["ganzhi"]="辛巳"
        elif kind=="shifted_endpoint": fm["end_exclusive"]=(LIXIA-timedelta(hours=1)).astimezone(CHINA).isoformat()
        elif kind=="wrong_offset": fm["end_exclusive"]=LIXIA.astimezone(timezone(timedelta(hours=8))).isoformat()
        elif kind=="bad_duration": fm["start_inclusive"]=(LIXIA-timedelta(days=2)).astimezone(CHINA).isoformat()
        elif kind=="wrong_month_pair": d["result"]["flow_month_linkage"]["stem_pair"]["flow_stem"]="辛"
        elif kind=="dayun": d["result"]["dayun_linkage"]["status"]="listed"
        elif kind=="verdict": d["result"]["flow_day_xiyong_presence"]["unified_verdict"]="fixture forbidden"
        elif kind=="fake_unresolved":
            d=fixture_daily(OUTSIDE,unresolved=True);d["result"]["flow_month_linkage"]["flow_month"]=fm
            day_fact(d,OUTSIDE,None);return
        elif kind=="gap": rows[1]["flow_month"]["start_inclusive"]=(LIXIA+timedelta(seconds=1)).astimezone(CHINA).isoformat()
        elif kind=="wrong_flag": rows[0]["contains_observation"]=False
        elif kind=="overlap_shift": rows[0]["overlap_end_exclusive"]=(LIXIA-timedelta(seconds=1)).astimezone(CHINA).isoformat()
        elif kind=="wrong_year": rows[0]["flow_month"]["flow_year"]=1991
        elif kind=="daily_fake_day": m["result"]["month"]["days"][5]["ganzhi"]="乙丑";m["result"]["month"]["days"][5]["stem"]="乙";m["result"]["month"]["days"][5]["branch"]="丑"
        elif kind=="monthly_fake_unresolved":
            m=fixture_monthly(None,"2099-12",True);m["result"]["flow_month_linkage"]["months"]=rows
            monthly_fact(m,"2099-12",None,None,None,None,None);return
        else:raise AssertionError
        day=day_fact(d,instant,"庚辰","庚午",1990,LIXIA,"before")
        month=monthly_fact(m,"1990-05",("庚辰","辛巳"),terms,1990,"庚午",instant,LIXIA)
        match_days(day,month,instant)
    names=("wrong_ganzhi","shifted_endpoint","wrong_offset","bad_duration","wrong_month_pair",
           "dayun","verdict","fake_unresolved","gap","wrong_flag","overlap_shift",
           "wrong_year","daily_fake_day","monthly_fake_unresolved")
    for name in names:
        try:
            negative(name)
        except (Rejected,KeyError,TypeError):
            continue
        raise Rejected("negative_not_rejected")
    for url in ("https://127.0.0.1:80","http://localhost:80","http://127.0.0.1:80/path",
                "http://0.0.0.0:80","http://example.invalid:80","http://127.0.0.1:65536"):
        try:port_of(url)
        except Rejected:continue
        raise Rejected("nonloopback_not_rejected")
    check(port_of("http://127.0.0.1:8000")==8000,"selftest_loopback")
    print(json.dumps({"schema":1,"mode":"synthetic_fixture_only","success":True,
                      "positive_boundary_pairs":5,"negative_rejected":len(names),
                      "nonloopback_rejected":6,"checks":SUMMARY["checks"]},sort_keys=True))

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
