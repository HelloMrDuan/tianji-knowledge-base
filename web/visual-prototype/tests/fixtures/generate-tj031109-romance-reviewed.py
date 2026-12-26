"""Public synthetic fixtures only: no sealed store or actual person.
Run from repository root, PYTHONPATH=src:tests python <this file>.
"""
import json
from pathlib import Path
from test_tj0425_quality_wiring import RomancePresentationWiringTests as R10
from test_tj0427_romance_presentation import _fixture_envelope
from tianji_kb.romance_presentation import build_romance_presentation
from tianji_kb.public_projection import project_execution

def case(year, role=None):
    base=R10(); e=base._envelope() if role is None else _fixture_envelope(traditional_role=role)
    result=e["result"]; natal=base._natal_relations(); annual=base._annual_branch_relations()
    result["target_year"].update(stem="丙",stem_ten_god="食神",flow_stem_ten_god="食神")
    annual["relations"]=[{"relation_type":"none","natal_pillar":"year","natal_branch":"卯","flow_branch":"午"},*annual["relations"],{"relation_type":"none","natal_pillar":"hour","natal_branch":"午","flow_branch":"午"}]
    for row in annual["relations"]:
        if row["relation_type"]!="none":
            row["branches"]=[row["flow_branch"],row["natal_branch"]]
            row["evidence_ids"]=[]
    annual["counts"]={"six_harmony":0,"harm":1,"clash":1}
    if year==2028:
        assert role is None
        result["target_year"].update(year=2028,ganzhi="戊申",stem="戊",branch="申",stem_ten_god="偏财",flow_stem_ten_god="偏财")
        for row in result["target_year_activation"].values(): row.update(target_year_branch="申",matched=False)
        result["spouse_palace_year_relations"].update(target_year_branch="申",relations=[])
        annual.update(flow_branch="申",relations=[{"relation_type":"none","natal_pillar":p["name"],"natal_branch":p["branch"]["value"],"flow_branch":"申"} for p in result["natal"]["pillars"]],counts={"six_harmony":0,"harm":0,"clash":0})
    if role:
        result["spouse_star_year_pairing"].update(scope="reviewed_spouse_star_positions_and_year_pairs",role_basis="user_selected_traditional_lens",limitations="只列候选位置与已审配对；不作婚恋推断。")
        result["fact_linkage"]["dayun"]={"status":"assembled","note":"大运 8 运序列已计算；本页只报在场与否，首运区间见八字命理页。"}
    result["natal_relations"]=natal; result["annual_branch_relations"]=annual
    result["romance_presentation"]=build_romance_presentation(e,natal_relations=natal,annual_branch_relations=annual)
    e.update(rule_matches=[],evidence={},trace=[],warnings=[])
    return project_execution(e)

fixtures={"hit":case(2026),"none":case(2028),"role":case(2026,"female")}
if __name__=="__main__":
    Path(__file__).with_name("tj031109-romance-reviewed-public.json").write_text(json.dumps(fixtures,ensure_ascii=False,indent=2)+"\n",encoding="utf8")
