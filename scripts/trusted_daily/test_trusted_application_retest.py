"""Fail-closed public checks; no production data, real backend or external requests."""
from __future__ import annotations
import asyncio
import fcntl
import json
import os
from pathlib import Path
import socket
import subprocess
import sys
import tempfile
import unittest
from unittest import mock

import trusted_application_retest as app
import trusted_retest as shared
import application_socket_guard as guard

HERE=Path(__file__).resolve().parent
RUNNER=HERE/"trusted_application_retest.py"

class ApplicationConfigTests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root=Path(self.temp.name).resolve()
        for n in ("snapshot","work","cache"):(self.root/n).mkdir()
        self.pin=self.root/"pin";self.pin.write_text("0"*64+"\n");self.pin.chmod(0o600)
        self.lock=self.root/"lock";self.lock.touch()
        self.marker=self.root/"unexpected-tool"
        fake=self.root/"fake";fake.write_text("#!/bin/sh\n: > '"+str(self.marker)+"'\nexit 67\n")
        fake.chmod(0o700)
        cachelock=self.root/"lock.json";cachelock.write_text("{}")
        self.cfg={"mode":app.MODE,"node_cache_mode":"copy-verified",
            "public_repo_url":shared.OWNER_URL,"public_ref":"main","public_sha":"a"*40,
            "public_tree":"b"*40,"snapshot":str(self.root/"snapshot"),
            "trusted_pin_source":str(self.pin),"trusted_pin_format":"sha256-text",
            "accept_mutex":str(self.lock),"work_root":str(self.root/"work"),
            "python":str(fake),"git":str(fake),"node":str(fake),"npm":str(fake),
            "chromium":str(fake),"node_modules_cache":str(self.root/"cache"),
            "node_cache_lockfile":str(cachelock),"browser_script":str(HERE/"zero-context-hardened-v2.mjs"),
            "bind_host":"127.0.0.1","api_port":18186,"web_port":4186}
        self.config=self.root/"config.json"
    def invoke(self,c=None,*flags):
        self.config.write_text(json.dumps(self.cfg if c is None else c))
        p=subprocess.run([sys.executable,str(RUNNER),"--config",str(self.config),*flags],
            capture_output=True,text=True,timeout=8)
        self.assertEqual(p.stderr,"")
        self.assertFalse(self.marker.exists())
        self.assertEqual(list((self.root/"work").iterdir()),[])
        data=json.loads(p.stdout)
        self.assertEqual(data["mode"],"application-browser-guarded")
        self.assertIs(data["os_namespace_proof"],False)
        self.assertNotIn(str(self.root),p.stdout)
        return p.returncode,data
    def reject(self,c,id):
        rc,d=self.invoke(c)
        self.assertEqual(rc,1);self.assertIs(d["success"],False);self.assertEqual(d["stage"],id)
    def test_valid_config_is_not_real_pass(self):
        rc,d=self.invoke(self.cfg,"--check-config")
        self.assertEqual(rc,0);self.assertEqual(d["stage"],"config-valid")
        self.assertIsNone(d["browser"]);self.assertIsNone(d["provider_calls"])
    def test_missing_field(self):
        c=dict(self.cfg); del c["snapshot"];self.reject(c,"config-fields")
    def test_strict_mode_is_not_fallback(self):
        self.reject(dict(self.cfg,mode="strict-os-namespace"),"config-mode")
        self.reject(dict(self.cfg,unshare="/UNUSED",ip="/UNUSED"),"config-fields")
    def test_cache_symlink_not_automatic(self):
        self.reject(dict(self.cfg,node_cache_mode="symlink"),"config-cache-mode")
    def test_non_official_repo(self):
        for url in ("file:///tmp/mirror","https://github.com/other/repo.git",
                    shared.OWNER_URL+"?different=1"):
            self.reject(dict(self.cfg,public_repo_url=url),"config-official-repository")
    def test_non_loopback(self):
        for host in ("0.0.0.0","127.0.0.2","localhost","::1"):
            self.reject(dict(self.cfg,bind_host=host),"config-loopback")
    def test_bad_ports_and_commit(self):
        self.reject(dict(self.cfg,api_port=self.cfg["web_port"]),"config-port")
        self.reject(dict(self.cfg,public_sha="a"*7),"config-commit-tree")
    def test_occupied_lock(self):
        with self.lock.open("rb") as f:
            fcntl.flock(f,fcntl.LOCK_EX|fcntl.LOCK_NB)
            self.reject(self.cfg,"lock-busy")
    def test_port_occupied_no_clone(self):
        # A deliberately held synthetic loopback socket, not a service.
        with socket.socket(socket.AF_INET,socket.SOCK_STREAM) as sock:
            sock.bind(("127.0.0.1",0))
            port=sock.getsockname()[1]
            web=4186 if port!=4186 else 4187
            self.reject(dict(self.cfg,api_port=port,web_port=web),"port-busy")
    def test_pin_permissions(self):
        self.pin.chmod(0o644)
        self.reject(self.cfg,"config-pin-permissions")
    def test_pin_independent_location(self):
        p=self.root/"snapshot"/"pin";p.write_text("0"*64);p.chmod(0o600)
        self.reject(dict(self.cfg,trusted_pin_source=str(p)),"config-independent-pin")
    def test_bad_browser_hash(self):
        bad=self.root/"x.mjs";bad.write_text("throw Error()")
        self.reject(dict(self.cfg,browser_script=str(bad)),"config-browser-sha")
    def test_clean_env(self):
        with mock.patch.dict(os.environ,{"HTTPS_PROXY":"dummy","TIANJI_API_KEY":"dummy"},clear=False):
            env=app.clean_env(self.cfg,self.root)
        self.assertNotIn("HTTPS_PROXY",env);self.assertNotIn("TIANJI_API_KEY",env)
        self.assertEqual(env["NPM_CONFIG_OFFLINE"],"true")
    def test_copy_cache_keeps_relative_symlink(self):
        src=self.root/"cache";(src/"pk").mkdir();(src/"pk"/"index.js").write_text("fixture")
        (src/".bin").mkdir();(src/".bin"/"fixture").symlink_to("../pk/index.js")
        dst=self.root/"copied";shared.copy_cache(src,dst)
        self.assertTrue((dst/".bin"/"fixture").is_symlink())
        (dst/"pk"/"index.js").write_text("modified copy")
        self.assertEqual((src/"pk"/"index.js").read_text(),"fixture")
    def test_copy_cache_rejects_escape(self):
        src=self.root/"cache";outside=self.root/"outside";outside.touch()
        (src/"external").symlink_to(outside)
        with self.assertRaises(shared.Rejected):shared.copy_cache(src,self.root/"copied")

class ApplicationGuardTests(unittest.TestCase):
    def test_ai_status_requires_boolean_false(self):
        app.require_ai_disabled({"ai_enabled":False},"ai-enabled-before")
        for data in ({"ai_enabled":True},{"ai_enabled":0},{"ai_enabled":"false"},{},None):
            with self.assertRaises(shared.Rejected):app.require_ai_disabled(data,"ai-enabled-before")
            with self.assertRaises(shared.Rejected):app.require_ai_disabled(data,"ai-enabled-after")
    def test_forbidden_provider_does_not_call_supplier(self):
        with tempfile.TemporaryDirectory() as temp:
            p=Path(temp)/"counter";p.touch()
            with self.assertRaises(guard.GuardRejected):
                asyncio.run(guard.ForbiddenProvider(p).explain({}))
            self.assertEqual(app.counter_value(p),1)
    def test_socket_and_dns_refuse_before_network(self):
        with tempfile.TemporaryDirectory() as temp:
            counter=Path(temp)/"counter";counter.touch()
            # Dedicated short process: patch originals with mocks that must not run.
            code="""import socket,sys
from pathlib import Path
from unittest import mock
import application_socket_guard as g
p=Path(sys.argv[1])
sock=socket.socket(socket.AF_INET,socket.SOCK_STREAM)
with mock.patch.object(socket.socket,'connect',side_effect=AssertionError('underlying called')), mock.patch.object(socket.socket,'connect_ex',side_effect=AssertionError('underlying called')), mock.patch.object(socket,'getaddrinfo',side_effect=AssertionError('underlying called')):
 g.install(p)
 for action in (lambda:sock.connect(('192.0.2.1',80)),lambda:sock.connect_ex(('192.0.2.1',80)),lambda:socket.getaddrinfo('invalid.example',80)):
  try:action()
  except g.GuardRejected:pass
  else:raise AssertionError('not blocked')
sock.close()
"""
            p=subprocess.run([sys.executable,"-c",code,str(counter)],cwd=HERE,
                capture_output=True,text=True,timeout=8)
            self.assertEqual(p.returncode,0)
            self.assertEqual(app.counter_value(counter),3)
    def test_guard_binds_only_local(self):
        with tempfile.TemporaryDirectory() as temp:
            counter=Path(temp)/"blocked";counter.touch()
            code="""import socket,sys
from pathlib import Path
from unittest import mock
import application_socket_guard as g
s=socket.socket()
with mock.patch.object(socket.socket,'bind',side_effect=AssertionError('underlying called')):
 g.install(Path(sys.argv[1]))
 try:s.bind(('0.0.0.0',0))
 except g.GuardRejected:pass
 else:raise AssertionError('not blocked')
s.close()
"""
            p=subprocess.run([sys.executable,"-c",code,str(counter)],cwd=HERE,
               capture_output=True,text=True,timeout=8)
            self.assertEqual(p.returncode,0);self.assertEqual(app.counter_value(counter),1)
    def test_counter_unknown_format_fails(self):
        with tempfile.TemporaryDirectory() as temp:
            p=Path(temp)/"counter";p.write_text("bad\n")
            with self.assertRaises(shared.Rejected):app.counter_value(p)
    def test_browser_receipt_exact_and_no_ai(self):
        d={"schema":"tianji-zero-context-v2","success":True,"failed":None,
            "checks":len(shared.CHECK_IDS),"checkIds":sorted(shared.CHECK_IDS),
            "statuses":[200,200],"aiStatuses":[200,200],"aiFalse":[True,True],
            "external":0,"blocked":0,"sockets":0,"pageErrors":0,"allowedPosts":2,
            "positiveAttempts":2,"refusalAttempts":0}
        self.assertEqual(shared.safe_receipt(d)["checks"],29)
        for k,v in (("aiFalse",[True,False]),("aiStatuses",[200,500]),("blocked",1),
                    ("external",1),("refusalAttempts",1),("allowedPosts",3),
                    ("checkIds",[]),("raw_response","not permitted")):
            with self.subTest(field=k),self.assertRaises(shared.Rejected):
                shared.safe_receipt(dict(d,**{k:v}))

if __name__=="__main__":unittest.main(verbosity=2)
