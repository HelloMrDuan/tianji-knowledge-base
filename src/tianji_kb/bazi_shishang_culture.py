"""Two separately source-pinned historical names. No chart inference or AI."""
import re
from .runtime_catalog import RuntimeUnavailable,digest

MARK='sanming-shishang-v1'
SCOPE='仅《三命通会》卷五伤官、食神两篇传统名目与原典所举天干示例；不提供个人测算、完整十神规则、格局或吉凶判断。'
NAMES={'伤官': '傷官', '食神': '食神'}
CHAPTERS={'伤官': '卷五·論傷官', '食神': '卷五·論食神'}
SIDS=('bazi.source.sanming-shishang-nlc-v1', 'bazi.source.sanming-shishang-harvard-v1')
SOURCE_SHA=('9ee7bb571dfbd146b2b9eed7c409ebdecb5f690be536302e3ecd61b02dc3e8fe', '55f3cfd81915e19a1bdf103674a331585299b760934e0a6b190be7a97c51b18d')
PDFS=('dd89e728b1bd0e5e84e7696c1fefd199fb923c402a6b65c046003e688866b5b0', 'ecf33909cf47822f144f315935e377fd1bc8475533db7497230a2a819b191831')
CATALOGS=('NLC892-411999029701-67241', 'DRS 53262215 v.5')
LABELS=('国图明万历刻本', '哈佛燕京约1735补刊本')
PINS={'伤官': 'cd1a8148eb13430d71f89f3a9adee7fcb092cb9ce151813b10c6b85eda5da2b3', '食神': 'c1348a5bcad3a630ea3599fbb76c5506592f5f5d1db34afd2c2ab06ac52d4212'}

ALIASES={"伤官":"伤官","傷官":"伤官","食神":"食神"}
ED_KEYS=("nlc","harvard")
PREFIX="bazi.term."+MARK+"."
UNAVAILABLE="食伤名目的原典来源尚未完成核验"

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
              and source.get("content_path")=="data/quarantine/public_domain_snapshots/sanming_shishang/"+ED_KEYS[j]+"-v1.json"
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
            _must(s.get("text")==quote and type(quote) is str and 3<=len(quote)<=24 and re.fullmatch(r"[㐀-鿿]+",quote)
                  and type(loc) is str and re.fullmatch(r"PDF [1-9][0-9]?[LR]，論"+name+r"题名后正文首句",loc))
            citations.append({"edition":LABELS[j],"chapter":CHAPTERS[key],"locator":loc,"text":quote,"grade":"C"})
        _must(citations[0]["text"]==citations[1]["text"])
        row={"key":key,"historical_name":name,"gloss":gloss,"edition_note":note,"editions":citations}
        _must(digest(row)==PINS[key]);items[key]=row
    return items

def lookup(name,model):
    if not valid(name):
        raise ValueError("请选择伤官或食神")
    try:
        return {"status":"reviewed_culture_lookup","scope":SCOPE,**_entries(model)[ALIASES[name]],"ai_enabled":False}
    except RuntimeUnavailable:
        raise
    except (KeyError,TypeError,ValueError,AttributeError,IndexError) as exc:
        raise RuntimeUnavailable(UNAVAILABLE) from exc
