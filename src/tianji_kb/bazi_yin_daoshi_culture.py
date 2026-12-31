"""Two separately source-pinned historical names. No chart inference or AI."""
import re
from .runtime_catalog import RuntimeUnavailable,digest

MARK='sanming-yin-daoshi-v1'
SCOPE='仅《三命通会》卷五印绶、倒食两篇传统名义及原书印绶举例；不提供个人测算、完整十神规则、格局或吉凶判断。'
NAMES={'印绶': '印綬', '倒食': '倒食'}
CHAPTERS={'印绶': '卷五·論印綬', '倒食': '卷五·論倒食'}
SIDS=('bazi.source.sanming-yin-daoshi-nlc-v1', 'bazi.source.sanming-yin-daoshi-harvard-v1')
SOURCE_SHA=('eea03c2ba82dfe1c034265d41efcde5d00d2bf718742ab87f0f4c5e119f9dbd4', '03e069bd4a05ddad7568b71ce8c06017159e326477c03c1e57c1240239a4478b')
PDFS=('dd89e728b1bd0e5e84e7696c1fefd199fb923c402a6b65c046003e688866b5b0', 'ecf33909cf47822f144f315935e377fd1bc8475533db7497230a2a819b191831')
CATALOGS=('NLC892-411999029701-67241', 'DRS 53262215 v.5')
LABELS=('国图明万历刻本', '哈佛燕京约1735补刊本')
PINS={'印绶': '6b94302d35c03853415e072d1bf32e011198e707ffc606c3688be83586a23649', '倒食': '573ec87f0d71e026c4da2d355f22359683b45012e124ad0b8280aafe1343c702'}

ALIASES={"印绶":"印绶","印綬":"印绶","倒食":"倒食"}
QUOTE_LENGTHS={"印绶":25,"倒食":7}
ED_KEYS=("nlc","harvard")
PREFIX="bazi.term."+MARK+"."
UNAVAILABLE="印绶倒食名目的原典来源尚未完成核验"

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
              and source.get("content_path")=="data/quarantine/public_domain_snapshots/sanming_yin_daoshi/"+ED_KEYS[j]+"-v1.json"
              and source.get("kind")=="classical" and source.get("provenance_kind")=="library_scan"
              and source.get("public_domain") is True and source.get("evidence_level")=="C"
              and source.get("commit") is None and source.get("blob_sha") is None)
    ids={eid for eid in model["entities"] if eid.startswith(PREFIX)}
    _must(ids=={PREFIX+f"{i:02d}" for i in range(2)} and set(PINS)==set(NAMES)==set(CHAPTERS))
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
            _must(s.get("text")==quote and type(quote) is str and len(quote)==QUOTE_LENGTHS[key] and re.fullmatch(r"[㐀-鿿]+",quote)
                  and type(loc) is str and re.fullmatch(r"PDF [1-9][0-9]?[LR]，論"+name+r"题名后正文首句",loc))
            citations.append({"edition":LABELS[j],"chapter":CHAPTERS[key],"locator":loc,"text":quote,"grade":"C"})
        _must(citations[0]["text"]==citations[1]["text"])
        row={"key":key,"historical_name":name,"gloss":gloss,"edition_note":note,"editions":citations}
        _must(digest(row)==PINS[key]);items[key]=row
    return items

def lookup(name,model):
    if not valid(name):
        raise ValueError("请选择印绶或倒食")
    try:
        return {"status":"reviewed_culture_lookup","scope":SCOPE,**_entries(model)[ALIASES[name]],"ai_enabled":False}
    except RuntimeUnavailable:
        raise
    except (KeyError,TypeError,ValueError,AttributeError,IndexError) as exc:
        raise RuntimeUnavailable(UNAVAILABLE) from exc
