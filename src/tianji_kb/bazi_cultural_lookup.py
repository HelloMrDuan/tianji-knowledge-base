"""Read-only exact-symbol lookup from the sealed, reviewed Canonical model.

This never chooses a natal pillar, promotes a divination rule or uses AI.
Missing/incomplete/unexpected evidence fails closed; there is no public fallback
lookup table.  The public response is freshly allowlisted, not a Canonical dump.
"""
from collections import Counter

from .foundations import CYCLE, BRANCHES
from .runtime_catalog import RuntimeUnavailable

PREFIX = "bazi.term.sanming-culture."
SOURCE_IDS = (
    "bazi.source.sanming-nlc-wanli-v1",
    "bazi.source.sanming-harvard-yongzheng-v1",
    "bazi.source.sanming-nlc-wanli-v3",
    "bazi.source.sanming-harvard-yongzheng-v3",
)
SCOPE = "仅传统干支名目及循环查阅。不选择生辰起算柱、不判断吉凶、五行强弱或个人命运。"
SCOPE_MARK = "sanming-culture-lookup-v1"
# These identify approved public scan editions only, not source body/manifests.
PDFS = (
    "c86de59f4225cba980d2b28b401b93ab7082195e7a56487ae32b6ea2a25ef6ae",
    "af48a02807222915574a7b03f2bcda1dea2810f69fe7112ee8c40967bc8de2d5",
    "603200e676eb05e29872696888a5c17a23e1bd600729cb7378db5b6f0afc3e1a",
    "aa05b09b345ce6c5a821a87346d0e97a3198082554d26aa527183687b4c8cbf9",
)
EDITION_LABELS = ("国图明万历刻本","哈佛燕京约1735补刊本")

def _must(ok):
    if not ok: raise RuntimeUnavailable("传统干支查阅来源尚未完成审定")

def _entity(model, eid, kind):
    value = model["entities"].get(eid)
    _must(isinstance(value,(tuple,list)) and len(value)==2 and value[0]==kind and isinstance(value[1],dict))
    return value[1]

def _is_label(text):
    return type(text) is str and 2 <= len(text) <= 5 and all("\u3400" <= c <= "\u9fff" for c in text)

def _page_label(text):
    import re
    return type(text) is str and re.fullmatch(r"PDF \d+[RL](?:[–-]\d*[RL])?(?:;\d+[RL](?:[–-]\d*[RL])?)*",text) is not None

def _edition(model, ref, sid, *, membership, label_only=True):
    _must(set(ref)=={"source_id","section_id","original_text","role"} and ref["source_id"]==sid and ref["role"]=="classical")
    sector=_entity(model,ref["section_id"],"sections")
    source=model["sources"][sid]
    _must(sector.get("source_id")==sid and sector.get("domain")=="bazi" and sector.get("review",{}).get("status")=="approved")
    _must(sector.get("review",{}).get("scope")==SCOPE_MARK and sector.get("text")==ref["original_text"])
    _must(sector.get("name")==membership and _page_label(sector.get("locator")))
    chapter=_entity(model,sector["chapter_id"],"chapters")
    classic=_entity(model,sector["classic_id"],"classics")
    _must(chapter.get("classic_id")==classic.get("id")==sector["classic_id"] and classic.get("source_id")==sid)
    _must(chapter.get("domain")==classic.get("domain")=="bazi")
    index=SOURCE_IDS.index(sid)
    chapter_title="卷一·論納音取象" if index<2 else "卷三·論空亡"
    _must(chapter.get("name")==chapter_title and source.get("kind")=="classical"
          and source.get("provenance_kind")=="library_scan" and source.get("public_domain") is True
          and source.get("evidence_level")=="C")
    text=ref["original_text"]
    _must(_is_label(text) if label_only else type(text) is str and 8<=len(text)<=24
          and all("\u3400"<=c<="\u9fff" for c in text))
    # locators and text are curated short excerpts only; never raw URL/hash/IDs.
    return {"edition":EDITION_LABELS[index%2],"chapter":chapter_title,"locator":sector["locator"],"text":text,"grade":"C"}

def _validated(model):
    for sid,pdf in zip(SOURCE_IDS,PDFS):
        source=model["sources"].get(sid,{})
        _must(source.get("source_id")==sid and source.get("pdf_sha256")==pdf)
    rows={}
    counts=Counter()
    terms={eid for eid,v in model["entities"].items() if eid.startswith(PREFIX)}
    _must(terms=={PREFIX+f"nayin-{i:02d}" for i in range(30)}|{PREFIX+"xunkong"})
    for i in range(30):
        term=_entity(model,PREFIX+f"nayin-{i:02d}","terms")
        attrs=term["attributes"];pair=list(CYCLE[i*2:i*2+2])
        _must(term.get("domain")=="bazi" and set(attrs)=={"scope","pair","element","n_reading_uncertain"}
              and attrs["scope"]==SCOPE_MARK and attrs["pair"]==pair and type(attrs["n_reading_uncertain"]) is bool
              and attrs["element"] in "金木水火土" and len(attrs["element"])==1)
        refs=term["source_refs"]
        _must(len(refs) in (2,3))
        member="".join(pair)
        n=_edition(model,refs[0],SOURCE_IDS[0],membership=member)
        h=_edition(model,refs[1],SOURCE_IDS[1],membership=member)
        _must(n["text"][-1]==h["text"][-1]==attrs["element"])
        # Only an exact separately reviewed source ref can introduce an alternate.
        alternate=[]
        if len(refs)==3:
            extra=_edition(model,refs[2],SOURCE_IDS[0],membership=member+"·異文")
            _must(extra["text"]!=n["text"] and extra["text"][-1]==attrs["element"])
            alternate=[extra]
        n["reading_uncertain"]=attrs["n_reading_uncertain"]
        h["reading_uncertain"]=False
        n["alternate_readings"]=alternate
        h["alternate_readings"]=[]
        rows[i]={"pair":pair,"element":attrs["element"],"editions":[n,h]}
        counts[attrs["element"]]+=1
    _must(counts==Counter(dict.fromkeys("金木水火土",6)))
    x=_entity(model,PREFIX+"xunkong","terms")
    _must(x.get("domain")=="bazi" and x.get("attributes")=={"scope":SCOPE_MARK}
          and len(x["source_refs"])==2)
    xs=[_edition(model,ref,sid,membership="甲子旬例",label_only=False)
        for ref,sid in zip(x["source_refs"],SOURCE_IDS[2:])]
    _must(xs[0]["text"]==xs[1]["text"])
    return rows,xs

def lookup(ganzhi,model):
    """Caller supplies the already integrity-checked runtime catalog model."""
    if type(ganzhi) is not str or ganzhi not in CYCLE:
        raise ValueError("请选择一个合法的六十干支")
    try:
        rows,xs=_validated(model)
        i=CYCLE.index(ganzhi)
        head=i//10*10
        members=list(CYCLE[head:head+10])
        return {"status":"reviewed_culture_lookup","scope":SCOPE,"ganzhi":ganzhi,
                "nayin":rows[i//2],
                "xunkong":{"xun_start":members[0],"members":members,
                           "unlisted_branches":[BRANCHES[(head+j)%12] for j in (10,11)],
                           "editions":xs,
                           "note":"六十项由干支循环推导；底本以甲子旬为例。"},
                "ai_enabled":False}
    except RuntimeUnavailable: raise
    except (KeyError,TypeError,ValueError,AttributeError) as exc:
        raise RuntimeUnavailable("传统干支查阅来源尚未完成审定") from exc
