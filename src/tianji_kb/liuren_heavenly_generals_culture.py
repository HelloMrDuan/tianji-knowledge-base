"""Source-bound historical nomenclature only; not a chart or a placement rule."""
from hashlib import sha256
from .runtime_catalog import RuntimeUnavailable

SCOPE = "仅查阅两种古籍的天将名目与异说，不起贵人、不排天将、不作吉凶判断。"
MARK = "liuren-heavenly-generals-culture-v1"
PREFIX = "liuren.section.heavenly-generals-culture-v1."
KEYS = ("zhinan", "mengxi")
SOURCES = ("liuren.source.zhinan-nlc-1925-heavenly-generals-v1",
           "liuren.source.mengxi-nlc-ming-heavenly-generals-v1")
PDFS = ("b2c24631dcc855bd0e2b1578b1050b26c792bc8e52b7bab6dbeae6ed2bc3db5d",
        "90fd7af8e4520da78000c8d4794d3e6f3e484017bbea15145f96cacdc35a8930")
LABELS = ("六壬指南（国图1925校勘本）", "梦溪笔谈（国图明刻本）")
CONCEPTS = ("贵人","腾蛇","朱雀","六合","勾陈","青龙","天空","白虎","太常","玄武","太阴","天后")
TERMS = CONCEPTS + ("天乙","真武")
PINS = (
    {"alias":("0925445cc90617abcd4b32c2bd22872751ecbc96a02857c7f52dc2aed33cdbad","PDF 17；卷一七"),
     "front":("21334653d1bbf5ad56d97bf108e4a51c276927b7c2f97c82e785cee41c9e3bbe","PDF 18；卷一八"),
     "back":("fda783118a3ff035792c2b7de25da68512c0cbec9021a4a39500be7889adfb53","PDF 18；卷一八")},
    {"count":("cd512081cd6a3d1e74b787dc514901a48e744de22a7a8c97dbebf478f13e50dd","PDF 5"),
     "leader":("5699bfba4214d4352ac755300f9c29574ae3f4d6afac022fb100200f6aa2446a","PDF 5"),
     "front":("21334653d1bbf5ad56d97bf108e4a51c276927b7c2f97c82e785cee41c9e3bbe","PDF 5"),
     "back":("2756dd90b3c01141cc9c7a15a4114a66de8fe4036aecdf404c1f8c3841824645","PDF 5"),
     "empty":("167bc07378525a750415b2fafd4ba88482bc1c16708d8388346a028ab7c4d7ea","PDF 5"),
     "doubt":("324042438e75c1ba0ec67bf7410611773be5db611f2d13b1df3633ec9abb334d","PDF 5")}
)
FRONT = ("蛇（首字疑读）","朱雀","六合","勾陳","青龍")
BACK = (("天空","白虎","太常","玄武","太陰","天后"), ("天后","太陰","真武","太常","白虎"))

def _must(ok):
    if not ok:
        raise RuntimeUnavailable("天将古籍查阅来源尚未完成审定")

def _entity(model, eid, kind):
    value = model["entities"].get(eid)
    _must(isinstance(value,(tuple,list)) and len(value)==2 and value[0]==kind and isinstance(value[1],dict))
    return value[1]

def _sections(model, i):
    key,sid,pdf = KEYS[i],SOURCES[i],PDFS[i]
    source = model["sources"].get(sid,{})
    _must(source.get("source_id")==sid and source.get("pdf_sha256")==pdf and
          source.get("repository")=="National Library of China" and source.get("kind")=="classical" and
          source.get("provenance_kind")=="library_scan" and source.get("public_domain") is True and
          source.get("evidence_level")=="C" and source.get("commit") is None and source.get("blob_sha") is None)
    cls="liuren.classic.heavenly-generals-culture-v1."+key
    ch="liuren.chapter.heavenly-generals-culture-v1."+key
    c=_entity(model,cls,"classics"); h=_entity(model,ch,"chapters")
    _must(c.get("source_id")==sid and c.get("domain")==h.get("domain")=="liuren" and h.get("classic_id")==cls)
    out={}
    for suffix,(digest,loc) in PINS[i].items():
        s=_entity(model,PREFIX+key+"."+suffix,"sections")
        _must(s.get("domain")=="liuren" and s.get("source_id")==sid and s.get("classic_id")==cls and
              s.get("chapter_id")==ch and s.get("review",{}).get("status")=="approved" and
              s.get("review",{}).get("scope")==MARK and s.get("locator")==loc and
              type(s.get("text")) is str and sha256(s["text"].encode()).hexdigest()==digest)
        out[suffix]={"text":s["text"],"locator":loc,"grade":"C"}
    return out

def lookup(term,model):
    if type(term) is not str or term not in TERMS:
        raise ValueError("请选择一个审定天将名目")
    try:
        for j,name in enumerate(CONCEPTS,1):
            c=_entity(model,f"liuren.concept.general{j}","concepts")
            _must(c.get("domain")=="liuren" and c.get("kind")=="heavenly_general" and c.get("attributes",{}).get("name")==name)
        editions=[]
        for i in range(2):
            sections=_sections(model,i)
            # Only source-attested names; no inference from either passage into a chart.
            state="listed"
            if term=="腾蛇":
                state="uncertain_reading"; refs=["front"]
            elif term=="天乙":
                state="alias" if i==0 else "not_attested"; refs=["alias"] if i==0 else []
            elif term=="贵人":
                refs=["alias"] if i==0 else ["leader"]
            elif i==1 and term=="天空":
                state="empty_position"; refs=["empty"]
            elif (i==0 and term=="真武") or (i==1 and term=="玄武"):
                state="not_attested"; refs=[]
            elif term in CONCEPTS[2:6]:
                refs=["front"]
            else:
                refs=["back"]
            notes=("天乙即贵人，不另计第十三名；一主、前五、后六为本选段名目。",
                   "本选段记十一神将；天空为空位而非神将；真武与太阴位置异说原文存疑，不作裁决。")
            # Always include the explanatory excerpt(s) for the edition, independently of match.
            context=["alias"] if i==0 else ["count","empty","doubt"]
            editions.append({"edition":LABELS[i],"grade":"C","count":12 if i==0 else 11,
                "leader":"貴人","front":list(FRONT),"back":list(BACK[i]),"match":state,
                "evidence":[sections[k] for k in refs],
                "context":[sections[k] for k in context],"note":notes[i]})
        return {"status":"reviewed_culture_lookup","term":term,"scope":SCOPE,
                "editions":editions,"ai_enabled":False}
    except RuntimeUnavailable:
        raise
    except (KeyError,TypeError,ValueError,AttributeError) as exc:
        raise RuntimeUnavailable("天将古籍查阅来源尚未完成审定") from exc
