"""Synthetic contract tests. Real private-source verification is separate."""
import copy
import hashlib
import unittest
from unittest.mock import patch
from fastapi.testclient import TestClient
from tianji_kb.api import create_app
from tianji_kb import liuren_heavenly_generals_culture as lookup_module
from tianji_kb.runtime_catalog import RuntimeUnavailable

def fixture():
    m={"sources":{},"entities":{}}
    pins=[]
    for j,name in enumerate(lookup_module.CONCEPTS,1):
        m["entities"][f"liuren.concept.general{j}"]=("concepts",{"domain":"liuren","kind":"heavenly_general","attributes":{"name":name}})
    for i,key in enumerate(lookup_module.KEYS):
        sid=lookup_module.SOURCES[i]
        m["sources"][sid]={"source_id":sid,"pdf_sha256":lookup_module.PDFS[i],"repository":"National Library of China",
          "kind":"classical","provenance_kind":"library_scan","public_domain":True,"evidence_level":"C","commit":None,"blob_sha":None}
        cid="liuren.classic.heavenly-generals-culture-v1."+key
        chid="liuren.chapter.heavenly-generals-culture-v1."+key
        m["entities"][cid]=("classics",{"source_id":sid,"domain":"liuren"})
        m["entities"][chid]=("chapters",{"classic_id":cid,"domain":"liuren"})
        group={}
        for suffix,(_,loc) in lookup_module.PINS[i].items():
            text="合成测试"+str(i)+suffix
            group[suffix]=(hashlib.sha256(text.encode()).hexdigest(),loc)
            m["entities"][lookup_module.PREFIX+key+"."+suffix]=("sections",{"domain":"liuren","source_id":sid,
                "classic_id":cid,"chapter_id":chid,"review":{"status":"approved","scope":lookup_module.MARK},
                "locator":loc,"text":text})
        pins.append(group)
    return m,pins

class HistoricalLookup(unittest.TestCase):
    def test_contract_and_rejections(self):
        model,pins=fixture();client=TestClient(create_app(admin_db_path=":memory:"))
        url="/api/v1/liuren/heavenly-generals-culture"
        expected={"天乙":("alias","not_attested"),"天空":("listed","empty_position"),"真武":("not_attested","listed"),
                  "玄武":("listed","not_attested"),"腾蛇":("uncertain_reading","uncertain_reading")}
        with patch.object(lookup_module,"PINS",pins),patch("tianji_kb.api.load_catalog",return_value={"model":model}) as cat:
            for term in lookup_module.TERMS:
                r=client.post(url,json={"term":term});self.assertEqual(r.status_code,200)
                body=r.json();self.assertEqual(body["term"],term);self.assertFalse(body["ai_enabled"])
                self.assertEqual([e["count"] for e in body["editions"]],[12,11])
                self.assertEqual(tuple(e["match"] for e in body["editions"]),expected.get(term,("listed","listed")))
                self.assertEqual(r.headers["cache-control"],"no-store")
                self.assertNotIn("source_id",r.text);self.assertNotIn("sha256",r.text)
            for body in ({},{"term":"起贵人"},{"term":"玄武真武"},{"term":"吉凶"},{"term":"天空 "},
                         {"term":"天空","birth":"2000"},{"term":["天空"]},{"term":1}):
                cat.reset_mock();self.assertEqual(client.post(url,json=body).status_code,422);cat.assert_not_called()
            for mutate in (lambda m:m["sources"].pop(lookup_module.SOURCES[0]),
                           lambda m:m["entities"].pop("liuren.concept.general10"),
                           lambda m:m["entities"][lookup_module.PREFIX+"mengxi.empty"][1].update(text="错误"),
                           lambda m:m["entities"][lookup_module.PREFIX+"zhinan.alias"][1]["review"].update(scope="other")):
                tampered=copy.deepcopy(model);mutate(tampered)
                cat.return_value={"model":tampered}
                self.assertEqual(client.post(url,json={"term":"天空"}).status_code,503)
        with patch("tianji_kb.api.load_catalog",side_effect=RuntimeUnavailable("unavailable")):
            self.assertEqual(client.post(url,json={"term":"天空"}).status_code,503)

if __name__=="__main__":unittest.main()
