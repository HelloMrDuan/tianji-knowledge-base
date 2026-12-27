"""Exact-symbol historical gloss lookup. No chart computation, prediction or AI."""
import re
from .runtime_catalog import RuntimeUnavailable, digest

STEMS = "甲乙丙丁戊己庚辛壬癸"
BRANCHES = "子丑寅卯辰巳午未申酉戌亥"
SCOPE = "仅两版《三命通会》卷一传统单字释名；不代表现代字源，不推个人性格、吉凶、出生日期或五行强弱。"
MARK = "sanming-ganzhi-gloss-v1"
PREFIX = "bazi.term."+MARK+"."
KEYS = ("nlc", "harvard")
SIDS = ("bazi.source.sanming-ganzhi-gloss-nlc-v1","bazi.source.sanming-ganzhi-gloss-harvard-v1")
PDFS = ("c86de59f4225cba980d2b28b401b93ab7082195e7a56487ae32b6ea2a25ef6ae","af48a02807222915574a7b03f2bcda1dea2810f69fe7112ee8c40967bc8de2d5")
SOURCE_SHA = ("2c40ceb3ca503492f40bcff3dc21aa5163365d02c4ca63da16283d88a2e7cd34","cc8412f0a9c1d0bdd3fe25fcc8622440cfba2c2bb0e02b2e13d79f9c26123fb6")
LABELS = ("国图明万历刻本","哈佛燕京约1735补刊本")
CHAPTERS = {"stem":"卷一·論十干名字之義","branch":"卷一·論十二支名字之義"}
# Digest of a reviewed minimal public projection; no quote or private content in code.
PINS = {'甲': 'c608edfd938b9436944163570235a4569ea5a234c066f7cf90911727bc63ce8b', '乙': 'fd119c5458e34da39eb00f5843f964e04e150ee9d1183892cec57cee832154e0', '丙': '029f7115f3040b9d798230690dc8b2595eb999dfd94b04756e1774cc314c23bb', '丁': 'eb1b97e0ccf1955503f8b5ecda1a610d35873eec679abfe6f7fd918fb1a1de00', '戊': '61aa4733db9d6d0b1729313adcec02597b699be5f0f56f3853b8ebef50bfb1ea', '己': '95a1816f3d253adb36f1d351e9c23b01d051b1002e1500d83b9a00c56a0fc43d', '庚': '938e83e41b5ef254a2915decc90d6b777f06c76dfe9386ca091023f3b2fcdeed', '辛': 'bba62e93af628820b575ab5732e53d1085662289c44e3c355836bb95593e39bf', '壬': 'fda75761a2b5368d9dfdb9568adfa872d26160dc8ef54c482bdb7603de0d54c4', '癸': '79eb5434b8555171e7a3f857571789631d391a2a4c361cf6d4a5901447cdf493', '子': 'dca4a98b063b8aada6cce8603d1a7004089efb59be1f18b86a9e8207e48e0794', '丑': 'd47542357404e8a68003b4ee3fe41cedbeed5587661b937d2577d092fd327f94', '寅': 'd57b110f583aa8259781186e08cb89c982380a301c3b8ab17d10292ba45259ec', '卯': 'ae0dfda7d93918063d0761eb1194b3982ab2a5793efb8a2b4efd64c1dea3fbee', '辰': '80dfb6c2ea5ddb1e6ac061b89ac1e325be370c0eeacc64f93ebccc50f30cc5f2', '巳': '95730148a7bf4859ee8478b9abe3bbcf0805e9cee20d0faac992fa7bc8b926c7', '午': '3c53ec545c2b449cb0981b1d3648b3fa1ea09ef3f366328fa5b7524628374106', '未': 'ae0d87f6ee7a67ac573275ba6f87adfca7aa02757ab8d03fe585f65f945309ac', '申': '739da42de815ea1ded8d0e507994c27f63400955047c00389625e37c22fad00d', '酉': '2fd7c0f17c403ea9f0cab5d55cb24f61b02fd4789aa1e4f6fd4ca1b5641cfc7c', '戌': '38f409d2765189fc05e151ba2ad4b52c20eaee898d25b34e8221cb3448ec9314', '亥': '7ea5768a0b71b0ecb207b098a7ad2ac4d9594cad53ce541fa62b4e4762c3ea31'}

def valid(kind, symbol):
    return type(symbol) is str and len(symbol)==1 and (
        (kind=="stem" and symbol in STEMS) or (kind=="branch" and symbol in BRANCHES))

def _must(ok):
    if not ok: raise RuntimeUnavailable("传统单字释名来源尚未完成审定")

def _entity(model,eid,collection):
    item=model["entities"].get(eid)
    _must(isinstance(item,(tuple,list)) and len(item)==2 and item[0]==collection and isinstance(item[1],dict))
    _must(item[1].get("id")==eid and item[1].get("domain")=="bazi")
    return item[1]

def _entries(model):
    for sid,pdf,source_hash in zip(SIDS,PDFS,SOURCE_SHA):
        s=model["sources"].get(sid,{})
        _must(s.get("source_id")==sid and s.get("pdf_sha256")==pdf and s.get("sha256")==source_hash and
              s.get("kind")=="classical" and s.get("provenance_kind")=="library_scan" and
              s.get("public_domain") is True and s.get("evidence_level")=="C" and
              s.get("commit") is None and s.get("blob_sha") is None)
    symbols=STEMS+BRANCHES
    ids={eid for eid in model["entities"] if eid.startswith(PREFIX)}
    _must(ids=={PREFIX+f"{i:02d}" for i in range(22)} and set(PINS)==set(symbols))
    rows={}
    for i,symbol in enumerate(symbols):
        kind="stem" if i<10 else "branch"
        term=_entity(model,PREFIX+f"{i:02d}","terms")
        a=term["attributes"]
        _must(term.get("name")==symbol+"·传统单字释名" and term.get("confidence")=="medium" and
              term.get("aliases")==[] and term.get("related_terms")==[] and
              set(a)=={"scope","kind","symbol","edition_note","reading_uncertain"} and
              a["scope"]==MARK and a["kind"]==kind and a["symbol"]==symbol and
              type(a["reading_uncertain"]) is bool and len(term["source_refs"])==2)
        gloss=term["definition"];note=a["edition_note"]
        _must(type(gloss) is str and 1<=len(gloss)<=120 and type(note) is str and 1<=len(note)<=160)
        citations=[]
        for j,ref in enumerate(term["source_refs"]):
            sid=SIDS[j]; key=KEYS[j]; cls="bazi.classic."+MARK+"."+key
            chapter="bazi.chapter."+MARK+"."+key+"."+kind
            section="bazi.section."+MARK+"."+key+f".{i:02d}"
            _must(set(ref)=={"source_id","section_id","original_text","role"} and ref["source_id"]==sid and
                  ref["section_id"]==section and ref["role"]=="classical")
            c=_entity(model,cls,"classics");h=_entity(model,chapter,"chapters");s=_entity(model,section,"sections")
            _must(c.get("source_id")==sid and c.get("body_stage")=="quarantine" and h.get("classic_id")==cls and
                  h.get("name")==CHAPTERS[kind] and s.get("source_id")==sid and s.get("classic_id")==cls and
                  s.get("chapter_id")==chapter and s.get("name")==symbol+"·古籍释名" and
                  s.get("review",{}).get("status")=="approved" and s.get("review",{}).get("scope")==MARK)
            quote=ref["original_text"];loc=s.get("locator")
            _must(s.get("text")==quote and type(quote) is str and 3<=len(quote)<=20 and
                  re.fullmatch(r"[㐀-鿿]+",quote) and type(loc) is str and re.fullmatch(r"PDF \d+[RL]",loc))
            citations.append({"edition":LABELS[j],"chapter":CHAPTERS[kind],"locator":loc,"text":quote,"grade":"C"})
        row={"symbol":symbol,"kind":kind,"gloss":gloss,"edition_note":note,"reading_uncertain":a["reading_uncertain"],"editions":citations}
        _must(digest(row)==PINS[symbol])
        rows[symbol]=row
    return rows

def lookup(kind,symbol,model):
    if not valid(kind,symbol):
        raise ValueError("请选择一个合法的单字天干或地支")
    try:
        return {"status":"reviewed_culture_lookup","scope":SCOPE,**_entries(model)[symbol],"ai_enabled":False}
    except RuntimeUnavailable: raise
    except (KeyError,TypeError,ValueError,AttributeError,IndexError) as exc:
        raise RuntimeUnavailable("传统单字释名来源尚未完成审定") from exc
