"""Four separately source-pinned historical names. No chart inference or AI."""
import re
from .runtime_catalog import RuntimeUnavailable,digest

MARK='sanming-officer-wealth-v1'
SCOPE='仅《三命通会》卷五正官、偏官、正财、偏财四篇传统名目与原典所举天干示例；不提供个人测算、十神完整规则、职业财富预测或吉凶。'
NAMES={'正官': '正官', '偏官': '偏官', '正财': '正財', '偏财': '偏財'}
CHAPTERS={'正官': '卷五·論正官', '偏官': '卷五·論偏官', '正财': '卷五·論正財', '偏财': '卷五·論偏財'}
SIDS=('bazi.source.sanming-officer-wealth-nlc-v1', 'bazi.source.sanming-officer-wealth-harvard-v1')
SOURCE_SHA=('303f332f7dcd5ca5385df00855724f43e3042f652d9222f3558b6f697e8d5e39', 'cf98c0baa75227ff4adc173e02a48c9788d34ab04b3a4f655e5cdc0d1353b452')
PDFS=('0e67d177f4fe346988f67df33fe82df9df1bdecbd21d359f07716b6b95eda5d1', 'ecf33909cf47822f144f315935e377fd1bc8475533db7497230a2a819b191831')
CATALOGS=('NLC892-411999029701-67240', 'DRS 53262215 v.5')
LABELS=('国图明万历刻本', '哈佛燕京约1735补刊本')
PINS={'正官': '4f80e39fa47328d9139068d7a587ec0e55f9a9ba4ce58c1fd30a11206e981983', '偏官': '748173d465ee317866e4731cd2cf8c838b77c89bab2e109637f2ddedf4608c1b', '正财': 'c14df539bbfe5c224fc2a359a952e6855bac8ed5649d610de0b47292932cc0df', '偏财': '008091ee34c489443aa8c03eae08a48d52850c9b0b1855899fc0d97baf796da9'}

ALIASES={"正官":"正官","偏官":"偏官","正财":"正财","正財":"正财","偏财":"偏财","偏財":"偏财"}
ED_KEYS=("nlc","harvard")
PREFIX="bazi.term."+MARK+"."
UNAVAILABLE="官财正偏名目的原典来源尚未完成核验"

def valid(name):
    return type(name) is str and name in ALIASES

def _must(ok):
    if not ok:
        raise RuntimeUnavailable(UNAVAILABLE)

def _entity(model,eid,collection):
    item=model["entities"].get(eid)
    _must(isinstance(item,(tuple,list)) and len(item)==2 and item[0]==collection and isinstance(item[1],dict))
    _must(item[1].get("id")==eid and item[1].get("domain")=="bazi")
    return item[1]

def _entries(model):
    for j,sid in enumerate(SIDS):
        source=model["sources"].get(sid,{})
        _must(source.get("source_id")==sid and source.get("pdf_sha256")==PDFS[j] and source.get("sha256")==SOURCE_SHA[j]
              and source.get("catalog_id")==CATALOGS[j] and source.get("review_scope")==SCOPE
              and source.get("content_path")=="data/quarantine/public_domain_snapshots/sanming_officer_wealth/"+ED_KEYS[j]+"-v1.json"
              and source.get("kind")=="classical" and source.get("provenance_kind")=="library_scan"
              and source.get("public_domain") is True and source.get("evidence_level")=="C"
              and source.get("commit") is None and source.get("blob_sha") is None)
    ids={eid for eid in model["entities"] if eid.startswith(PREFIX)}
    _must(ids=={PREFIX+f"{i:02d}" for i in range(4)} and set(PINS)==set(NAMES)==set(CHAPTERS))
    items={}
    for i,(key,name) in enumerate(NAMES.items()):
        t=_entity(model,PREFIX+f"{i:02d}","terms");a=t["attributes"]
        _must(t.get("name")==key+"·篇首历史名目" and t.get("confidence")=="medium" and t.get("aliases")==[] and t.get("related_terms")==[]
              and set(a)=={"scope","key","historical_name","edition_note"} and a["scope"]==MARK and a["key"]==key and a["historical_name"]==name
              and len(t["source_refs"])==2)
        gloss=t["definition"];note=a["edition_note"]
        _must(type(gloss) is str and 1<=len(gloss)<=180 and type(note) is str and 1<=len(note)<=160)
        citations=[]
        for j,ref in enumerate(t["source_refs"]):
            sid=SIDS[j];ed=ED_KEYS[j];cid="bazi.classic."+MARK+"."+ed
            hid="bazi.chapter."+MARK+"."+ed+f".{i:02d}";sec="bazi.section."+MARK+"."+ed+f".{i:02d}"
            _must(set(ref)=={"source_id","section_id","original_text","role"} and ref["source_id"]==sid and ref["section_id"]==sec and ref["role"]=="classical")
            c=_entity(model,cid,"classics");h=_entity(model,hid,"chapters");s=_entity(model,sec,"sections")
            _must(c.get("source_id")==sid and c.get("body_stage")=="quarantine"
                  and h.get("classic_id")==cid and h.get("name")==CHAPTERS[key] and h.get("locator")==CATALOGS[j]
                  and s.get("classic_id")==cid and s.get("chapter_id")==hid and s.get("source_id")==sid
                  and s.get("name")==key+"·篇首示例" and s.get("review",{}).get("status")=="approved" and s.get("review",{}).get("scope")==MARK)
            quote=ref["original_text"];loc=s.get("locator")
            _must(s.get("text")==quote and type(quote) is str and 3<=len(quote)<=24 and re.fullmatch(r"[㐀-鿿]+",quote)
                  and type(loc) is str and re.fullmatch(r"PDF [1-9][0-9]?[LR]，論"+name+r"题名后正文首句",loc))
            citations.append({"edition":LABELS[j],"chapter":CHAPTERS[key],"locator":loc,"text":quote,"grade":"C"})
        _must(citations[0]["text"]==citations[1]["text"])
        row={"key":key,"historical_name":name,"gloss":gloss,"edition_note":note,"editions":citations}
        _must(digest(row)==PINS[key]);items[key]=row
    return items

def lookup(name,model):
    if not valid(name):
        raise ValueError("请选择正官、偏官、正财、偏财之一")
    try:
        return {"status":"reviewed_culture_lookup","scope":SCOPE,**_entries(model)[ALIASES[name]],"ai_enabled":False}
    except RuntimeUnavailable:
        raise
    except (KeyError,TypeError,ValueError,AttributeError,IndexError) as exc:
        raise RuntimeUnavailable(UNAVAILABLE) from exc
