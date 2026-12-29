"""Synthetic projection contract. Real historic evidence is verified separately."""
import copy
import hashlib
import unittest
from unittest.mock import patch
from fastapi.testclient import TestClient
from tianji_kb.api import create_app
from tianji_kb import liuren_month_general_culture as culture
from tianji_kb.runtime_catalog import RuntimeUnavailable

def fixture():
    source = dict(source_id=culture.SOURCE,pdf_sha256=culture.SOURCE_PDF,sha256=culture.SOURCE_HASH,
                  repository="National Library of China",catalog_id="NLC416-12jh005348-45347",
                  kind="classical",public_domain=True,evidence_level="C",provenance_kind="library_scan",
                  commit=None,blob_sha=None,title="六壬指南（国图1925校勘本）")
    e={culture.CLASSIC:("classics",dict(domain="liuren",source_id=culture.SOURCE)),
       culture.CHAPTER:("chapters",dict(domain="liuren",classic_id=culture.CLASSIC))}
    pairs={}
    for name,branch,tid,sid,_,_,locator in culture.PINS:
        title=f"月将原版名目|{name}|{branch}|合成名|合成次"; text="合成测试一"+"\n合成测试二"*(name=="神后")
        e[tid]=("terms",dict(domain="liuren",name=name,attributes={"category":"月将"}))
        e[sid]=("sections",dict(domain="liuren",classic_id=culture.CLASSIC,chapter_id=culture.CHAPTER,
                                source_id=culture.SOURCE,locator=locator,review=dict(scope=culture.MARK,status="approved"),
                                name=title,text=text))
        pairs[(name,branch)]=(name,branch,tid,sid,hashlib.sha256(text.encode()).hexdigest(),
                             hashlib.sha256(title.encode()).hexdigest(),locator)
    return {"sources":{culture.SOURCE:source},"entities":e},pairs

class HistoricalMonthGeneral(unittest.TestCase):
    def test_contract(self):
        model,pairs=fixture();client=TestClient(create_app(admin_db_path=":memory:"))
        url="/api/v1/liuren/month-general-culture"
        with patch.object(culture,"PAIRS",pairs),patch("tianji_kb.api.load_catalog",return_value={"model":model}) as cat:
            for name,branch in pairs:
                req={"kind":culture.KIND,"name":name,"branch":branch}
                r=client.post(url,json=req);self.assertEqual(r.status_code,200)
                b=r.json();self.assertEqual((b["name"],b["branch"]),(name,branch))
                self.assertEqual(b["grade"],"C");self.assertFalse(b["ai_enabled"]);self.assertFalse(b["personal_prediction"])
                self.assertEqual(b["fragments_contiguous"],name!="神后")
                self.assertEqual(r.headers["cache-control"],"no-store")
                self.assertNotIn("source_id",r.text);self.assertNotIn("sha256",r.text)
            valid={"kind":culture.KIND,"name":"登明","branch":"亥"}
            for bad in ({},{**valid,"branch":"子"},{**valid,"name":"登明 "},{**valid,"kind":"calendar"},
                        {**valid,"birth":"2000"},{**valid,"name":["登明"]}):
                cat.reset_mock();self.assertEqual(client.post(url,json=bad).status_code,422);cat.assert_not_called()
            for mutate in (lambda m:m["sources"].clear(),lambda m:m["entities"].pop(pairs[("登明","亥")][2]),
                           lambda m:m["entities"][pairs[("登明","亥")][3]][1].update(text="篡改"),
                           lambda m:m["entities"][pairs[("登明","亥")][3]][1]["review"].update(status="pending")):
                broken=copy.deepcopy(model);mutate(broken);cat.return_value={"model":broken}
                self.assertEqual(client.post(url,json=valid).status_code,503)
        with patch("tianji_kb.api.load_catalog",side_effect=RuntimeUnavailable("unavailable")):
            self.assertEqual(client.post(url,json=valid).status_code,503)

from pathlib import Path
import json

ROOT=Path(__file__).resolve().parents[1]
@unittest.skipUnless((ROOT/"data/canonical/liuren/phase1_knowledge.json").is_file(),
                     "requires trusted sealed knowledge, not public fixture")
class HistoricalMonthGeneralSealed(unittest.TestCase):
    def test_real_source_and_twelve_reports(self):
        # No mock, no provider, the same reviewed runtime used by the public API.
        sources=json.loads((ROOT/"config/knowledge_sources.json").read_text())["sources"]
        s=next(x for x in sources if x["source_id"]==culture.SOURCE)
        raw=(ROOT/s["content_path"]).read_bytes()
        self.assertEqual(hashlib.sha256(raw).hexdigest(),culture.SOURCE_HASH)
        full=json.loads(raw)
        self.assertEqual(full["pdf_sha256"],culture.SOURCE_PDF)
        rows={x["section_id"]:x for x in full["entries"]}
        self.assertEqual(len(rows),12)
        c=TestClient(create_app(admin_db_path=":memory:"))
        for name,branch,tid,sid,digest,title_digest,locator in culture.PINS:
            with self.subTest(name=name):
                req=dict(kind=culture.KIND,name=name,branch=branch)
                r=c.post("/api/v1/liuren/month-general-culture",json=req)
                self.assertEqual(r.status_code,200)
                b=r.json()
                self.assertEqual((b["name"],b["branch"],b["locator"],b["grade"]),(name,branch,locator,"C"))
                self.assertEqual("\n".join(b["evidence_fragments"]),rows[sid]["text"])
                self.assertEqual(hashlib.sha256(rows[sid]["text"].encode()).hexdigest(),digest)
                title="|".join(("月将原版名目",name,branch,b["historical_term"],b["historical_star_segment"]))
                self.assertEqual(hashlib.sha256(title.encode()).hexdigest(),title_digest)
                self.assertFalse(b["ai_enabled"]);self.assertFalse(b["personal_prediction"])
                self.assertEqual(c.post("/api/v1/liuren/month-general-culture",json={**req,"branch":"亥" if branch!="亥" else "子"}).status_code,422)
