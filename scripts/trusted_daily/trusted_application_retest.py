#!/usr/bin/env python3
"""Explicit application+browser guarded daily E2E; NO OS namespace proof.

Requires trusted_retest.py (unchanged shared helpers), application_socket_guard.py
and zero-context-hardened-v2.mjs beside the public configuration package.
Never auto-falls back from the strict namespace runner.
"""
from __future__ import annotations
import argparse
import contextlib
import hashlib
import json
import os
from pathlib import Path
import shutil
import signal
import socket
import stat
import subprocess
import sys
import tempfile
import urllib.request

import trusted_retest as shared

MODE="application-browser-guarded"
TOOL="trusted-app-retest-v1"
GUARD_SHA="2d66e5765db2d15f2d1a1cbeebfdb430887f48b2a95a09f4eba841924b83df30"
GUARD=Path(__file__).resolve().parent/"application_socket_guard.py"
APP_KEYS=(shared.KEYS - {"unshare","ip"}) | {"mode","node_cache_mode"}
TOOLS=tuple(k for k in shared.EXECUTABLES if k not in ("unshare","ip"))
Rejected=shared.Rejected
require=shared.require
hash_file=shared.hash_file

def configuration(path: Path):
    try:
        require(path.is_absolute() and path.resolve(strict=True)==path and path.is_file(),"config-file")
        def unique(pairs):
            d={}
            for k,v in pairs:
                require(k not in d,"config-duplicate-key")
                d[k]=v
            return d
        c=json.loads(path.read_text(encoding="utf-8"),object_pairs_hook=unique)
    except Rejected:
        raise
    except Exception:
        raise Rejected("config-file") from None
    require(type(c) is dict and set(c)==APP_KEYS,"config-fields")
    require(c["mode"]==MODE,"config-mode")
    require(c["node_cache_mode"]=="copy-verified","config-cache-mode")
    require(c["public_repo_url"]==shared.OWNER_URL,"config-official-repository")
    ref=c["public_ref"]
    require(isinstance(ref,str) and shared.REF.fullmatch(ref) and ".." not in ref and
            "//" not in ref and not ref.endswith(("/",".",".lock")),"config-ref")
    for k in ("public_sha","public_tree"):
        require(isinstance(c[k],str) and shared.HEX40.fullmatch(c[k]),"config-commit-tree")
    require(c["trusted_pin_format"] in ("sha256-text","acceptance-json"),"config-pin-format")
    require(c["bind_host"]=="127.0.0.1","config-loopback")
    for key in ("api_port","web_port"):
        require(type(c[key]) is int and 1024<=c[key]<=65535,"config-port")
    require(c["api_port"]!=c["web_port"],"config-port")
    for k in shared.PATH_DIRS: shared._safe_regular(c[k],directory=True)
    for k in shared.PATH_FILES: shared._safe_regular(c[k])
    for k in TOOLS: shared._safe_regular(c[k],executable=True)
    root,snapshot,pin,lock,cache=map(Path,(c["work_root"],c["snapshot"],
        c["trusted_pin_source"],c["accept_mutex"],c["node_modules_cache"]))
    require(not shared.overlaps(root,snapshot) and not shared.overlaps(root,cache),
            "config-work-separation")
    require(not shared.overlaps(pin,snapshot) and not pin.is_relative_to(root),"config-independent-pin")
    require(not lock.is_relative_to(root) and not lock.is_relative_to(snapshot),"config-lock-source")
    require(not any((d/".git").exists() or (d/".git").is_symlink()
                    for d in (root,*root.parents)),"config-work-in-git")
    require(not(pin.stat().st_mode & (stat.S_IRWXG|stat.S_IRWXO)),"config-pin-permissions")
    # Keep the work root short: Chromium uses Unix-socket paths under $TMPDIR.
    require(len(os.fsencode(root))<=48,"config-work-root-too-long")
    require(hash_file(Path(c["browser_script"]))==shared.BROWSER_SHA,"config-browser-sha")
    require(hash_file(GUARD)==GUARD_SHA,"config-guard-sha")
    return c

def clean_env(c,r):
    raw=[str(Path(c[k]).parent) for k in TOOLS]+["/usr/local/bin","/usr/bin","/bin"]
    return {"HOME":str(r/"h"),"TMPDIR":str(r/"t"),
        "PATH":os.pathsep.join(dict.fromkeys(raw)),"LANG":"C.UTF-8",
        "PYTHONUNBUFFERED":"1","GIT_TERMINAL_PROMPT":"0",
        "GIT_CONFIG_NOSYSTEM":"1","GIT_CONFIG_GLOBAL":"/dev/null","GIT_CONFIG_SYSTEM":"/dev/null",
        "NO_PROXY":"*","no_proxy":"*","NPM_CONFIG_OFFLINE":"true",
        "NPM_CONFIG_AUDIT":"false","NPM_CONFIG_FUND":"false","NO_UPDATE_NOTIFIER":"1"}

def preflight(c):
    # Never stop or interfere with an existing service; refuse occupied ports.
    for port in (c["api_port"],c["web_port"]):
        try:
            with socket.socket(socket.AF_INET,socket.SOCK_STREAM) as sock:
                sock.bind(("127.0.0.1",port))
        except OSError:
            raise Rejected("port-busy") from None

def require_ai_disabled(status,reason):
    require(type(status) is dict and status.get("ai_enabled") is False,reason)

def counter_value(path: Path):
    raw=path.read_text(encoding="ascii").splitlines()
    require(all(x=="1" for x in raw),"counter-format")
    return len(raw)

def launch_held(command,cwd,env,logfile,fd):
    with logfile.open("xb") as log:
        return subprocess.Popen(command,cwd=cwd,env=env,stdin=subprocess.DEVNULL,
            stdout=log,stderr=subprocess.STDOUT,start_new_session=True,pass_fds=(fd,))

def result_template(c=None):
    value={"tool":TOOL,"mode":MODE,"os_namespace_proof":False,"success":False,
           "stage":"config","public_sha":None,"public_tree":None,
           "pin_match":False,"runtime_ready":False,"backend_http200":False,
           "frontend_http200":False,"ai_disabled_before":False,"ai_disabled_after":False,
           "provider_calls":None,"python_socket_guard_blocked":None,
           "listeners_free":None,"browser":None}
    if c:
        value["public_sha"]=c["public_sha"];value["public_tree"]=c["public_tree"]
    return value

def run(c, value):
    fd=None;r=None;backend_proc=frontend_proc=None;started=False
    guard_counter=provider_counter=None
    original_env=None
    stage="lock"
    try:
        fd=shared.acquire_lock(Path(c["accept_mutex"]))
        shared.lock_valid(fd,c)
        stage="port-preflight"
        preflight(c)
        stage="work-directory"
        r=Path(tempfile.mkdtemp(prefix="tj-",dir=c["work_root"]))
        r.chmod(0o700)
        for name in ("h","t"):
            (r/name).mkdir(mode=0o700)
        env=clean_env(c,r)
        original_env=dict(os.environ)
        os.environ.clear();os.environ.update(env)

        # Only official Git download may go out before the app guards are installed.
        stage="official-clone"
        code=shared.clone_public(c,r,env)
        stage="official-checkout-pin"
        sys.path.insert(0,str(code))
        from scripts import accept_offline
        from scripts.assemble_private_backend import assemble_private_backend
        with (r/"trusted-prep.log").open("x",encoding="utf-8") as log, \
                contextlib.redirect_stdout(log),contextlib.redirect_stderr(log):
            accept_offline._assert_public_checkout(code,c["public_sha"])
            snapshot=Path(c["snapshot"])
            pin=shared.pin_value(c)
            manifest=accept_offline._verify_snapshot(snapshot,pin)
            backend=r/"b"
            details=assemble_private_backend(code,snapshot,backend)
            require(details["knowledge_files"]==manifest["file_count"],"snapshot-assembly")
        value["pin_match"]=True
        guard=r/"guard.py"
        shutil.copyfile(GUARD,guard)
        require(hash_file(guard)==GUARD_SHA,"guard-sha")
        guard_counter=r/"socket-blocks.log";provider_counter=r/"provider-calls.log"
        for p in (guard_counter,provider_counter):
            with p.open("x",encoding="ascii"):pass
        guard_env=dict(env,PYTHONPATH=os.pathsep.join((str(backend/"src"),str(backend/"tests"))),
             TIANJI_AI_AUTHORIZATION_PATH=str(r/"no-ai-authority.json"),
             TIANJI_ADMIN_DB_PATH=str(r/"admin-isolated.sqlite"))
        stage="runtime-build"
        for i, args in enumerate((
            ["scripts/validate_kb.py"],["scripts/validate_knowledge.py"],
            ["scripts/build_production_runtime.py"],["scripts/validate_phase2.py"],
            ["scripts/build_product_coverage.py"],["scripts/build_product_coverage.py","--check"],
        )):
            cmd=[c["python"],str(guard),"--counter",str(guard_counter),"run",*args]
            require(shared.child_run(cmd,backend,guard_env,r/f"prep-{i}.log",180,
                    pass_fds=(fd,))==0,"runtime-build")
        require(counter_value(guard_counter)==0,"python-network-attempt")
        value["runtime_ready"]=True

        stage="frontend-build"
        web=r/"w";src_web=code/"web/visual-prototype"
        require(hash_file(Path(c["node_cache_lockfile"]))==hash_file(src_web/"package-lock.json"),
                "node-cache-lockfile")
        shutil.copytree(src_web,web,ignore=shutil.ignore_patterns("node_modules","dist","test-results"))
        # Existing cache is a read source only. The prior working symlink pattern
        # is NOT silently selected; copy confines build writes to the new directory.
        shared.copy_cache(Path(c["node_modules_cache"]),web/"node_modules")
        vite=web/"vite.config.ts"
        text=vite.read_text(encoding="utf-8")
        require(text.count("127.0.0.1:8000")==2,"frontend-proxy-contract")
        vite.write_text(text.replace("127.0.0.1:8000",f"127.0.0.1:{c['api_port']}"),encoding="utf-8")
        script=web/"zero-context-hardened-v2.mjs"
        shutil.copyfile(c["browser_script"],script)
        require(hash_file(script)==shared.BROWSER_SHA,"browser-sha")
        require(shared.child_run([c["npm"],"run","build"],web,env,r/"frontend-build.log",300,
                pass_fds=(fd,))==0,"frontend-build")

        # Recheck ports immediately prior to launch; no service is stopped to make room.
        stage="port-preflight"
        preflight(c)
        stage="backend-health"
        backend_proc=launch_held([c["python"],str(guard),"--counter",str(guard_counter),
            "serve","--provider-counter",str(provider_counter),"--port",str(c["api_port"])],
            backend,guard_env,r/"backend-private.log",fd)
        started=True
        value["backend_http200"]=bool(shared.wait_http(c["api_port"],"/health",backend_proc))
        require(backend_proc.poll() is None,"backend-service-exited")
        require_ai_disabled(shared.wait_http(c["api_port"],"/api/v1/ai/status",backend_proc,body=True),
                            "ai-enabled-before")
        value["ai_disabled_before"]=True
        stage="frontend-health"
        frontend_proc=launch_held([c["node"],str(web/"node_modules/vite/bin/vite.js"),"preview",
           "--host","127.0.0.1","--port",str(c["web_port"]),"--strictPort"],
           web,env,r/"frontend-private.log",fd)
        value["frontend_http200"]=bool(shared.wait_http(c["web_port"],"/",frontend_proc))
        require(frontend_proc.poll() is None,"frontend-service-exited")

        stage="browser-run"
        out=r/"result"
        browser_env=dict(env,TIANJI_ZERO_BASE_URL=f"http://127.0.0.1:{c['web_port']}",
            TIANJI_ZERO_OUTPUT_DIR=str(out),PROTOTYPE_CHROMIUM=c["chromium"])
        rc=shared.child_run([c["node"],str(script)],web,browser_env,r/"browser-private.log",480,
                           pass_fds=(fd,))
        require(rc==0,"browser-run")
        value["browser"]=shared.safe_receipt(json.loads((out/"summary.json").read_text(encoding="utf-8")))
        stage="provider-verification"
        require_ai_disabled(shared.wait_http(c["api_port"],"/api/v1/ai/status",backend_proc,body=True),
                            "ai-enabled-after")
        value["ai_disabled_after"]=True
        value["provider_calls"]=counter_value(provider_counter)
        value["python_socket_guard_blocked"]=counter_value(guard_counter)
        require(value["provider_calls"]==0,"provider-called")
        require(value["python_socket_guard_blocked"]==0,"python-network-attempt")
        with (r/"snapshot-post.log").open("x",encoding="utf-8") as log, \
                contextlib.redirect_stdout(log), contextlib.redirect_stderr(log):
            accept_offline._verify_snapshot(snapshot,pin)
        value["stage"]="success";value["success"]=True
    except Rejected as exc:
        value["stage"]=exc.stage
    except Exception:
        # Never serialize protected exceptions or raw response/logs.
        value["stage"]=stage
    finally:
        if started:
            cleanup_ok=True
            for proc in (frontend_proc,backend_proc):
                try:shared.group_stop(proc)
                except Exception:cleanup_ok=False
            try:value["listeners_free"]=bool(shared.listening_free(c) and cleanup_ok)
            except Exception:value["listeners_free"]=False
            if value["listeners_free"] is not True:
                value["success"]=False
                value["stage"]="service-cleanup"
        if provider_counter is not None:
            try:
                value["provider_calls"]=counter_value(provider_counter)
                value["python_socket_guard_blocked"]=counter_value(guard_counter)
                if value["provider_calls"]!=0 or value["python_socket_guard_blocked"]!=0:
                    value["success"]=False
                    if value["stage"]=="success":value["stage"]="guard-attempt"
            except Exception:
                value["success"]=False
                if value["stage"]=="success":value["stage"]="guard-receipt"
        if r is not None:
            try:shared.private_json(r/"runner-summary.json",value)
            except Exception:value["success"]=False;value["stage"]="summary-write"
        if original_env is not None:
            os.environ.clear();os.environ.update(original_env)
        if fd is not None:
            os.close(fd)
    return value

class QuietParser(argparse.ArgumentParser):
    def error(self,message):
        raise Rejected("cli-arguments")

def main():
    value=result_template()
    try:
        parser=QuietParser()
        parser.add_argument("--config",required=True,type=Path)
        parser.add_argument("--check-config",action="store_true")
        ns=parser.parse_args()
        c=configuration(ns.config)
        value=result_template(c)
        if ns.check_config:
            value["success"]=True;value["stage"]="config-valid"
        else:
            run(c,value)
    except Rejected as exc:
        value["stage"]=exc.stage
    except Exception:
        value["stage"]="config"
    print(json.dumps(value,sort_keys=True))
    return 0 if value["success"] else 1

if __name__=="__main__":
    def terminate(signum, frame):
        raise RuntimeError("interrupted")
    signal.signal(signal.SIGTERM,terminate)
    signal.signal(signal.SIGINT,terminate)
    raise SystemExit(main())
