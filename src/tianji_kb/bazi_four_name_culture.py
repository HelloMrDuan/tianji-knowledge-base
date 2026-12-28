"""Four historical naming categories; independent lookup, never chart inference."""
import re
from .runtime_catalog import RuntimeUnavailable,digest

MARK="sanming-four-name-v1"
SCOPE="仅《三命通会》卷五印、食、官、财四类传统名目的历史解释；不提供个人测算、现代性别关系判断、吉凶或完整十神规则。"
CHAPTER="卷五·論古人立印食官財名義"
NAMES={"印":"印綬","食":"食神","官":"官煞","財":"妻財"}
ALIASES={"印":"印","印绶":"印","印綬":"印","食":"食","食神":"食","官":"官","官煞":"官","財":"財","财":"財","妻財":"財","妻财":"財"}
ED_KEYS=("nlc","harvard")
LABELS=("国图明万历刻本","哈佛燕京约1735补刊本")
SIDS=tuple("bazi.source.sanming-four-name-"+k+"-v1" for k in ED_KEYS)
CATALOGS=("NLC892-411999029701-67240","DRS 53262215 v.5")
PDFS=("0e67d177f4fe346988f67df33fe82df9df1bdecbd21d359f07716b6b95eda5d1","ecf33909cf47822f144f315935e377fd1bc8475533db7497230a2a819b191831")
SOURCE_SHA=("67a7325a1860a71c015869f7be416e040e8c6adff7a3c821f5c5e2efde001310","d46b099349a2eca345e8357e45e1dc94e6047cd64cf0d78e2d51162321e095ea")
PINS={"印":"157dacdd6f82fd0f40c77df451054f14d4eb76b343138b4dda5f3b3a211d696c","食":"c66aba200f4acca50ac469b5c4082be6b056b3f3f6cdabe8578fbfc9554309c2","官":"f084e5fb7fc187b98bc3d625ac014b4a209ae464d4c13260c427e2dd9783619e","財":"d74ee72a7445cca9610118e921f2c08e6a9b5804cffe2da15283ad11ba968579"}
PREFIX="bazi.term."+MARK+"."

def valid(name):
    return type(name) is str and name in ALIASES

def _must(ok):
    if not ok:raise RuntimeUnavailable("印食官财名义的原典来源尚未完成审定")

def _entity(model,eid,collection):
    item=model["entities"].get(eid)
    _must(isinstance(item,(tuple,list)) and len(item)==2 and item[0]==collection and isinstance(item[1],dict))
    _must(item[1].get("id")==eid and item[1].get("domain")=="bazi")
    return item[1]

def _entries(model):
    for j,sid in enumerate(SIDS):
        s=model["sources"].get(sid,{})
        _must(s.get("source_id")==sid and s.get("pdf_sha256")==PDFS[j] and s.get("sha256")==SOURCE_SHA[j] and
              s.get("catalog_id")==CATALOGS[j] and s.get("content_path")=="data/quarantine/public_domain_snapshots/sanming_four_name/"+ED_KEYS[j]+"-v1.json" and
              s.get("kind")=="classical" and s.get("provenance_kind")=="library_scan" and s.get("public_domain") is True and
              s.get("evidence_level")=="C" and s.get("commit") is None and s.get("blob_sha") is None)
    ids={eid for eid in model["entities"] if eid.startswith(PREFIX)}
    _must(ids=={PREFIX+f"{i:02d}" for i in range(4)} and set(PINS)==set(NAMES))
    items={}
    for i,(key,name) in enumerate(NAMES.items()):
        t=_entity(model,PREFIX+f"{i:02d}","terms");a=t["attributes"]
        _must(t.get("name")==key+"·传统名义" and t.get("confidence")=="medium" and t.get("aliases")==[] and t.get("related_terms")==[] and
              set(a)=={"scope","key","historical_name","edition_note"} and a["scope"]==MARK and a["key"]==key and a["historical_name"]==name and len(t["source_refs"])==2)
        gloss=t["definition"];note=a["edition_note"]
        _must(type(gloss) is str and 1<=len(gloss)<=180 and type(note) is str and 1<=len(note)<=160)
        citations=[]
        for j,ref in enumerate(t["source_refs"]):
            sid=SIDS[j];ed=ED_KEYS[j];cid="bazi.classic."+MARK+"."+ed;hid="bazi.chapter."+MARK+"."+ed;sec="bazi.section."+MARK+"."+ed+f".{i:02d}"
            _must(set(ref)=={"source_id","section_id","original_text","role"} and ref["source_id"]==sid and ref["section_id"]==sec and ref["role"]=="classical")
            c=_entity(model,cid,"classics");h=_entity(model,hid,"chapters");s=_entity(model,sec,"sections")
            _must(c.get("source_id")==sid and c.get("body_stage")=="quarantine" and h.get("classic_id")==cid and h.get("name")==CHAPTER and
                  h.get("locator")==CATALOGS[j] and s.get("classic_id")==cid and s.get("chapter_id")==hid and s.get("source_id")==sid and
                  s.get("name")==key+"·传统名义" and s.get("review",{}).get("status")=="approved" and s.get("review",{}).get("scope")==MARK)
            quote=ref["original_text"];loc=s.get("locator")
            _must(s.get("text")==quote and type(quote) is str and 3<=len(quote)<=24 and re.fullmatch(r"[㐀-鿿]+",quote) and
                  type(loc) is str and re.fullmatch(r"PDF [23][LR] 正文右起第\d+(?:–\d+)?栏",loc))
            citations.append({"edition":LABELS[j],"chapter":CHAPTER,"locator":loc,"text":quote,"grade":"C"})
        row={"key":key,"historical_name":name,"gloss":gloss,"edition_note":note,"editions":citations}
        _must(digest(row)==PINS[key]);items[key]=row
    return items

def lookup(name,model):
    if not valid(name):raise ValueError("请选择印、食、官、财四类之一")
    try:return {"status":"reviewed_culture_lookup","scope":SCOPE,**_entries(model)[ALIASES[name]],"ai_enabled":False}
    except RuntimeUnavailable:raise
    except (KeyError,TypeError,ValueError,AttributeError,IndexError) as exc:
        raise RuntimeUnavailable("印食官财名义的原典来源尚未完成审定") from exc
