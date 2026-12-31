"""Formal registry gate. Run only after exact source metadata admission stage."""
import collections
import copy
import hashlib
import json
import unittest
from pathlib import Path
from jsonschema import Draft202012Validator
ROOT=Path(__file__).resolve().parents[1]
OLD_SOURCE="67bf9cfe4d8809b19a49540c7d163307c56567b0b849ba656cc39ae66455452c"
OLD_AUDIT="44b0c00fbcbfae4269b6c6f517a37435878cd39b6e9773079aa6c238034b9fcc"
DREAM_IDS={"dream.source.menglin-harvard-v2","dream.source.menglin-harvard-v6","dream.source.menglin-harvard-v4"}
# Sixth batch: same v6 source; reviewed scope appended and excerpt pin updated only.
DREAM_SOURCE="6f42a64354bd07973878719a13d78b154a980d301642e7b9598827595749d024"
# Sixth batch: same v6 source; reviewed scope appended and excerpt pin updated only.
DREAM_AUDIT="82e8178af6828cc9fb02e9ce0030454086cc1c463002681a6828b90111a237ef"
DREAM_THIRD_IDS={"dream.source.menglin-harvard-"+v for v in ("v9","v10","v7","v8")}
DREAM_THIRD_SOURCE="122ae1de7bcf792e58c7b2aee081e972202f6fb5a3809be23cddb224cafa7ca1"
DREAM_THIRD_AUDIT="280716f5daf9602f6a61c7c6cca729e99f5f850edd63bbe3862f6f9b311212a1"
# Seventh batch (B153): same previously reviewed v7 source, no source-count or
# authority upgrade. Pin the exact authorized current rows before normalizing
# ONLY the appended review note and excerpt SHA for the previous registry gate.
DREAM_SEVENTH_ID="dream.source.menglin-harvard-v7"
DREAM_SEVENTH_OLD_EXCERPT="b851915c35ac3897b612f03bf55fedaec885c6b7895a948336c2ee46164c2add"
DREAM_SEVENTH_NEW_EXCERPT="48f193fa21d8dd2b70cfa6e73fd290b9fad36b35a46dd94bf0573b8af5c0cad0"
DREAM_SEVENTH_OLD_SCOPE="用户授权逐条审定；完整固定PDF重新下载哈希匹配，两馆同刻书影逐字核验，PDF页码 [4, 10]；仅极短窄场景题名及必要条件，不录断语。C级不投独立刊刻票。"
DREAM_SEVENTH_OLD_BASIS="同一明崇祯刻本同版两馆书影复核，固定窄场景及原文限定，仅C级文化查阅，不投独立刊刻票。"
DREAM_SEVENTH_APPEND=" 第七批固定Harvard v7 PDF p6左、p7左、p11左、p18飲部标题、p19右（PDF SHA256 1894b6747f7018112454d14515d5e81e42be6d43a41a0176bb99acbb8eaf55fe）；日本国立公文书馆306-0010 原集卷12–14 p37左、p38左、p42左、p49飲部标题、p50右（PDF SHA256 b94e4762df77b6d6b38ce0f804c3b7f7e7dce6278f3d912f50b04c80810776f7）；五条窄场景由同刊刻系双馆原页逐字复核，C级，不投独立刊刻票；原审核字节前缀及来源数量不变，只录传统文化场景名称，不录断语。"
DREAM_SEVENTH_OLD_SOURCE_ROW="a8ec405e8f99e6091d903f0a5347f94c690979996edbd61fb60aee30de0a4efe"
DREAM_SEVENTH_NEW_SOURCE_ROW="fe8e2ba8b61efd7262b7eb841e1c19001fa3fca884fecebb53f6021e31b6aa0f"
DREAM_SEVENTH_OLD_AUDIT_ROW="fbbd2258695940c1d633b12fe057505b0546e1e7d4ced06e237f1dd9d96fcd30"
DREAM_SEVENTH_NEW_AUDIT_ROW="3aec2219aebf36eba114ad796686007844fdc4eafd7579bedaca79b9c25c7d2f"
DREAM_SEVENTH_SOURCE_GROUP="c55e32356296a658ad44cd8fb0bfb89c16ee192dab2e043c590d8c1ea9463f05"
DREAM_SEVENTH_AUDIT_GROUP="9d912a83fc5f6092d240871f4f0a519a4c346d5003dee7bd36de537cee255d78"
GANZHI_IDS={"bazi.source.sanming-ganzhi-gloss-nlc-v1","bazi.source.sanming-ganzhi-gloss-harvard-v1"}
GANZHI_SOURCE="73c414e37c9db0da1833a92655a080885923ca2a4d7c16be4e7ed3504acd9765"
GANZHI_AUDIT="9383674ce6e1393460ecefdc10450cfbc7a611ebf2be14ad5a113dad1b383f60"
FOUR_NAME_IDS={"bazi.source.sanming-four-name-nlc-v1","bazi.source.sanming-four-name-harvard-v1"}
FOUR_NAME_SOURCE="775e4dbd75b643fab67e1ac5f9319073189c5061bb484c3040d69ccf6be65af1"
FOUR_NAME_AUDIT="298718f5338e1748f2fe2db83e2f2e1b8bef52c4239a5170e62dd3e518f2bd02"
ADMITTED_OTHER_IDS=['fengshui.source.bazhai-saoye-v1', 'fengshui.source.yangzhai-tianyige-wanli-v1', 'liuren.source.mengxi-nlc-ming-heavenly-generals-v1', 'liuren.source.zhinan-nlc-1925-heavenly-generals-v1']
ADMITTED_OTHER_SOURCE='89dc7c60aafa67f5741d2f1f7f9a341d3ca0e3d725adb1f4242490935fd07046'
ADMITTED_OTHER_AUDIT='de9fb1591a36af90147026ade362afbca4746a6e3901290afe8a12b5327c0ca2'
MONTH_ID="liuren.source.zhinan-nlc-1925-month-general-culture-v1"
MONTH_IDS={MONTH_ID}
MONTH_SOURCE="589f6840858f5e3424546029a4ee04429dff1c0d46a1854156ed31bc6d28f97c"
MONTH_AUDIT="87993483ebb468df134acf7202f65a5cd93c8ecfb2331cbdfee38fb421493aba"
PINS={
"bazi.source.sanming-nlc-wanli-v1":("NLC892-411999029701-67139","c86de59f4225cba980d2b28b401b93ab7082195e7a56487ae32b6ea2a25ef6ae","2f85ae87aaf72114d4e08581fc15f2d7be7e2abb208089b44b1d4a6ba67cf458"),
"bazi.source.sanming-harvard-yongzheng-v1":("DRS 53262215 v.1","af48a02807222915574a7b03f2bcda1dea2810f69fe7112ee8c40967bc8de2d5","346f1b3bc1f81e392f29c97198abc0108240392fb4a2ecbe1bbb87afb9534043"),
"bazi.source.sanming-nlc-wanli-v3":("NLC892-411999029701-67184","603200e676eb05e29872696888a5c17a23e1bd600729cb7378db5b6f0afc3e1a","76afcd1684d377cf39acdca3bd849432d88ee91c58bd56d8d158d199b8f67fed"),
"bazi.source.sanming-harvard-yongzheng-v3":("DRS 53262215 v.3","aa05b09b345ce6c5a821a87346d0e97a3198082554d26aa527183687b4c8cbf9","328adefc22cd7a7b337857f4ff5305d304a62df323c0c6d91efa0e47727e5930"),
}
def read(path):return json.loads((ROOT/path).read_text())
def digest(rows):return hashlib.sha256(json.dumps(sorted(rows,key=lambda x:x["source_id"]),sort_keys=True,ensure_ascii=False,separators=(",",":")).encode()).hexdigest()

def _normalize_seventh_dream_admission(src,audit):
    # Keep the historical group digest and complete old registry chain intact.
    # Normalization is on a copy; only one exact source and audit row can pass.
    src=copy.deepcopy(src); audit=copy.deepcopy(audit)
    sr=[r for r in src["sources"] if r["source_id"]==DREAM_SEVENTH_ID]
    ar=[r for r in audit["lineages"] if r["source_id"]==DREAM_SEVENTH_ID]
    assert len(sr)==len(ar)==1
    row=sr[0]; line=ar[0]
    assert digest(sr)==DREAM_SEVENTH_NEW_SOURCE_ROW
    assert digest(ar)==DREAM_SEVENTH_NEW_AUDIT_ROW
    assert digest([r for r in src["sources"] if r["source_id"] in DREAM_THIRD_IDS])==DREAM_SEVENTH_SOURCE_GROUP
    assert digest([r for r in audit["lineages"] if r["source_id"] in DREAM_THIRD_IDS])==DREAM_SEVENTH_AUDIT_GROUP
    assert row["sha256"]==DREAM_SEVENTH_NEW_EXCERPT
    assert row["review_scope"]==DREAM_SEVENTH_OLD_SCOPE+DREAM_SEVENTH_APPEND
    assert line["review_basis"]==DREAM_SEVENTH_OLD_BASIS+DREAM_SEVENTH_APPEND
    row["sha256"]=DREAM_SEVENTH_OLD_EXCERPT
    row["review_scope"]=DREAM_SEVENTH_OLD_SCOPE
    line["review_basis"]=DREAM_SEVENTH_OLD_BASIS
    assert digest(sr)==DREAM_SEVENTH_OLD_SOURCE_ROW
    assert digest(ar)==DREAM_SEVENTH_OLD_AUDIT_ROW
    return src,audit

def _verify_registry_before_officer_wealth(src,audit):
    for obj,key,h1,h2,h3,h4,h5,h6,h7 in [(src,"sources",OLD_SOURCE,DREAM_SOURCE,ADMITTED_OTHER_SOURCE,DREAM_THIRD_SOURCE,GANZHI_SOURCE,FOUR_NAME_SOURCE,MONTH_SOURCE),(audit,"lineages",OLD_AUDIT,DREAM_AUDIT,ADMITTED_OTHER_AUDIT,DREAM_THIRD_AUDIT,GANZHI_AUDIT,FOUR_NAME_AUDIT,MONTH_AUDIT)]:
        rows=obj[key];by_id={r["source_id"]:r for r in rows}
        assert len(rows)==len(by_id)==123
        assert all(s in by_id for s in DREAM_IDS|set(PINS)|set(ADMITTED_OTHER_IDS)|DREAM_THIRD_IDS|GANZHI_IDS|FOUR_NAME_IDS|MONTH_IDS)
        assert digest([r for sid,r in by_id.items() if sid not in DREAM_IDS|set(PINS)|set(ADMITTED_OTHER_IDS)|DREAM_THIRD_IDS|GANZHI_IDS|FOUR_NAME_IDS|MONTH_IDS])==h1
        assert digest([by_id[s] for s in DREAM_IDS])==h2
        assert digest([by_id[s] for s in ADMITTED_OTHER_IDS])==h3
        assert digest([by_id[s] for s in DREAM_THIRD_IDS])==h4
        assert digest([by_id[s] for s in GANZHI_IDS])==h5
        assert digest([by_id[s] for s in FOUR_NAME_IDS])==h6
        assert digest([by_id[s] for s in MONTH_IDS])==h7
    by_id={r["source_id"]:r for r in src["sources"]}
    audit_by={r["source_id"]:r for r in audit["lineages"]}
    assert set(by_id)==set(audit_by)
    assert collections.Counter(r["evidence_level"] for r in by_id.values())=={"C":117,"D":6}
    month=by_id[MONTH_ID]; old=by_id["liuren.source.zhinan-nlc-1925-heavenly-generals-v1"]
    assert audit_by[MONTH_ID]["lineage_group"]==audit_by[old["source_id"]]["lineage_group"]
    assert audit_by[MONTH_ID]["grade_ceiling"]=="C" and audit_by[MONTH_ID]["edition_status"]==audit_by[MONTH_ID]["authority_status"]=="unverified"
    assert all(month[k]==old[k] for k in ("catalog_id","pdf_sha256","public_domain","provenance_kind","evidence_level","kind"))
    assert all(month[k]!=old[k] for k in ("sha256","content_path"))
    assert month["commit"] is None and month["blob_sha"] is None
    for sid,pin in PINS.items():
        s=by_id[sid];a=audit_by[sid]
        assert (s["catalog_id"],s["pdf_sha256"],s["sha256"])==pin
        assert s["provenance_kind"]=="library_scan" and s["kind"]=="classical" and s["evidence_level"]=="C" and s["public_domain"] is True
        assert s["commit"] is None and s["blob_sha"] is None and s["content_format"]=="json"
        assert a["grade_ceiling"]=="C" and a["edition_status"]==a["authority_status"]=="unverified"
    assert audit_by["bazi.source.sanming-nlc-wanli-v1"]["lineage_group"]==audit_by["bazi.source.sanming-nlc-wanli-v3"]["lineage_group"]
    assert audit_by["bazi.source.sanming-harvard-yongzheng-v1"]["lineage_group"]==audit_by["bazi.source.sanming-harvard-yongzheng-v3"]["lineage_group"]
    assert len({audit_by[s]["lineage_group"] for s in PINS})==2
    for sid,old in (("bazi.source.sanming-ganzhi-gloss-nlc-v1","bazi.source.sanming-nlc-wanli-v1"),("bazi.source.sanming-ganzhi-gloss-harvard-v1","bazi.source.sanming-harvard-yongzheng-v1")):
        assert audit_by[sid]["lineage_group"]==audit_by[old]["lineage_group"] and audit_by[sid]["grade_ceiling"]=="C"
        assert all(by_id[sid][k]==by_id[old][k] for k in ("catalog_id","pdf_sha256","public_domain","provenance_kind","evidence_level","kind"))
        assert by_id[sid]["sha256"]!=by_id[old]["sha256"] and by_id[sid]["content_path"]!=by_id[old]["content_path"]
    for sid,old in (("bazi.source.sanming-four-name-nlc-v1","bazi.source.sanming-ganzhi-gloss-nlc-v1"),("bazi.source.sanming-four-name-harvard-v1","bazi.source.sanming-ganzhi-gloss-harvard-v1")):
        assert audit_by[sid]["lineage_group"]==audit_by[old]["lineage_group"]
        assert audit_by[sid]["grade_ceiling"]=="C"
        assert audit_by[sid]["edition_status"]==audit_by[sid]["authority_status"]=="unverified"
        assert all(by_id[sid][k]==by_id[old][k] for k in ("public_domain","provenance_kind","evidence_level","kind"))
        assert all(by_id[sid][k]!=by_id[old][k] for k in ("catalog_id","pdf_sha256","sha256","content_path"))
        assert by_id[sid]["commit"] is None and by_id[sid]["blob_sha"] is None
OFFICER_WEALTH_IDS={"bazi.source.sanming-officer-wealth-nlc-v1","bazi.source.sanming-officer-wealth-harvard-v1"}
OFFICER_WEALTH_SOURCE="10807ae84915cecbb32f4b055d0ee3849430f4f1a56ed78f6a6364fbfa4ffe16"
OFFICER_WEALTH_AUDIT="c8228db58319dce9243e859da2bcfc6f2f63c17942d94560a4a5391360039bde"

def _verify_registry_before_shishang(src,audit):
    # Never weaken the complete previous 123-row gate. The two new entries
    # are separate excerpt scopes using the exact previously reviewed scans.
    source_rows=src["sources"]; audit_rows=audit["lineages"]
    by_id={row["source_id"]:row for row in source_rows}
    audit_by={row["source_id"]:row for row in audit_rows}
    assert len(source_rows)==len(by_id)==len(audit_rows)==len(audit_by)==125
    assert set(by_id)==set(audit_by) and OFFICER_WEALTH_IDS<=set(by_id)
    assert collections.Counter(r["evidence_level"] for r in source_rows)=={"C":119,"D":6}
    assert digest([by_id[sid] for sid in OFFICER_WEALTH_IDS])==OFFICER_WEALTH_SOURCE
    assert digest([audit_by[sid] for sid in OFFICER_WEALTH_IDS])==OFFICER_WEALTH_AUDIT
    old_src=dict(src,sources=[r for r in source_rows if r["source_id"] not in OFFICER_WEALTH_IDS])
    old_audit=dict(audit,lineages=[r for r in audit_rows if r["source_id"] not in OFFICER_WEALTH_IDS])
    _verify_registry_before_officer_wealth(old_src,old_audit)
    for sid in OFFICER_WEALTH_IDS:
        old_sid=sid.replace("sanming-officer-wealth","sanming-four-name")
        row=by_id[sid]; previous=by_id[old_sid]
        assert all(row[k]==previous[k] for k in ("repository","path","url","catalog_id","pdf_sha256","public_domain","provenance_kind","evidence_level","kind"))
        assert row["sha256"]!=previous["sha256"] and row["content_path"]!=previous["content_path"]
        assert row["commit"] is None and row["blob_sha"] is None
        a=audit_by[sid]; old_a=audit_by[old_sid]
        assert a["lineage_group"]==old_a["lineage_group"]
        assert a["grade_ceiling"]=="C" and a["edition_status"]==a["authority_status"]=="unverified"

SHISHANG_IDS={'bazi.source.sanming-shishang-nlc-v1', 'bazi.source.sanming-shishang-harvard-v1'}
SHISHANG_SOURCE='74eb57492734e589908a459eb50346d5a89a5cb2903353d75d5c1ceca50e67b5'
SHISHANG_AUDIT='5c0b5a1b97a8393662b4162350dcc964d63776285550ae318c108778ce58b579'

def _verify_registry_before_yin_daoshi(src,audit):
    rows=src["sources"]; lineages=audit["lineages"]
    by_id={r["source_id"]:r for r in rows}; derived={r["source_id"]:r for r in lineages}
    assert len(rows)==len(by_id)==len(lineages)==len(derived)==127
    assert set(by_id)==set(derived) and SHISHANG_IDS<=set(by_id)
    assert collections.Counter(r["evidence_level"] for r in rows)=={"C":121,"D":6}
    assert digest([by_id[sid] for sid in SHISHANG_IDS])==SHISHANG_SOURCE
    assert digest([derived[sid] for sid in SHISHANG_IDS])==SHISHANG_AUDIT
    _verify_registry_before_shishang(dict(src,sources=[r for r in rows if r["source_id"] not in SHISHANG_IDS]),dict(audit,lineages=[r for r in lineages if r["source_id"] not in SHISHANG_IDS]))
    for sid in SHISHANG_IDS:
        prev=sid.replace("sanming-shishang","sanming-officer-wealth")
        row=by_id[sid]; prior=by_id[prev]; line=derived[sid]
        assert all(row[k]==prior[k] for k in ("repository","public_domain","provenance_kind","evidence_level","kind"))
        assert all(row[k]!=prior[k] for k in ("sha256","content_path","review_scope"))
        if sid.endswith("harvard-v1"):
            assert all(row[k]==prior[k] for k in ("catalog_id","path","pdf_sha256","url"))
        else:
            assert row["catalog_id"]=="NLC892-411999029701-67241"
            assert all(row[k]!=prior[k] for k in ("catalog_id","path","pdf_sha256","url"))
        assert row["commit"] is None and row["blob_sha"] is None
        assert line["lineage_group"]==derived[prev]["lineage_group"] and line["grade_ceiling"]=="C"
        assert line["edition_status"]==line["authority_status"]=="unverified"

YIN_DAOSHI_IDS={'bazi.source.sanming-yin-daoshi-nlc-v1', 'bazi.source.sanming-yin-daoshi-harvard-v1'}
YIN_DAOSHI_SOURCE='a1b7d8fc4eb21877fed43667d294304e31042fb1d8f3ed3c12576ec484061770'
YIN_DAOSHI_AUDIT='b1977078113e992baea25cdfc7a88017bbc5a036ac1758b5df704f0e7f48c172'

def verify_registry(src,audit):
    src,audit=_normalize_seventh_dream_admission(src,audit)
    rows=src["sources"]; lineages=audit["lineages"]
    by_id={r["source_id"]:r for r in rows}; derived={r["source_id"]:r for r in lineages}
    assert len(rows)==len(by_id)==len(lineages)==len(derived)==129
    assert set(by_id)==set(derived) and YIN_DAOSHI_IDS<=set(by_id)
    assert collections.Counter(r["evidence_level"] for r in rows)=={"C":123,"D":6}
    assert digest([by_id[sid] for sid in YIN_DAOSHI_IDS])==YIN_DAOSHI_SOURCE
    assert digest([derived[sid] for sid in YIN_DAOSHI_IDS])==YIN_DAOSHI_AUDIT
    _verify_registry_before_yin_daoshi(dict(src,sources=[r for r in rows if r["source_id"] not in YIN_DAOSHI_IDS]),dict(audit,lineages=[r for r in lineages if r["source_id"] not in YIN_DAOSHI_IDS]))
    for sid in YIN_DAOSHI_IDS:
        prev=sid.replace("sanming-yin-daoshi","sanming-shishang")
        row=by_id[sid]; prior=by_id[prev]; line=derived[sid]
        assert all(row[k]==prior[k] for k in ("repository","public_domain","provenance_kind","evidence_level","kind","catalog_id","path","pdf_sha256","url"))
        assert all(row[k]!=prior[k] for k in ("sha256","content_path","review_scope"))
        assert row["commit"] is None and row["blob_sha"] is None
        assert line["lineage_group"]==derived[prev]["lineage_group"] and line["grade_ceiling"]=="C"
        assert line["edition_status"]==line["authority_status"]=="unverified"

class FormalSourceTest(unittest.TestCase):
    def setUp(self):
        self.src=read(Path("config/knowledge_sources.json"));self.audit=read(Path("config/phase2_source_audit.json"))
    def test_exact_103_3_4_4_4_2(self):
        Draft202012Validator(read(Path("schemas/knowledge/sources.schema.json"))).validate(self.src)
        verify_registry(self.src,self.audit)
    def test_no_old_or_dream_mutation(self):
        for sid in ("bazi.source.sanmingtonghui","dream.source.menglin-harvard-v2","dream.source.menglin-harvard-v4","dream.source.menglin-harvard-v6","fengshui.source.bazhai-saoye-v1","liuren.source.mengxi-nlc-ming-heavenly-generals-v1",*sorted(DREAM_THIRD_IDS),*sorted(GANZHI_IDS),MONTH_ID):
            src=copy.deepcopy(self.src)
            next(x for x in src["sources"] if x["source_id"]==sid)["title"]="unexpected mutation"
            with self.assertRaises(AssertionError):verify_registry(src,self.audit)
        for key in ("sha256","review_scope"):
            src=copy.deepcopy(self.src)
            next(x for x in src["sources"] if x["source_id"]=="dream.source.menglin-harvard-v6")[key]="unexpected mutation"
            with self.assertRaises(AssertionError):verify_registry(src,self.audit)
        aud=copy.deepcopy(self.audit)
        next(x for x in aud["lineages"] if x["source_id"]=="dream.source.menglin-harvard-v6")["review_basis"]="unexpected mutation"
        with self.assertRaises(AssertionError):verify_registry(self.src,aud)
        # The new v7 admission is exact and cannot silently roll back to
        # the old digest, mutate other metadata, or grow the scope again.
        for key,value in (("sha256",DREAM_SEVENTH_OLD_EXCERPT),("review_scope",DREAM_SEVENTH_OLD_SCOPE),
                          ("sha256","0"*64),("review_scope",DREAM_SEVENTH_OLD_SCOPE+DREAM_SEVENTH_APPEND+" extra"),
                          ("pdf_sha256","0"*64),("content_path","unexpected mutation"),("evidence_level","B")):
            src=copy.deepcopy(self.src)
            next(x for x in src["sources"] if x["source_id"]==DREAM_SEVENTH_ID)[key]=value
            with self.assertRaises(AssertionError):verify_registry(src,self.audit)
        for key,value in (("review_basis",DREAM_SEVENTH_OLD_BASIS),
                          ("review_basis",DREAM_SEVENTH_OLD_BASIS+DREAM_SEVENTH_APPEND+" extra"),
                          ("grade_ceiling","B"),("lineage_group","unexpected mutation")):
            aud=copy.deepcopy(self.audit)
            next(x for x in aud["lineages"] if x["source_id"]==DREAM_SEVENTH_ID)[key]=value
            with self.assertRaises(AssertionError):verify_registry(self.src,aud)
        # Check the combined old replay is invalid too: a stale snapshot
        # cannot pass by matching both historical full-group hashes.
        old_src,old_aud=_normalize_seventh_dream_admission(self.src,self.audit)
        with self.assertRaises(AssertionError):verify_registry(old_src,old_aud)
    def test_new_pdf_and_source_body_pin_tamper(self):
        for key in ("pdf_sha256","sha256"):
            src=copy.deepcopy(self.src)
            next(x for x in src["sources"] if x["source_id"] in PINS)[key]="0"*64
            with self.assertRaises(AssertionError):verify_registry(src,self.audit)
    def test_no_silent_scan_exemption_or_promotion(self):
        aud=copy.deepcopy(self.audit)
        next(x for x in aud["lineages"] if x["source_id"] in PINS)["grade_ceiling"]="B"
        with self.assertRaises(AssertionError):verify_registry(self.src,aud)
        src=copy.deepcopy(self.src)
        next(x for x in src["sources"] if x["source_id"] in PINS)["commit"]="0"*40
        with self.assertRaises(AssertionError):verify_registry(src,self.audit)
    def test_officer_wealth_new_scope_and_tamper(self):
        for sid in OFFICER_WEALTH_IDS:
            for field in ("sha256","pdf_sha256","review_scope","content_path","evidence_level"):
                src=copy.deepcopy(self.src)
                next(x for x in src["sources"] if x["source_id"]==sid)[field]="unexpected mutation"
                with self.assertRaises(AssertionError): verify_registry(src,self.audit)
            for field in ("lineage_group","grade_ceiling","review_basis"):
                aud=copy.deepcopy(self.audit)
                next(x for x in aud["lineages"] if x["source_id"]==sid)[field]="unexpected mutation"
                with self.assertRaises(AssertionError): verify_registry(self.src,aud)
        src=copy.deepcopy(self.src)
        src["sources"].append(copy.deepcopy(src["sources"][-1]))
        with self.assertRaises(AssertionError): verify_registry(src,self.audit)

    def test_shishang_source_scope_tamper(self):
        for sid in SHISHANG_IDS:
            for field in ("sha256","pdf_sha256","content_path","review_scope"):
                src=copy.deepcopy(self.src)
                next(x for x in src["sources"] if x["source_id"]==sid)[field]="tampered"
                with self.assertRaises(AssertionError):verify_registry(src,self.audit)
            aud=copy.deepcopy(self.audit)
            next(x for x in aud["lineages"] if x["source_id"]==sid)["lineage_group"]="tampered"
            with self.assertRaises(AssertionError):verify_registry(self.src,aud)

    def test_yin_daoshi_exact_new_scope_tamper(self):
        for sid in YIN_DAOSHI_IDS:
            for field in ("sha256","pdf_sha256","content_path","review_scope"):
                src=copy.deepcopy(self.src)
                next(x for x in src["sources"] if x["source_id"]==sid)[field]="tampered"
                with self.assertRaises(AssertionError):verify_registry(src,self.audit)
            aud=copy.deepcopy(self.audit)
            next(x for x in aud["lineages"] if x["source_id"]==sid)["lineage_group"]="tampered"
            with self.assertRaises(AssertionError):verify_registry(self.src,aud)

if __name__=="__main__":unittest.main()
