"""Public synthetic fixture only; private original texts stay out of Git."""
import copy
import unittest
from unittest.mock import patch
from fastapi.testclient import TestClient
from tianji_kb.api import create_app
from tianji_kb.bazi_cultural_lookup import (
    SOURCE_IDS, PDFS, PREFIX, SCOPE_MARK, lookup,
)
from tianji_kb.foundations import CYCLE, BRANCHES, STEMS
from tianji_kb.runtime_catalog import RuntimeUnavailable


def synthetic_model():
    m={"sources":{},"entities":{}}
    e=m["entities"]
    for j,sid in enumerate(SOURCE_IDS):
        m["sources"][sid]={"source_id":sid,"pdf_sha256":PDFS[j],"kind":"classical","provenance_kind":"library_scan","public_domain":True,"evidence_level":"C","url":"PRIVATE-MARKER"}
        cid=f"bazi.classic.synthetic.{j}"; chid=f"bazi.chapter.synthetic.{j}"
        e[cid]=("classics",{"id":cid,"domain":"bazi","source_id":sid})
        e[chid]=("chapters",{"id":chid,"classic_id":cid,"domain":"bazi","name":"卷一·論納音取象" if j<2 else "卷三·論空亡"})
        def section(key,name,text):
            eid=f"bazi.section.synthetic.{j}.{key}"
            e[eid]=("sections",{"id":eid,"name":name,"domain":"bazi","chapter_id":chid,"classic_id":cid,
                "source_id":sid,"text":text,"locator":"PDF 1R","review":{"status":"approved","scope":SCOPE_MARK}})
            return {"source_id":sid,"section_id":eid,"original_text":text,"role":"classical"}
        if j<2:
            for k in range(30):
                pair=list(CYCLE[k*2:k*2+2]);element="金木水火土"[k%5]
                key=PREFIX+f"nayin-{k:02d}"
                if not j:
                    e[key]=("terms",{"domain":"bazi","source_refs":[],"attributes":{"scope":SCOPE_MARK,"pair":pair,"element":element,"n_reading_uncertain":k==0}})
                refs=e[key][1]["source_refs"]
                # Made-up markers, never treat as witnessed inscriptions.
                refs.append(section(k,"".join(pair),["甲樣","乙樣"][j]+element))
                if j==1 and k==1:
                    n="bazi.section.synthetic.0.alt"
                    sec=copy.deepcopy(e[refs[0]["section_id"]][1]);sec.update({"id":n,"text":"丙樣"+element,"name":"".join(pair)+"·異文","locator":"PDF 2R"});e[n]=("sections",sec)
                    refs.append({"source_id":SOURCE_IDS[0],"section_id":n,"original_text":sec["text"],"role":"classical"})
        else:
            key=PREFIX+"xunkong"
            if j==2:e[key]=("terms",{"domain":"bazi","attributes":{"scope":SCOPE_MARK},"source_refs":[]})
            e[key][1]["source_refs"].append(section("xun","甲子旬例","甲乙丙丁戊己庚辛壬癸"))
    return m

class CultureTest(unittest.TestCase):
    def test_all_sixty(self):
        model=synthetic_model()
        for i,g in enumerate(CYCLE):
            with self.subTest(g=g):
                r=lookup(g,model);n=r["nayin"];x=r["xunkong"]
                self.assertEqual(n["pair"],list(CYCLE[2*(i//2):2*(i//2)+2]))
                self.assertEqual(n["editions"][0]["text"],"甲樣"+n["element"])
                self.assertEqual(n["editions"][1]["text"],"乙樣"+n["element"])
                self.assertEqual(x["xun_start"],CYCLE[i//10*10])
                hi=(BRANCHES.index(g[1])-STEMS.index(g[0]))%12
                self.assertEqual(x["unlisted_branches"],[BRANCHES[(hi+10)%12],BRANCHES[(hi+11)%12]])
                self.assertIn(g,x["members"]);self.assertEqual(len(x["members"]),10)
                self.assertFalse(r["ai_enabled"]);self.assertNotIn("PRIVATE-MARKER",str(r))
                self.assertNotIn("source_id",str(r));self.assertNotIn("sha256",str(r))
        a=lookup(CYCLE[0],model)["nayin"]["editions"][0];self.assertTrue(a["reading_uncertain"])
        a=lookup(CYCLE[2],model)["nayin"]["editions"][0];self.assertEqual(a["alternate_readings"][0]["text"],"丙樣木")
    def test_missing_or_tampered_model_rejected(self):
        model=synthetic_model()
        variants=[]
        for fn in (lambda m:m["sources"].pop(SOURCE_IDS[0]),
                   lambda m:m["sources"][SOURCE_IDS[0]].update(pdf_sha256="0"*64),
                   lambda m:m["sources"][SOURCE_IDS[0]].update(evidence_level="D"),
                   lambda m:m["entities"].pop(PREFIX+"nayin-29"),
                   lambda m:m["entities"][PREFIX+"nayin-00"][1]["attributes"].update(pair=["甲子","甲戌"]),
                   lambda m:m["entities"][PREFIX+"nayin-00"][1]["source_refs"][0].update(original_text="假樣金"),
                   lambda m:m["entities"]["bazi.section.synthetic.0.0"][1]["review"].update(scope="unrelated"),
                   lambda m:m["entities"]["bazi.section.synthetic.0.0"][1].update(locator="/private/data"),
                   lambda m:m["entities"][PREFIX+"xunkong"][1]["source_refs"].pop()):
            m=copy.deepcopy(model);fn(m);variants.append(m)
        for m in variants:
            with self.assertRaises(RuntimeUnavailable):lookup("甲子",m)
    def test_http_contract(self):
        c=TestClient(create_app(admin_db_path=":memory:"))
        with patch("tianji_kb.api.load_catalog",return_value={"model":synthetic_model()}) as cat:
            for g in CYCLE:
                r=c.post("/api/v1/bazi/cultural-lookup",json={"ganzhi":g})
                self.assertEqual(r.status_code,200);self.assertEqual(r.json()["ganzhi"],g)
                self.assertEqual(r.headers["cache-control"],"no-store")
            for body in ({},{"ganzhi":"甲丑"},{"ganzhi":"甲戊"},{"ganzhi":"已亥"},{"ganzhi":""},
                         {"ganzhi":"甲子乙丑"},{"ganzhi":"甲子","pillar":"年柱"},{"ganzhi":["甲子"]},{"ganzhi":1}):
                cat.reset_mock();r=c.post("/api/v1/bazi/cultural-lookup",json=body)
                self.assertEqual(r.status_code,422);cat.assert_not_called()
        with patch("tianji_kb.api.load_catalog",return_value={"model":{"sources":{},"entities":{}}}):
            self.assertEqual(c.post("/api/v1/bazi/cultural-lookup",json={"ganzhi":"甲子"}).status_code,503)
        with patch("tianji_kb.api.load_catalog",side_effect=RuntimeUnavailable("unavailable")):
            self.assertEqual(c.post("/api/v1/bazi/cultural-lookup",json={"ganzhi":"甲子"}).status_code,503)
if __name__=="__main__":unittest.main()
