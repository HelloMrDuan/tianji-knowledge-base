"""Pinned public pure calendar builders over synthetic daily response scaffold.

The recorded Dec-3 fixture supplies only sample natal fields. New day,
year, month and hour pillars/instants are outputs of public pure
builders. The hour/natal pair records and citations are explicitly
synthetic test values; no sealed inference or actual citations claimed.
"""
import copy,json,sys
from datetime import datetime
from pathlib import Path
root=Path(__file__).resolve().parents[4]
sys.path.insert(0,str(root/'src'))
from tianji_kb.bazi_liuri import flow_year_for_observation, resolve_flow_month, hour_facts
from tianji_kb.calendar import calendar
from tianji_kb.bazi_xiyong_engine import ten_god_for
base=json.loads(Path(__file__).with_name('dual-layer-fortune-daily.json').read_text())
def fixture(date,hour):
    d=copy.deepcopy(base);r=d['result'];dm=r['natal']['day_master']['stem']
    instant=datetime.fromisoformat(f'{date}T{12 if hour is None else hour:02}:00:00+08:00')
    day=calendar(date+'T12:00:00+08:00')['day_ganzhi']
    daygod=ten_god_for(dm,day[0]);groups={'比肩':('peers','比劫'),'劫财':('peers','比劫'),'食神':('output','食伤'),'伤官':('output','食伤'),'偏财':('wealth','财星'),'正财':('wealth','财星'),'七杀':('authority','官杀'),'正官':('authority','官杀'),'偏印':('resource','印星'),'正印':('resource','印星')}
    group,label=groups[daygod];r['target_day'].update(date=date,ganzhi=day,stem=day[0],branch=day[1],stem_ten_god=daygod,structure_group=group,structure_group_label=label)
    for k,branch in r['xianchi']['targets'].items():r['xianchi']['target_day_activation'][k+'_basis']={'target_branch':branch,'target_day_branch':day[1],'matched':branch==day[1]}
    r.pop('day_branch_interactions',None)
    year=flow_year_for_observation(instant,day_master=dm);year['year']=year.pop('flow_year')
    month=resolve_flow_month(instant);assert month['status']=='resolved'
    r['flow_year_linkage']={'flow_year':year}
    r['flow_month_linkage']={'status':'resolved','flow_month':{'ganzhi':month['month_ganzhi'],'stem':month['stem'],'branch':month['branch'],'start_inclusive':month['start_inclusive'],'end_exclusive':month['end_exclusive'],'derivation_note':month['derivation_note']}}
    h=hour_facts(day[0],dm,hour);r['hour_layer']=h
    d['evidence']={'SYNTH_H':{'classic_title':'合成书目（仅接线测试）','original_text':'合成短引：时支与原局对照记录。','evidence_level':'C'},'SYNTH_U':{'classic_title':'未绑定合成书目','original_text':'未绑定合成短引。','evidence_level':'C'}}
    d['trace']=[];d['rule_matches']=[];d['warnings']=[];d['limitations']=['仅为公开合成契约测试，不作预测。']
    r['summary']={'text':'合成公开契约测试，不作预测。'}
    if h['status']=='computed':
        checked=[{'pillar':p['name'],'branch':p['branch']['value']} for p in r['natal']['pillars']]
        hits=[]
        if date=='2026-02-04' and hour==2:
            hits=[
                {'relation_type':'six_harmony','rule_id':'R01','flow_branch':'丑','natal_pillar':'day','natal_branch':'子','branches':['丑','子'],'evidence_ids':['SYNTH_H'],'traditional_result_element':'土','transformation_effectiveness_assessed':False},
                {'relation_type':'harm','rule_id':'R02','flow_branch':'丑','natal_pillar':'hour','natal_branch':'午','branches':['丑','午'],'evidence_ids':[]},
            ]
        if date=='2026-03-05' and hour==20:
            hits=[{'relation_type':'six_harmony','rule_id':'R01','flow_branch':'戌','natal_pillar':'year','natal_branch':'卯','branches':['戌','卯'],'evidence_ids':['SYNTH_H'],'traditional_result_element':'火','transformation_effectiveness_assessed':False}]
        h['natal_branch_structure']={'flow_branch':h['hour_branch'],'natal_branches_checked':checked,'hits':hits,'counts':{k:sum(v['relation_type']==k for v in hits) for k in ['six_harmony','harm','clash']},'evaluated_pairs':4,'interpretation_allowed':False}
    return d
data={date+':'+('none' if hour is None else str(hour)):fixture(date,hour) for date,hour in [('2026-02-04',2),('2026-02-04',5),('2026-02-04',None),('2026-02-04',23),('2026-03-05',20),('2026-03-05',22)]}
Path(__file__).with_name('tj031101-daily-observation.json').write_text(json.dumps(data,ensure_ascii=False,separators=(',',':'))+'\n')
for key,d in data.items():print(key,d['result']['flow_year_linkage']['flow_year']['ganzhi'],d['result']['flow_month_linkage']['flow_month']['ganzhi'],d['result']['hour_layer']['status'])
