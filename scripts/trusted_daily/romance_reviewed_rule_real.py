#!/usr/bin/env python3
"""Trusted real reviewed-rule alias gate: fixed public fixtures, loopback only."""
import copy
import http.client
import json
import re
import sys
from collections import Counter

AI = "/api/v1/ai/status"
SCENARIO = "/api/v1/scenarios/public"
ZONE = "Asia/Shanghai"
PALACE = ("2000-01-07T12:00:00+08:00")
KINDS = ("six_harmony", "harm", "clash")
PILLARS = ("year", "month", "day", "hour")
# Public audited Golden from tests/test_romance_spouse_star_pairing.py.
# Expected pair descriptor: (position_kind, pillar, relation, branch, stem, ten_god);
# None only for a field that the public Golden does not pin; consistency is
# independently required against the actual candidate positions and natal pillars.
CASES = (
    ("1988-01-07T12:00:00+08:00", 2026, "male", 2, "paired",
     (("visible","hour","same_branch","午","甲","正财"),)),
    ("1988-02-15T18:00:00+08:00", 2029, "male", 4, "paired",
     (("visible","hour","same_branch","酉","乙","正财"),
      ("hidden","year","six_harmony","辰",None,None))),
    ("1988-10-20T00:00:00+08:00", 2029, "female", 1, "paired",
     (("hidden","year","six_harmony","辰","乙","正官"),)),
    ("1988-02-15T00:00:00+08:00", 2025, "female", 2, "paired",
     (("hidden","month","harm","寅","丙","七杀"),)),
    ("1988-02-15T00:00:00+08:00", 2028, "female", 2, "paired",
     (("hidden","month","clash","寅","丙","七杀"),)),
    ("1988-01-07T00:00:00+08:00", 2027, "female", 1, "paired",
     (("visible","year","same_stem","卯","丁","七杀"),)),
    ("1988-12-25T00:00:00+08:00", 2026, "female", 0, "no_candidates", ()),
    ("1988-01-07T00:00:00+08:00", 2026, "female", 1, "no_pair_hits", ()),
)
PALACE_CASES = ((2026,"午","clash"),(2027,"未","harm"),(2028,"申",None))
FIELDS = ("annual_branch_relations", "spouse_palace_year_relations", "spouse_star_year_pairing")
SUMMARY = {"schema":1,"success":False,"checks":0,"posts":0,"status_200":0,
           "status_other":0,"romance_calls":0,"life_calls":0,"reviewed_lists":0,
           "reviewed_refs":0,"evidence_refs":0,"annual_rows":0,"annual_hits":0,
           "palace_hits":0,"pairing_hits":0,"pairing_blocks":0,
           "identity_hits":0,"no_candidates":0,"no_pair_hits":0,"roleless":0,"yearly_registry_agreements":0,
           "ai_status_before":None,"ai_status_after":None,"failure_check":None}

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
    return (type(x) is str and re.fullmatch(prefix + r"[0-9]{2,}", x) is not None
            and int(x[1:])>0 and x==f"{prefix}{int(x[1:]):02d}")

def review(block, count=None):
    ids = block["reviewed_rule_ids"]
    check(type(ids) is list and all(alias(v,"R") for v in ids), "reviewed_list_alias")
    check(len(ids)==len(set(ids)), "reviewed_list_unique")
    if count is not None:
        check(len(ids)==count,"reviewed_list_declared_count")
    SUMMARY["reviewed_lists"] += 1
    SUMMARY["reviewed_refs"] += len(ids)
    return ids

def scan_reviewed(node):
    # Only the fixed reviewed_rule_ids convention is checked here;
    # consumed_rule_ids / known public registry label fields are separate contracts.
    if type(node) is dict:
        for k,v in node.items():
            if k=="reviewed_rule_ids":
                check(type(v) is list and all(alias(x,"R") for x in v),
                      "all_reviewed_fields_local")
            else:
                scan_reviewed(v)
    elif type(node) is list:
        for x in node:
            scan_reviewed(x)

def cite(block, ev, required=True):
    ids = block["evidence_ids"]
    check(type(ids) is list and (bool(ids) or not required) and
          all(alias(e,"E") and e in ev for e in ids), "evidence_resolves")
    SUMMARY["evidence_refs"] += len(ids)
    return ids

def envelope(data, scenario):
    check(data["scenario_id"]==scenario and data["status"]=="production_limited"
          and data["public_release"] is False and data["deterministic"] is True,
          "scenario_contract")
    ev=data["evidence"]
    check(type(ev) is dict and bool(ev) and all(alias(x,"E") for x in ev),
          "public_evidence_registry")
    for obj in ev.values():
        check(type(obj) is dict and {"classic_title","original_text","evidence_level"} <= set(obj),
              "public_evidence_target")
    matches=data["rule_matches"]
    check(type(matches) is list and bool(matches), "public_rule_matches")
    for row in matches:
        check(alias(row["rule_id"],"R"),"composite_rule_alias")
        if "evidence_ids" in row:
            cite(row,ev,required=False)
    scan_reviewed(data)
    return data["result"],ev,matches

def common(result, ev, year):
    check(result["release_scope"]=="xianchi_structure_only","romance_scope")
    target=result["target_year"]
    check(target["year"]==year and target["ganzhi"]==target["stem"]+target["branch"],
          "target_year_identity")
    flow=target["branch"]
    natal=result["natal"]["pillars"]
    check([p["name"] for p in natal]==list(PILLARS),"four_natal_pillars")
    branches={p["name"]:p["branch"]["value"] for p in natal}
    annual,palace=(result[k] for k in FIELDS[:2])
    ar=review(annual,3)
    pr=review(palace,4)
    check(pr[1:]==ar and pr[0] not in ar,"palace_registry_matches_annual")
    by_kind=dict(zip(KINDS,ar))
    check(annual["scope"]=="reviewed_annual_branch_pairs_all_pillars" and
          annual["flow_branch"]==flow and annual["natal_branches_checked"]==annual["pairs_checked"]==4
          and annual["interpretation_allowed"] is False,"annual_scope")
    aev=cite(annual,ev)
    rows=annual["relations"]
    check([r["natal_pillar"] for r in rows]==list(PILLARS),"annual_four_rows")
    hits=[]
    for row in rows:
        name=row["natal_pillar"]
        check(row["flow_branch"]==flow and row["natal_branch"]==branches[name],"annual_actual_branch")
        kind=row["relation_type"]
        if kind=="none":
            check("rule_id" not in row and "evidence_ids" not in row,"no_fabricated_hit")
            continue
        check(kind in by_kind and row["rule_id"]==by_kind[kind] and
              row["rule_id"] in ar and row["branches"]==[flow,branches[name]],
              "annual_hit_bound")
        check(set(cite(row,ev))<=set(aev),"annual_hit_evidence_bound")
        if kind=="six_harmony":
            check(row["transformation_effectiveness_assessed"] is False,"no_transformation_verdict")
        hits.append(row)
    counts=Counter(x["relation_type"] for x in hits)
    check(annual["counts"]=={k:counts[k] for k in KINDS},"annual_counts")
    check(palace["scope"]=="reviewed_spouse_palace_day_branch_and_year_pairs" and
          palace["natal_day_branch"]==branches["day"] and palace["target_year_branch"]==flow
          and palace["pairs_checked"]==1 and palace["interpretation_allowed"] is False,
          "palace_scope")
    pev=cite(palace,ev)
    ph=palace["relations"]
    check(ph==[x for x in hits if x["natal_pillar"]=="day"],"palace_matches_annual_day")
    for row in ph:
        check(row["rule_id"] in pr and row["rule_id"]==by_kind[row["relation_type"]],
              "palace_hit_bound")
        check(set(cite(row,ev))<=set(pev),"palace_hit_evidence")
    SUMMARY["annual_rows"]+=len(rows)
    SUMMARY["annual_hits"]+=len(hits)
    SUMMARY["palace_hits"]+=len(ph)
    return target,branches,by_kind,hits,annual,palace

def simple(obj):
    # Response-local aliases may legitimately differ across separate envelopes.
    # Before comparing structural facts, remove labels and retain citation counts.
    if type(obj) is list:
        return [simple(x) for x in obj]
    if type(obj) is dict:
        return {k:(len(v) if k=="evidence_ids" else simple(v)) for k,v in obj.items()
                if k not in ("rule_id","reviewed_rule_ids")}
    return obj

def no_role(result):
    check("spouse_star_year_pairing" not in result,"roleless_pairing_absent")
    check(result["fact_linkage"]["dayun"]["status"]=="not_assembled","roleless_dayun_unassembled")
    SUMMARY["roleless"]+=1

def star(result,ev,case,target,branches,by_kind,annual_hits):
    birth, year, role, pairs, state, expected=case
    block=result[FIELDS[2]]
    check(block["scope"]=="reviewed_spouse_star_positions_and_year_pairs" and
          block["role_basis"]=="user_selected_traditional_lens" and
          block["traditional_role"]==role and block["interpretation_allowed"] is False,
          "star_role_scope")
    check(block["candidate_ten_gods"]==(["正财","偏财"] if role=="male" else ["正官","七杀"]),
          "star_role_ten_gods")
    positions=block["candidate_positions"]
    check(set(positions)=={"visible","hidden"} and
          block["pairs_checked"]==pairs==len(positions["visible"])+len(positions["hidden"]),
          "golden_pairs_checked")
    check(block["pairing_state"]==state and block["target_year"]=={
          k:target[k] for k in ("year","ganzhi","stem","branch")},"golden_pairing_state_year")
    rows=block["pairings"]
    check(type(rows) is list and len(rows)==len(expected),"golden_pairing_count")
    ids=review(block)
    check(bool(ids) and ids[0] not in by_kind.values(),"star_lens_separate")
    hit_ids=[]
    block_ev=cite(block,ev)
    for row, expect in zip(rows,expected):
        keys=("position_kind","pillar","relation","branch","stem","ten_god")
        check(all(want is None or row[key]==want for key,want in zip(keys,expect)),
              "golden_pairing_row")
        kind,pillar,rel=(row[k] for k in keys[:3])
        check(row["branch"]==branches[pillar] and any(
            p["pillar"]==pillar and p["stem"]==row["stem"] and p["ten_god"]==row["ten_god"]
            for p in positions[kind]),"star_actual_candidate_position")
        check(set(cite(row,ev))<=set(block_ev),"star_pair_evidence_bound")
        if rel in ("same_stem","same_branch"):
            check(row["rule_id"] is None and row["stem" if rel=="same_stem" else "branch"]==
                  target["stem" if rel=="same_stem" else "branch"],"identity_pair_no_fabricated_rule")
            SUMMARY["identity_hits"]+=1
        else:
            rid=row["rule_id"]
            check(rel in by_kind and rid==by_kind[rel] and rid in ids and
                  any(h["natal_pillar"]==pillar and h["relation_type"]==rel and
                      h["rule_id"]==rid and h["evidence_ids"]==row["evidence_ids"]
                      for h in annual_hits),"star_hit_bound_to_annual")
            if rid not in hit_ids:
                hit_ids.append(rid)
    check(ids[1:]==hit_ids,"star_reviewed_exact_hit_registry")
    if state=="no_candidates":
        check(positions=={"visible":[],"hidden":[]} and rows==[],"zero_candidates_preserved")
        SUMMARY["no_candidates"]+=1
    if state=="no_pair_hits":
        check(pairs>0 and rows==[],"no_pair_preserved")
        SUMMARY["no_pair_hits"]+=1
    SUMMARY["pairing_blocks"]+=1
    SUMMARY["pairing_hits"]+=len(rows)
    return block

def check_composition(matches,block,ev):
    ids=cite(block,ev)
    candidates=[r for r in matches if r.get("matched") is True and
                r.get("kind")=="scenario_composition" and set(r.get("evidence_ids",[]))==set(ids)]
    check(bool(candidates) and any(r["rule_id"] not in block["reviewed_rule_ids"] for r in candidates),
          "composite_evidence_matches_block")

def romance(data,year,case=None,pal=None):
    result,ev,matches=envelope(data,"romance")
    target,branches,by_kind,hits,annual,palace=common(result,ev,year)
    check(len(matches)==(4 if case is not None else 3) and
          all(m["matched"] is True and m["kind"]=="scenario_composition" for m in matches),
          "role_rule_matches_count")
    # Public projection strips derived-from internals on rule_matches;
    # the engine fixes these composition rows in this order.
    for row,block in ((matches[1],palace),(matches[2],annual)):
        check(set(cite(row,ev))==set(cite(block,ev)) and row["rule_id"] not in block["reviewed_rule_ids"],
              "composition_specific_evidence")
    if pal is not None:
        branch,kind=pal
        check(palace["natal_day_branch"]=="子" and palace["target_year_branch"]==branch
              and target["ganzhi"]=={2026:"丙午",2027:"丁未",2028:"戊申"}[year]
              and [r["relation_type"] for r in palace["relations"]]==([kind] if kind else []),
              "palace_exact_golden")
    if case is None:
        no_role(result)
    else:
        pair=star(result,ev,case,target,branches,by_kind,hits)
        check(set(cite(matches[3],ev))==set(cite(pair,ev)) and
              matches[3]["rule_id"] not in pair["reviewed_rule_ids"],"star_composition_evidence")
    pres=result["romance_presentation"]
    check(pres["variant"]=="romance-presentation-v1" and pres["status"]==pres["caliber"]=="structure_only"
          and pres["scenario_id"]=="romance" and bool(pres["undecided"]),
          "romance_inference_not_adjudicated")
    SUMMARY["romance_calls"]+=1
    return simple(annual),simple(palace)

def life(data,year,role,reference):
    result,ev,matches=envelope(data,"life")
    check(result["release_scope"]=="deterministic_aggregate_only" and result["target_year"]==year,
          "life_scope")
    nested=result["romance"]
    target,branches,by_kind,hits,annual,palace=common(nested,ev,year)
    yearly=result["yearly"]["annual_branch_interactions"]
    check(yearly["rule_ids"]==annual["reviewed_rule_ids"] and yearly["hits"]==hits and
          yearly["counts"]==annual["counts"] and yearly["flow_branch"]==target["branch"] and
          yearly["evaluated_pairs"]==4 and yearly["interpretation_allowed"] is False and
          cite(yearly,ev)==cite(annual,ev),"life_yearly_same_registry_and_evidence")
    SUMMARY["yearly_registry_agreements"]+=1
    no_role(nested) # life explicitly calls role-less romance, even if life itself has a role.
    check((simple(annual),simple(palace))==reference,"life_same_romance_facts")
    for block in (annual,palace):
        check_composition(matches,block,ev)
    ir=result["integrated_reading"]
    check(ir["personal_prediction"] is False and ir["strength_classification_approved"] is False
          and ir["dayun_timeline_approved"] is (role is not None),"life_no_synthesized_verdict")
    check(result["xiyong_presentation"]["unified_verdict"] is None,"life_xiyong_unadjudicated")
    if role is None:
        check("dayun_presentation" not in result,"life_roleless_dayun_absent")
    else:
        d=result["dayun_presentation"]
        entries=d["methods"]["sanming"]["entries"]
        check(d["role"]["traditional_role"]==role and len(entries)==8 and entries[0]["state"]=="interval"
              and all(e["state"]=="unresolved" and e["start_interval"] is None for e in entries[1:]),
              "life_golden_first_period_only")
    SUMMARY["life_calls"]+=1

def payload(scenario,birth,year,role=None):
    return {"scenario_id":scenario,"input":{"birth_value":birth,"target_year":year,
            "birth_zone":ZONE,**({"traditional_role":role} if role is not None else {})}}

def run(port):
    check(request(port,AI)["ai_enabled"] is False,"ai_disabled_before")
    try:
        references=[]
        for year,branch,kind in PALACE_CASES:
            references.append(romance(request(port,SCENARIO,payload("romance",PALACE,year)),year,pal=(branch,kind)))
        stars=[]
        for case in CASES:
            birth,year,role=case[:3]
            stars.append(romance(request(port,SCENARIO,payload("romance",birth,year,role)),year,case=case))
        life(request(port,SCENARIO,payload("life",PALACE,2026)),2026,None,references[0])
        birth,year,role=CASES[0][:3]
        life(request(port,SCENARIO,payload("life",birth,year,role)),year,role,stars[0])
        check(SUMMARY["posts"]==SUMMARY["status_200"]==13 and SUMMARY["status_other"]==0
              and SUMMARY["romance_calls"]==11 and SUMMARY["life_calls"]==2
              and SUMMARY["annual_rows"]==52 and SUMMARY["reviewed_lists"]==34
              and SUMMARY["yearly_registry_agreements"]==2
              and SUMMARY["pairing_blocks"]==8 and SUMMARY["pairing_hits"]==7
              and SUMMARY["identity_hits"]==3 and SUMMARY["no_candidates"]==1
              and SUMMARY["no_pair_hits"]==1 and SUMMARY["roleless"]==5,
              "complete_request_matrix")
    finally:
        check(request(port,AI)["ai_enabled"] is False,"ai_disabled_after")
def fixture(role=True):
    # Synthetic plumbing only; not a computed chart or a runtime response.
    # CASE_C supplies the known hidden harm shape, other pillars are invented
    # solely to test the validator, not to describe a birth.
    target={"year":2025,"ganzhi":"乙巳","stem":"乙","branch":"巳"}
    natal={"pillars":[{"name":p,"branch":{"value":b}} for p,b in
                       zip(PILLARS,("辰","寅","子","午"))]}
    hit={"natal_pillar":"month","natal_branch":"寅","flow_branch":"巳",
         "relation_type":"harm","branches":["巳","寅"],"rule_id":"R02","evidence_ids":["E02"]}
    rows=[{"natal_pillar":p["name"],"natal_branch":p["branch"]["value"],
           "flow_branch":"巳","relation_type":"none"} for p in natal["pillars"]]
    rows[1]=hit
    annual={"scope":"reviewed_annual_branch_pairs_all_pillars","flow_branch":"巳",
            "natal_branches_checked":4,"pairs_checked":4,"interpretation_allowed":False,
            "relations":rows,"counts":{"six_harmony":0,"harm":1,"clash":0},
            "reviewed_rule_ids":["R01","R02","R03"],"evidence_ids":["E01","E02","E03"]}
    palace={"scope":"reviewed_spouse_palace_day_branch_and_year_pairs",
            "natal_day_branch":"子","target_year_branch":"巳","pairs_checked":1,
            "relations":[],"interpretation_allowed":False,
            "reviewed_rule_ids":["R04","R01","R02","R03"],"evidence_ids":["E04"]}
    result={"release_scope":"xianchi_structure_only","target_year":target,"natal":natal,
            FIELDS[0]:annual,FIELDS[1]:palace,"fact_linkage":{"dayun":{"status":"not_assembled"}},
            "romance_presentation":{"variant":"romance-presentation-v1","scenario_id":"romance",
                "status":"structure_only","caliber":"structure_only","undecided":[{"fixture":True}]}}
    def match(rid,e):
        return {"rule_id":rid,"matched":True,"kind":"scenario_composition","evidence_ids":e}
    matches=[match("R05",["E01"]),match("R06",["E04"]),match("R07",["E01","E02","E03"])]
    if role:
        result[FIELDS[2]]={"scope":"reviewed_spouse_star_positions_and_year_pairs",
          "role_basis":"user_selected_traditional_lens","traditional_role":"female",
          "interpretation_allowed":False,"candidate_ten_gods":["正官","七杀"],
          "candidate_positions":{"visible":[{"pillar":"hour","stem":"庚","ten_god":"正官"}],
                                 "hidden":[{"pillar":"month","branch":"寅","stem":"丙","ten_god":"七杀"}]},
          "pairs_checked":2,"pairing_state":"paired","target_year":target.copy(),
          "pairings":[{"position_kind":"hidden","pillar":"month","branch":"寅","stem":"丙","ten_god":"七杀",
                       "relation":"harm","rule_id":"R02","evidence_ids":["E02"]}],
          "reviewed_rule_ids":["R08","R02"],"evidence_ids":["E04","E02"]}
        matches.append(match("R09",["E04","E02"]))
    return {"scenario_id":"romance","status":"production_limited","public_release":False,
            "deterministic":True,"result":result,"rule_matches":matches,
            "evidence":{f"E{i:02d}":{"classic_title":"fixture","original_text":"fixture","evidence_level":"fixture"}
                        for i in range(1,5)}}

def selftest():
    reference=romance(fixture(True),2025,case=CASES[3])
    check(romance(fixture(False),2025)==reference,"fixture_roleless_same_structure")
    x=fixture(False)
    x["scenario_id"]="life"
    nested=x["result"]
    x["result"]={"release_scope":"deterministic_aggregate_only","target_year":2025,"romance":nested,
                 "integrated_reading":{"personal_prediction":False,"strength_classification_approved":False,
                                       "dayun_timeline_approved":False},
                 "xiyong_presentation":{"unified_verdict":None},
                 "yearly":{"annual_branch_interactions": {
                     "rule_ids":nested[FIELDS[0]]["reviewed_rule_ids"].copy(),
                     "hits":[copy.deepcopy(row) for row in nested[FIELDS[0]]["relations"] if row["relation_type"]!="none"],
                     "counts":copy.deepcopy(nested[FIELDS[0]]["counts"]),"flow_branch":"巳",
                     "evaluated_pairs":4,"interpretation_allowed":False,
                     "evidence_ids":nested[FIELDS[0]]["evidence_ids"].copy()}}}
    life(x,2025,None,reference)
    y=copy.deepcopy(x)
    y["result"]["integrated_reading"]["dayun_timeline_approved"]=True
    y["result"]["dayun_presentation"]={"role":{"traditional_role":"male"},
       "methods":{"sanming":{"entries":[{"state":"interval","start_interval":{}}]+
          [{"state":"unresolved","start_interval":None} for _ in range(7)]}}}
    life(y,2025,"male",reference)
    check(review({"reviewed_rule_ids":[]},0)==[],"legal_empty_reviewed_list")
    def negative(kind):
        d=fixture(True)
        r=d["result"];a,p,b=(r[k] for k in FIELDS)
        if kind=="raw": a["reviewed_rule_ids"]=["fixture_raw","R02","R03"]
        elif kind=="malformed": a["reviewed_rule_ids"]={"bad":"R01"}
        elif kind=="empty_wrong": a["reviewed_rule_ids"]=[]
        elif kind=="blank": a["reviewed_rule_ids"]=["R01","","R03"]
        elif kind=="missing": del a["reviewed_rule_ids"]
        elif kind=="wrong_kind": a["relations"][1]["rule_id"]="R03"
        elif kind=="wrong_palace": p["reviewed_rule_ids"]=["R04","R02","R01","R03"]
        elif kind=="fake_hit": a["relations"][0]["rule_id"]="R01"
        elif kind=="dangling": a["relations"][1]["evidence_ids"]=["E99"]
        elif kind=="star_wrong": b["reviewed_rule_ids"]=["R08","R03"]
        elif kind=="roleless_leak":
            no_role(r);return
        elif kind=="life_leak":
            e=copy.deepcopy(x);e["result"]["romance"][FIELDS[2]]=b;life(e,2025,None,reference);return
        elif kind=="life_registry":
            e=copy.deepcopy(x);e["result"]["yearly"]["annual_branch_interactions"]["rule_ids"]=["R01","R03","R02"];life(e,2025,None,reference);return
        elif kind=="unadjudicated":
            e=copy.deepcopy(x);e["result"]["integrated_reading"]["personal_prediction"]=True;life(e,2025,None,reference);return
        elif kind=="composition": d["rule_matches"][3]["evidence_ids"]=["E01"]
        else:raise AssertionError
        romance(d,2025,case=CASES[3])
    names=("raw","malformed","empty_wrong","blank","missing","wrong_kind","wrong_palace",
           "fake_hit","dangling","star_wrong","roleless_leak","life_leak","life_registry","unadjudicated","composition")
    for name in names:
        try:
            negative(name)
        except (Rejected,KeyError,TypeError):
            continue
        raise Rejected("selftest_negative_not_rejected")
    for value in ("https://127.0.0.1:80","http://localhost:80","http://127.0.0.1:80/path",
                  "http://0.0.0.0:80","http://example.invalid:80","http://127.0.0.1:65536"):
        try:
            port_of(value)
        except Rejected:
            continue
        raise Rejected("selftest_nonloopback_not_rejected")
    check(port_of("http://127.0.0.1:8000")==8000,"selftest_loopback")
    print(json.dumps({"schema":1,"mode":"synthetic_fixture_only","success":True,
                      "positive_cases":5,"negative_rejected":len(names),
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
