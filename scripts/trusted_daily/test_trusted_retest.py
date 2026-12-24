"""Public static/fail-closed tests. No real backend, no network, no machine access."""
from __future__ import annotations
import copy
import fcntl
import importlib.util
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest import mock

HERE = Path(__file__).resolve().parent
RUNNER = HERE/"trusted_retest.py"
spec=importlib.util.spec_from_file_location("trusted_retest",RUNNER)
m=importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)

class ConfigAndGuardTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root=Path(self.tmp.name).resolve()
        for name in ("snapshot","work","nodes"):
            (self.root/name).mkdir()
        self.pin=self.root/"pin.txt"
        self.pin.write_text("0"*64+"\n",encoding="ascii")
        self.pin.chmod(0o600)
        self.lock=self.root/"retention.lock"
        self.lock.touch()
        (self.root/"cache-lock.json").write_text("{}",encoding="ascii")
        self.marker=self.root/"unexpected-execution"
        tool=self.root/"never-run"
        tool.write_text("#!/bin/sh\n: > '"+str(self.marker)+"'\nexit 66\n",encoding="utf-8")
        tool.chmod(0o700)
        self.cfg={
            "public_repo_url":m.OWNER_URL,"public_ref":"main",
            "public_sha":"a"*40,"public_tree":"b"*40,
            "snapshot":str(self.root/"snapshot"),"trusted_pin_source":str(self.pin),
            "trusted_pin_format":"sha256-text","accept_mutex":str(self.lock),
            "work_root":str(self.root/"work"),"python":str(tool),"git":str(tool),
            "node":str(tool),"npm":str(tool),"chromium":str(tool),
            "node_modules_cache":str(self.root/"nodes"),
            "node_cache_lockfile":str(self.root/"cache-lock.json"),
            "browser_script":str(HERE/"zero-context-hardened-v2.mjs"),
            "unshare":str(tool),"ip":str(tool),"bind_host":"127.0.0.1",
            "api_port":18186,"web_port":4186,
        }
        self.path=self.root/"config.json"

    def invoke(self,c=None,*extra):
        self.path.write_text(json.dumps(c if c is not None else self.cfg),encoding="utf-8")
        p=subprocess.run([sys.executable,str(RUNNER),"--config",str(self.path),*extra],
                         capture_output=True,text=True,timeout=8)
        self.assertEqual(p.stderr,"")
        self.assertFalse(self.marker.exists(),"a fake tool was started")
        self.assertEqual(list((self.root/"work").iterdir()),[],"a workdir was created")
        return p.returncode,json.loads(p.stdout)

    def reject(self,c,stage):
        rc,data=self.invoke(c)
        self.assertEqual(rc,1)
        self.assertIs(data["success"],False)
        self.assertEqual(data["stage"],stage)
        self.assertNotIn(str(self.root),json.dumps(data))

    def test_missing_config_field(self):
        c=dict(self.cfg); del c["snapshot"]
        self.reject(c,"config-fields")

    def test_missing_config_file(self):
        p=subprocess.run([sys.executable,str(RUNNER),"--config",str(self.path)],
                         capture_output=True,text=True,timeout=8)
        self.assertEqual(p.returncode,1)
        self.assertEqual(json.loads(p.stdout)["stage"],"config-file")
        self.assertFalse(self.marker.exists())

    def test_unknown_field(self):
        c=dict(self.cfg, surprise="no")
        self.reject(c,"config-fields")

    def test_non_official_sources(self):
        for url in ("file:///tmp/local", "https://github.com/other/tianji-knowledge-base.git",
                    m.OWNER_URL+"?x=1", "http://github.com/HelloMrDuan/tianji-knowledge-base.git"):
            with self.subTest(url=url):
                self.reject(dict(self.cfg,public_repo_url=url),"config-official-repository")

    def test_non_loopback(self):
        for host in ("0.0.0.0","localhost","127.0.0.2","::1"):
            with self.subTest(host=host):
                self.reject(dict(self.cfg,bind_host=host),"config-loopback")

    def test_invalid_ref(self):
        for ref in ("--upload-pack=x","../../evil","a//b","a.lock"):
            self.reject(dict(self.cfg,public_ref=ref),"config-ref")

    def test_bad_ports_and_commit(self):
        self.reject(dict(self.cfg,api_port=self.cfg["web_port"]),"config-port")
        self.reject(dict(self.cfg,web_port=65536),"config-port")
        self.reject(dict(self.cfg,public_sha="a"*7),"config-commit-tree")

    def test_pin_must_be_independent(self):
        p=self.root/"snapshot"/"fake-pin"
        p.write_text("a"*64); p.chmod(0o600)
        self.reject(dict(self.cfg,trusted_pin_source=str(p)),"config-independent-pin")

    def test_pin_permissions(self):
        self.pin.chmod(0o644)
        self.reject(self.cfg,"config-pin-permissions")

    def test_browser_hash_must_match(self):
        wrong=self.root/"bad.mjs"; wrong.write_text("throw Error('no')",encoding="utf-8")
        self.reject(dict(self.cfg,browser_script=str(wrong)),"config-browser-sha")

    def test_config_valid_is_not_an_e2e_pass(self):
        rc,data=self.invoke(self.cfg,"--check-config")
        self.assertEqual(rc,0)
        self.assertIs(data["success"],True)
        self.assertEqual(data["stage"],"config-valid")
        self.assertNotIn("browser",data)

    def test_occupied_existing_lock_no_clone_or_workdir(self):
        with self.lock.open("rb") as f:
            fcntl.flock(f,fcntl.LOCK_EX|fcntl.LOCK_NB)
            self.reject(self.cfg,"lock-busy")

    def test_pin_value_not_returned_from_cli(self):
        self.pin.write_text("not a valid hash",encoding="ascii")
        with self.assertRaises(m.Rejected) as caught:
            m.pin_value(self.cfg)
        self.assertEqual(caught.exception.stage,"pin-source-format")

    def test_namespace_must_have_only_loopback(self):
        with mock.patch.object(m.socket,"if_nameindex",return_value=[(1,"lo"),(2,"eth0")]), \
             mock.patch.object(m,"child_run") as child:
            with self.assertRaises(m.Rejected) as caught:
                m.verify_network_namespace(self.cfg,self.root,{})
        self.assertEqual(caught.exception.stage,"network-not-isolated")
        child.assert_not_called()

class ReceiptTests(unittest.TestCase):
    def exact(self):
        return {"schema":"tianji-zero-context-v2","success":True,"failed":None,
                "checks":len(m.CHECK_IDS),"checkIds":sorted(m.CHECK_IDS),
                "statuses":[200,200],"aiStatuses":[200,200],"aiFalse":[True,True],
                "external":0,"blocked":0,"sockets":0,"pageErrors":0,"allowedPosts":2,
                "positiveAttempts":2,"refusalAttempts":0}
    def test_exact_contract(self):
        receipt=m.safe_receipt(self.exact())
        self.assertEqual(receipt["checks"],29)
        self.assertNotIn("checkIds",receipt)
    def test_extra_private_data_rejected(self):
        with self.assertRaises(m.Rejected):
            m.safe_receipt(dict(self.exact(), unexpected="test"))
    def test_missing_check_and_duplicate_check_rejected(self):
        for ids in (sorted(m.CHECK_IDS)[:-1], [next(iter(m.CHECK_IDS))]*len(m.CHECK_IDS)):
            r=self.exact();r["checkIds"]=ids
            with self.assertRaises(m.Rejected):m.safe_receipt(r)
    def test_ai_on_or_nonboolean_rejected(self):
        for vals in ([True,False],[1,1]):
            with self.assertRaises(m.Rejected):m.safe_receipt(dict(self.exact(),aiFalse=vals))
    def test_unexpected_network_and_posts_rejected(self):
        for k in ("external","blocked","sockets","pageErrors","refusalAttempts","allowedPosts"):
            with self.subTest(field=k),self.assertRaises(m.Rejected):
                m.safe_receipt(dict(self.exact(),**{k:3}))

if __name__=="__main__":unittest.main(verbosity=2)
