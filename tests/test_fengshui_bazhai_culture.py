"""Public contract tests: synthetic catalog shape only, no sealed data or AI."""
import copy
import json
import unittest
from pathlib import Path
from unittest.mock import patch
from fastapi.testclient import TestClient
from tianji_kb.api import create_app
from tianji_kb.fengshui_bazhai_culture import lookup, SOURCE_IDS, PREFIX, SCOPE_MARK, SCOPE
from tianji_kb.runtime_catalog import RuntimeUnavailable

ROOT=Path(__file__).resolve().parents[1]
EXPECTED={
    "坎":("kan","坎","east"),"离":("li","離","east"),"震":("zhen","震","east"),"巽":("xun","巽","east"),
    "乾":("qian","乾","west"),"坤":("kun","坤","west"),"艮":("gen","艮","west"),"兑":("dui","兌","west"),
}
# These four short inscriptions were approved separately; the fixture wraps them in
# synthetic records, not the actual source release. Constants also test public projection.
SOURCES=[
  ("saoye","八宅明鏡","清上海掃葉山房合刊","NLC892-GBZX0301012368-287543",
   "347281dba5998391b59138cbf45224e0df30f41d9eda2767f9d54f5ccb3f8315",
   "ba2375c69932a0e61eeb84381cf8fa4827e3410568a98f19171555df55bd978c",
   {"east":("東四宅","坎離震巽東四宅","卷上二十一 · PDF 31","卷上·東西四宅名目（选段定位）","group"),
    "west":("西四宅","乾坤艮兌西四宅","卷上二十一 · PDF 31","卷上·東西四宅名目（选段定位）","group")}),
  ("tianyige","新刻東海王先生纂輯陽宅十書","明萬曆刻本","Tianyige-330000-1705-0007405",
   "b6394102a995bb66df173452b37614b29d58e34ff85e08c43077006572ac48a5",
   "936addac25d3fea4af5c3b6070431d7192ab5897edac98d7f0a66e61b5ca9a17",
   {"east":("東四位","震巽坎離宮為東四位","上卷三十六 · PDF 41","東四位宅圖說","east"),
    "west":("西四位","乾坤艮兌宮為西四位","上卷四十四 · PDF 49","西四位宅圖說","west")}),
]

def synthetic_model():
    m={"sources":{},"entities":{}};e=m["entities"];refs={"east":[],"west":[]}
    for sid,(key,work,edition,catalog,pdf,_,groups) in zip(SOURCE_IDS,SOURCES):
        m["sources"][sid]={"source_id":sid,"title":work+"（"+edition+"）","catalog_id":catalog,"pdf_sha256":pdf,
                          "provenance_kind":"library_scan","kind":"classical","public_domain":True,
                          "evidence_level":"C","PRIVATE_FIXTURE":"never release"}
        cid="fengshui.classic.bazhai-culture."+key
        e[cid]=("classics",{"id":cid,"domain":"fengshui","name":work+"（"+edition+"）","source_id":sid,"body_stage":"quarantine"})
        for g,(label,quote,locator,chapter,chkey) in groups.items():
            hid="fengshui.chapter.bazhai-culture."+key+"."+chkey
            eid="fengshui.section.bazhai-culture."+key+"."+g
            e[hid]=("chapters",{"id":hid,"domain":"fengshui","name":chapter,"classic_id":cid,"locator":locator})
            e[eid]=("sections",{"id":eid,"domain":"fengshui","name":label+"历史分组短引","classic_id":cid,"chapter_id":hid,
                "source_id":sid,"text":quote,"locator":locator,"review":{"status":"approved","scope":SCOPE_MARK}})
            refs[g].append({"source_id":sid,"section_id":eid,"original_text":quote,"role":"classical"})
    for symbol,(suffix,glyph,group) in EXPECTED.items():
        eid=PREFIX+suffix;e[eid]=("terms",{"id":eid,"domain":"fengshui","name":"八宅历史分组·"+glyph,
          "source_refs":copy.deepcopy(refs[group]),"attributes":{"scope":SCOPE_MARK,"symbol":symbol,"source_glyph":glyph,"group":group}})
    return m

class BazhaiPublicTests(unittest.TestCase):
    def test_eight_exact_labels_and_two_separate_sources(self):
        m=synthetic_model()
        counts={"east":0,"west":0}
        for symbol,(_,glyph,group) in EXPECTED.items():
            with self.subTest(symbol=symbol):
                r=lookup(symbol,m);counts[group]+=1
                self.assertEqual(set(r),{"status","scope","trigram","citations","ai_enabled"})
                self.assertFalse(r["ai_enabled"]);self.assertEqual(r["scope"],SCOPE)
                self.assertEqual(r["trigram"],symbol)
                self.assertEqual(len(r["citations"]),2)
                for c,(_,work,edition,_,_,_,groups) in zip(r["citations"],SOURCES):
                    label,quote,loc,_,_=groups[group]
                    self.assertEqual(set(c),{"work","edition","locator","label","text","grade","context"})
                    self.assertEqual((c["work"],c["edition"],c["locator"],c["label"],c["text"],c["grade"]),(work,edition,loc,label,quote,"C"))
                    self.assertIn(glyph,quote[:4])
                self.assertNotEqual(r["citations"][0]["label"],r["citations"][1]["label"])
                self.assertNotIn("PRIVATE_FIXTURE",json.dumps(r,ensure_ascii=False))
                for banned in SOURCE_IDS+("source_id","sha256","section_id","catalog_id","data/canonical","raw_text"):
                    self.assertNotIn(banned,str(r))
        self.assertEqual(counts,{"east":4,"west":4})

    def test_wrong_topic_invalid_and_missing_tampered_rejected(self):
        m=synthetic_model()
        for value in [None,["坎"],1,True,"","坎离"," 乾","離","兌","东","東四宅","子","子山","中宫","0","2000-01-07",{"trigram":"坎"}]:
            with self.subTest(value=value),self.assertRaises(ValueError):lookup(value,m)
        sec="fengshui.section.bazhai-culture.saoye.east"
        variants=[
            lambda m:m["sources"].pop(SOURCE_IDS[0]),
            lambda m:m["sources"][SOURCE_IDS[1]].update(pdf_sha256="0"*64),
            lambda m:m["sources"][SOURCE_IDS[0]].update(evidence_level="B"),
            lambda m:m["sources"][SOURCE_IDS[0]].update(public_domain=False),
            lambda m:m["sources"][SOURCE_IDS[0]].update(title="错误来源"),
            lambda m:m["entities"].pop(PREFIX+"dui"),
            lambda m:m["entities"].update({PREFIX+"extra":m["entities"][PREFIX+"kan"]}),
            lambda m:m["entities"][PREFIX+"kan"][1]["attributes"].update(group="west"),
            lambda m:m["entities"][PREFIX+"qian"][1]["attributes"].update(group="east"),
            lambda m:m["entities"][PREFIX+"kan"][1]["attributes"].update(source_glyph="艮"),
            lambda m:m["entities"][PREFIX+"kan"][1]["source_refs"].pop(),
            lambda m:m["entities"][PREFIX+"kan"][1]["source_refs"][1].update(source_id=SOURCE_IDS[0]),
            lambda m:m["entities"][sec][1].update(text="乾坤艮兌東四宅"),
            lambda m:m["entities"][sec][1].update(locator="/private/data"),
            lambda m:m["entities"][sec][1]["review"].update(status="pending"),
            lambda m:m["entities"][sec][1]["review"].update(scope="unrelated"),
            lambda m:m["entities"][sec][1].update(chapter_id="fengshui.chapter.bazhai-culture.tianyige.east"),
            lambda m:m["entities"]["fengshui.classic.bazhai-culture.saoye"][1].update(body_stage="canonical"),
        ]
        for i,mutate in enumerate(variants):
            bad=copy.deepcopy(m);mutate(bad)
            with self.subTest(i=i),self.assertRaises(RuntimeUnavailable):lookup("坎",bad)

    def test_http_strict_schema_and_fail_closed(self):
        c=TestClient(create_app(admin_db_path=":memory:"))
        url="/api/v1/fengshui/bazhai-culture"
        with patch("tianji_kb.api.load_catalog",return_value={"model":synthetic_model()}) as catalog:
            for symbol in EXPECTED:
                r=c.post(url,json={"trigram":symbol});self.assertEqual(r.status_code,200);self.assertEqual(r.json()["trigram"],symbol)
                self.assertEqual(r.headers["cache-control"],"no-store")
            self.assertEqual(catalog.call_count,8)
            invalid=[{},{"trigram":None},{"trigram":True},{"trigram":1},{"trigram":["坎"]},{"trigram":"中"},{"trigram":"子"},
                     {"trigram":"乾坤"},{"trigram":"坎","degrees":0},{"trigram":"坎","birth":"2000-01-01"},
                     {"trigram":"坎","group":"西四位"},{"trigram":"乾","group":"東四宅"},{"trigram":"坎","house":"应拒绝"}]
            for body in invalid:
                catalog.reset_mock();r=c.post(url,json=body);self.assertEqual(r.status_code,422);catalog.assert_not_called()
                self.assertNotIn("2000-01-01",r.text);self.assertNotIn("应拒绝",r.text)
        with patch("tianji_kb.api.load_catalog",return_value={"model":{"entities":{},"sources":{}}}):
            r=c.post(url,json={"trigram":"坎"});self.assertEqual(r.status_code,503);self.assertNotIn("东四",r.text)
        with patch("tianji_kb.api.load_catalog",side_effect=RuntimeUnavailable("unavailable")):
            self.assertEqual(c.post(url,json={"trigram":"坎"}).status_code,503)

    def test_source_registration_pins_only_the_two_reviewed_sources(self):
        sources={s["source_id"]:s for s in json.loads((ROOT/"config/knowledge_sources.json").read_text())["sources"]}
        lineages={s["source_id"]:s for s in json.loads((ROOT/"config/phase2_source_audit.json").read_text())["lineages"]}
        for sid,(_,work,edition,catalog,pdf,sha,_) in zip(SOURCE_IDS,SOURCES):
            s=sources[sid];a=lineages[sid]
            self.assertEqual(s["title"],work+"（"+edition+"）");self.assertEqual(s["catalog_id"],catalog)
            self.assertEqual(s["pdf_sha256"],pdf);self.assertEqual(s["sha256"],sha);self.assertIsNone(s["commit"])
            self.assertEqual(s["kind"],"classical");self.assertEqual(s["evidence_level"],"C");self.assertTrue(s["public_domain"])
            self.assertEqual(a["grade_ceiling"],"C");self.assertEqual(a["edition_status"],"unverified")
            self.assertTrue(s["content_path"].startswith("data/quarantine/public_domain_snapshots/bazhai_culture/"))
        self.assertNotEqual(lineages[SOURCE_IDS[0]]["lineage_group"],lineages[SOURCE_IDS[1]]["lineage_group"])
if __name__=="__main__":unittest.main()
