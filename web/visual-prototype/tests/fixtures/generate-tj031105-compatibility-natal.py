"""Public synthetic UI fixture. Real builder/projector; not sealed inference."""
import json, sys
from pathlib import Path
root=Path(__file__).resolve().parents[4]
sys.path[:0]=[str(root/'src'),str(root/'tests')]
from test_tj0427_compatibility_presentation import _public_alias_envelope,_synthetic_bundle
from tianji_kb.compatibility_presentation import build_compatibility_presentation
from tianji_kb.public_projection import project_execution

a={"stem_five_combinations":[],
   "branch_six_harmonies":[{"pillars":["day","hour"],"branches":["巳","申"],"traditional_result_element":"水"}],
   "branch_six_harms":[{"pillars":["month","day"],"branches":["寅","巳"]}],
   "branch_six_clashes":[{"pillars":["month","hour"],"branches":["寅","申"]}]}
b={"stem_five_combinations":[{"pillars":["month","day"],"stems":["壬","丁"],"traditional_result_element":"木"}],
   "branch_six_harmonies":[],
   "branch_six_harms":[{"pillars":["month","day"],"branches":["午","丑"]}],
   "branch_six_clashes":[]}
def fixture(reverse):
    raw,_=_public_alias_envelope(reverse)
    expected={"person_a":b if reverse else a,"person_b":a if reverse else b}
    raw["result"]["compatibility_presentation"]=build_compatibility_presentation(raw["result"],person_a=_synthetic_bundle(),person_b=_synthetic_bundle(),natal_relations=expected)
    projected=project_execution(raw)
    actual=projected["result"]["compatibility_presentation"]["sections"][1]["facts"]["natal_relations"]
    assert expected==actual
    for name,block in actual.items():
        axis={p["name"]:p["ganzhi"] for p in projected["result"][name]["pillars"]}
        for group,lines in block.items():
            for line in lines:
                values=line.get("stems",line.get("branches"))
                assert [axis[p][0 if group.startswith("stem") else 1] for p in line["pillars"]]==values
    return projected
Path(__file__).with_name("tj031105-compatibility-natal.json").write_text(json.dumps({"ab":fixture(False),"ba":fixture(True)},ensure_ascii=False,separators=(",",":"))+"\n",encoding="utf-8")
