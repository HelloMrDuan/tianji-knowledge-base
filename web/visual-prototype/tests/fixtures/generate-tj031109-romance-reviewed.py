"""Public synthetic fixtures only: no sealed store or actual person.
Run from repository root, PYTHONPATH=src:tests python <this file>.
"""
import json
from pathlib import Path
from test_tj0425_quality_wiring import RomancePresentationWiringTests as R10
from test_tj0427_romance_presentation import _fixture_envelope
from tianji_kb.romance_presentation import build_romance_presentation
from tianji_kb.public_projection import project_execution

def case(year, role=None, assembled=True):
    base=R10(); e=base._envelope() if role is None else _fixture_envelope(traditional_role=role)
    result=e["result"]; natal=base._natal_relations(); annual=base._annual_branch_relations()
    result["target_year"].update(stem="丙",stem_ten_god="食神",flow_stem_ten_god="食神")
    annual["relations"]=[{"relation_type":"none","natal_pillar":"year","natal_branch":"卯","flow_branch":"午"},*annual["relations"],{"relation_type":"none","natal_pillar":"hour","natal_branch":"午","flow_branch":"午"}]
    for row in annual["relations"]:
        if row["relation_type"]!="none":
            row["branches"]=[row["flow_branch"],row["natal_branch"]]
            row["evidence_ids"]=[]
    annual["counts"]={"six_harmony":0,"harm":1,"clash":1}
    if year in (2028,2029,2032):
        assert role is None
        ganzhi,god,hits=(
            ("戊申","偏财",{}) if year==2028 else
            ("己酉","正财",{"year":"clash"}) if year==2029 else
            ("壬子","偏印",{"month":"six_harmony","hour":"clash"}))
        flow=ganzhi[1]
        result["target_year"].update(year=year,ganzhi=ganzhi,stem=ganzhi[0],branch=flow,stem_ten_god=god,flow_stem_ten_god=god)
        for row in result["target_year_activation"].values(): row.update(target_year_branch=flow,matched=row["target_branch"]==flow)
        result["spouse_palace_year_relations"].update(target_year_branch=flow,relations=[])
        rows=[]
        for p in result["natal"]["pillars"]:
            pillar,branch=p["name"],p["branch"]["value"];kind=hits.get(pillar,"none")
            row={"relation_type":kind,"natal_pillar":pillar,"natal_branch":branch,"flow_branch":flow}
            if kind!="none":row.update(branches=[flow,branch],evidence_ids=[])
            if kind=="six_harmony":row.update(traditional_result_element="土",transformation_effectiveness_assessed=False)
            rows.append(row)
        annual.update(flow_branch=flow,relations=rows,counts={k:sum(r["relation_type"]==k for r in rows) for k in ("six_harmony","harm","clash")})
    if role:
        result["spouse_star_year_pairing"].update(scope="reviewed_spouse_star_positions_and_year_pairs",role_basis="user_selected_traditional_lens",limitations="只列候选位置与已审配对；不作婚恋推断。")
        result["fact_linkage"]["dayun"]=({"status":"assembled","note":"大运 8 运序列已计算；本页只报在场与否，首运区间见八字命理页。"} if assembled else {"status":"not_assembled","note":"已选择传统口径，但大运装配未返回结果。"})
    result["natal_relations"]=natal; result["annual_branch_relations"]=annual
    result["romance_presentation"]=build_romance_presentation(e,natal_relations=natal,annual_branch_relations=annual)
    e.update(rule_matches=[],evidence={},trace=[],warnings=[])
    return project_execution(e)

fixtures={"hit":case(2026),"none":case(2028),"role":case(2026,"female"),"day_hit":case(2029),"year_hit":case(2032),"role_unassembled":case(2026,"female",False)}
if __name__=="__main__":
    Path(__file__).with_name("tj031109-romance-reviewed-public.json").write_text(json.dumps(fixtures,ensure_ascii=False,indent=2)+"\n",encoding="utf8")
