"""Public builder output over existing synthetic fixtures, NOT sealed computation."""
import copy,json,sys
from pathlib import Path
root=Path(__file__).resolve().parents[4]
sys.path[:0]=[str(root/'src'),str(root/'tests')]
import test_tj0427_life_presentation as life
import test_tj0427_romance_presentation as romance
from tianji_kb.life_presentation import build_life_presentation
from tianji_kb.romance_presentation import build_romance_presentation
from tianji_kb.bazi_profile_presentation import is_valid_bazi_profile_presentation

def fixture(year,ganzhi,branch):
    envelope=life._synthetic_life_envelope(year,ganzhi,branch)
    sample=romance._fixture_envelope()
    r=sample['result']
    # Reuse the life unit fixture's exact natal identity. Inputs are
    # synthetic fixture rows, not results for a real person.
    r['natal']=copy.deepcopy(envelope['result']['career']['natal'])
    r['xianchi']['targets']={'year_branch':'酉','day_branch':'午'}
    r['xianchi']['natal_matches']=[]
    r['target_year']={'year':year,'ganzhi':ganzhi,'branch':branch}
    r['target_year_activation']={k+'_basis':{'target_branch':v,'target_year_branch':branch,'matched':v==branch} for k,v in r['xianchi']['targets'].items()}
    r['spouse_palace_year_relations']={'natal_day_branch':'巳','target_year_branch':branch,'pairs_checked':1,'relations':[],'interpretation_allowed':False}
    envelope['result']['romance']=r
    presentation=build_life_presentation(envelope,life_trim=life._synthetic_life_trim(year,ganzhi,branch),full_dayun_presentation=life._synthetic_full_dayun(),romance=build_romance_presentation(sample))
    assert is_valid_bazi_profile_presentation(presentation['themes']['bazi'])
    envelope['result']['life_presentation']=presentation
    envelope['result']['release_scope']='deterministic_aggregate_only'
    envelope.update(status='production_limited',public_release=False,deterministic=True,evidence={},limitations=['合成公开契约夹具，不作预测。'])
    return envelope
data={year:fixture(year,g,b) for year,g,b in [(2026,'丙午','午'),(2027,'丁未','未')]}
path=Path(__file__).with_name('tj03199-life-themes.json')
path.write_text(json.dumps(data,ensure_ascii=False,separators=(',',':'))+'\n')
for year,entry in data.items():
    print(year,{k:[(s['id'],len(s.get('lines',[])),len(s.get('facts',[]))) for s in v.get('sections',[])] for k,v in entry['result']['life_presentation']['themes'].items()})
