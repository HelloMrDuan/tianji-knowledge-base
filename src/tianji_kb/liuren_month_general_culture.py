"""Exact historical month-general source lookup; not a calendar or chart rule."""
from hashlib import sha256
from .runtime_catalog import RuntimeUnavailable

KIND = "historical_month_general"
MARK = "liuren-month-general-culture-v1"
SOURCE = "liuren.source.zhinan-nlc-1925-month-general-culture-v1"
CLASSIC = "liuren.classic.month-general-culture-v1.zhinan"
CHAPTER = "liuren.chapter.month-general-culture-v1.zhinan"
SOURCE_PDF = 'b2c24631dcc855bd0e2b1578b1050b26c792bc8e52b7bab6dbeae6ed2bc3db5d'
SOURCE_HASH = '0bcf5560ed83bd7421b7b4f539fdab4fc7cf0ba04be9cef1113c95032c8e51b1'
SCOPE = "只查本版古籍的月将名称、历史中气名和星次，不据此重新排盘、换算现代星座、推算中气交界或占断。"
# Existing reviewed term identities mapped to pinned, separately admitted source sections.
# Not a month-general assignment table: no dates or solar-term calculation is provided.
PINS = (
    ('登明', '亥', 'liuren.term.t020', 'liuren.section.month-general-culture-v1.20', 'c02d3615d5adeebfb1c5f324e83fce2ff9a9d2c25828e510b0682430010be301', 'd28b417ea7b43158f45e1624501c71ce9eb1161c8526ad4c70db26f6b9e62bf6', 'PDF 12；书内卷一二；正文c1'),
    ('河魁', '戌', 'liuren.term.t021', 'liuren.section.month-general-culture-v1.21', 'f11b1b2712ca6ee97a6112d57372ec65cb5044c69845a5b3f69e5ce99dfe215e', 'fc345338c9ae4556de89cd13f6908bb168d92897bc4cbc6e8a5c2026c8b49bc1', 'PDF 12；书内卷一二；正文c1–c2'),
    ('从魁', '酉', 'liuren.term.t022', 'liuren.section.month-general-culture-v1.22', '16e890beff9b2c8e82db3761502be5bcdb9ee73b18efab0901fffbe254abd92d', '9bc778df281ff266aebb84fc3f8146d8321b916a48bd985cc6bf1e2930f38f53', 'PDF 12；书内卷一二；正文c2–c3'),
    ('传送', '申', 'liuren.term.t023', 'liuren.section.month-general-culture-v1.23', 'ba05454de1853c1b3a3c85cede6c929d8514e1e011143f3b5732e85aa51d9d34', '08b1c1b41dd52cc828aa3abca76c565351abadb417f0ad3412aecc9b544e48d4', 'PDF 12；书内卷一二；正文c3'),
    ('小吉', '未', 'liuren.term.t024', 'liuren.section.month-general-culture-v1.24', '4f37f7d13419c3752c2c3e66d59739d804c3a1e364cb8c6855096b656992a1d2', '2ddac014235077172b0a6332798892c118657aac9bf14abaf03b8da6307572a1', 'PDF 12；书内卷一二；正文c3–c4'),
    ('胜光', '午', 'liuren.term.t025', 'liuren.section.month-general-culture-v1.25', '32ff999bb14abcaa576ea3d8074c37f42e752cd80c9d10ab4218f3db86b37086', 'ece55045db0f2cc62ad12a02e85acabe715a60e53f524689f2872f824bd88d85', 'PDF 12；书内卷一二；正文c4'),
    ('太乙', '巳', 'liuren.term.t026', 'liuren.section.month-general-culture-v1.26', '911d8f5a18f34c42b45ef2849c6fc76f8b56e10427b55567838a1a7ab6559f9b', '45a62a4461de6e39c63ddd6e848a0082749cf283b3618efae81a89d72dfce31a', 'PDF 12；书内卷一二；正文c4–c5'),
    ('天罡', '辰', 'liuren.term.t027', 'liuren.section.month-general-culture-v1.27', 'eed7326c7cb62d75659d3ed89d3090751a9aac8d52baba806a8895249dbb9876', 'ec18fe95207390c80001988c2196175c29c5be2fbe8aafadb05376f0678e12d0', 'PDF 12；书内卷一二；正文c5'),
    ('太冲', '卯', 'liuren.term.t028', 'liuren.section.month-general-culture-v1.28', 'b42e05f1c04d4daebe01b3ff706d95148d0fbd49471774e935ad74dd260282a2', '371ef3a9b33785c435122e617236365045028ef6b875e04bddd032a4c5b0293b', 'PDF 12；书内卷一二；正文c6'),
    ('功曹', '寅', 'liuren.term.t029', 'liuren.section.month-general-culture-v1.29', 'b039ee52c4bb25b626807a6c996e74962a49f70d14fa7512166e803eebc66545', 'd6b5d2d5dcb6d22dc8a1698bd1d667362a745515250e32f1cfcb638ac55e6693', 'PDF 12；书内卷一二；正文c6–c7'),
    ('大吉', '丑', 'liuren.term.t030', 'liuren.section.month-general-culture-v1.30', '5170933127c9c74bba5fab4ed329e27ef20ab40c911e90981347d2c21ba69fd3', '36af3faf64a11ba1662015988bb685d4a27b798a2e61c27cbe8b7bab4f3c06a2', 'PDF 12；书内卷一二；正文c7'),
    ('神后', '子', 'liuren.term.t031', 'liuren.section.month-general-culture-v1.31', '7bdcfb2ae715ad351e24de735f8e7a351a0961e1119940389d2a8d9dcc1fb563', '03a3e49b2ac801e486b524e1a308ef45e6dde8a91d7822da1404055331de4d89', 'PDF 12；书内卷一二；正文c7–c8'),
)
PAIRS = {(row[0], row[1]): row for row in PINS}

def is_valid_pair(kind, name, branch):
    return kind == KIND and isinstance(name, str) and isinstance(branch, str) and (name, branch) in PAIRS

def _require(ok):
    if not ok:
        raise RuntimeUnavailable("月将古籍查阅来源尚未完成审定")

def _entity(model, identity, collection):
    value = model["entities"].get(identity)
    _require(isinstance(value, (list, tuple)) and len(value) == 2 and
             value[0] == collection and isinstance(value[1], dict))
    return value[1]

def lookup(kind, name, branch, model):
    if not is_valid_pair(kind, name, branch):
        raise ValueError("请选择名称和地支均严格匹配的月将文化名目")
    try:
        _, _, tid, eid, digest, title_digest, locator = PAIRS[(name, branch)]
        source = model["sources"].get(SOURCE, {})
        _require(source.get("source_id") == SOURCE and source.get("pdf_sha256") == SOURCE_PDF and
                 source.get("sha256") == SOURCE_HASH and source.get("repository") == "National Library of China" and
                 source.get("catalog_id") == "NLC416-12jh005348-45347" and source.get("kind") == "classical" and
                 source.get("public_domain") is True and source.get("evidence_level") == "C" and
                 source.get("provenance_kind") == "library_scan" and source.get("commit") is None and
                 source.get("blob_sha") is None and source.get("title") == "六壬指南（国图1925校勘本）")
        t = _entity(model, tid, "terms")
        _require(t.get("domain") == "liuren" and t.get("name") == name and
                 t.get("attributes", {}).get("category") == "月将")
        c = _entity(model, CLASSIC, "classics")
        h = _entity(model, CHAPTER, "chapters")
        s = _entity(model, eid, "sections")
        _require(c.get("source_id") == SOURCE and c.get("domain") == h.get("domain") == s.get("domain") == "liuren" and
                 h.get("classic_id") == CLASSIC and s.get("classic_id") == CLASSIC and s.get("chapter_id") == CHAPTER and
                 s.get("source_id") == SOURCE and s.get("locator") == locator and
                 s.get("review", {}).get("scope") == MARK and s.get("review", {}).get("status") == "approved" and
                 isinstance(s.get("text"), str) and sha256(s["text"].encode()).hexdigest() == digest and
                 isinstance(s.get("name"), str) and sha256(s["name"].encode()).hexdigest() == title_digest)
        tag, found_name, found_branch, historical_term, historical_star = s["name"].split("|")
        _require(tag == "月将原版名目" and (found_name, found_branch) == (name, branch))
        fragments = s["text"].split("\n")
        _require(all(fragments) and len(fragments) in (1, 2))
        return {"status": "reviewed_culture_lookup", "kind": KIND, "name": name, "branch": branch,
                "historical_term": historical_term, "historical_star_segment": historical_star,
                "edition": source["title"], "locator": locator, "grade": "C", "evidence_fragments": fragments,
                "fragments_contiguous": len(fragments) == 1, "scope": SCOPE,
                "ai_enabled": False, "personal_prediction": False}
    except RuntimeUnavailable:
        raise
    except (KeyError, TypeError, ValueError, AttributeError) as exc:
        raise RuntimeUnavailable("月将古籍查阅来源尚未完成审定") from exc
