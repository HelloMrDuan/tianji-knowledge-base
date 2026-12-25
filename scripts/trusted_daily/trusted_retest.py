#!/usr/bin/env python3
"""Independent, offline controlled daily E2E runner. Linux only.
No secrets or private output on stdout. No deployment or merge actions.
"""
from __future__ import annotations
import argparse
import contextlib
import fcntl
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import signal
import socket
import stat
import subprocess
import sys
import tempfile
import time
import urllib.request
import urllib.error

OWNER_URL = "https://github.com/HelloMrDuan/tianji-knowledge-base.git"
TOOL_VERSION = "trusted-retest-v1"
BROWSER_SHA = "a63d6661310377f380dbcbd255b80ba78fc14dc86c39d118f3d9afc9a39b7539"
HEX40 = re.compile(r"[0-9a-f]{40}")
HEX64 = re.compile(r"[0-9a-f]{64}")
REF = re.compile(r"[A-Za-z0-9][A-Za-z0-9._/-]{0,150}")
KEYS = frozenset({
    "public_repo_url", "public_ref", "public_sha", "public_tree",
    "snapshot", "trusted_pin_source", "trusted_pin_format", "accept_mutex",
    "work_root", "python", "git", "node", "npm", "chromium",
    "node_modules_cache", "node_cache_lockfile", "browser_script",
    "unshare", "ip", "bind_host", "api_port", "web_port",
})
PATH_DIRS = ("snapshot", "work_root", "node_modules_cache")
PATH_FILES = ("trusted_pin_source", "accept_mutex", "node_cache_lockfile", "browser_script")
EXECUTABLES = ("python", "git", "node", "npm", "chromium", "unshare", "ip")
CHECK_IDS = frozenset({
    "base-loopback-only", "output-absolute", "chromium-explicit",
    "output-real-directory", "websocket-control-available",
    "ai-before-http200", "ai-before-disabled", "opening-no-post",
    "domain-http200", "scenario-http200", "same-birth", "deterministic",
    "explain-off", "pillars-match", "presentation-exists", "tiaohou-matches",
    "bingyao-matches", "explicit-unified-refusal", "no-raw-assessment",
    "exactly-two-real-posts", "unknown-hour-refusal", "unknown-hour-no-post",
    "unknown-hour-no-result", "ai-after-http200", "ai-after-disabled",
    "external-zero", "blocked-zero", "websocket-zero", "page-error-zero",
})

class Rejected(Exception):
    """Only fixed, public reason IDs are propagated."""
    def __init__(self, stage: str):
        self.stage = stage

def require(value, reason):
    if not value:
        raise Rejected(reason)

def _safe_regular(value, directory=False, executable=False):
    require(isinstance(value, str) and value != "" and "\0" not in value, "config-path")
    p = Path(value)
    require(p.is_absolute() and str(p) == os.path.normpath(str(p)), "config-path")
    try:
        # Fixed tool paths can be trusted symlinks (e.g. npm); data paths may not.
        if executable:
            require(p.is_file() and os.access(p, os.X_OK), "config-tool")
            return p
        require(p.resolve(strict=True) == p, "config-path-symlink")
        require(p.is_dir() if directory else p.is_file(), "config-path-type")
    except OSError:
        raise Rejected("config-path") from None
    return p

def overlaps(a: Path, b: Path):
    return a == b or a.is_relative_to(b) or b.is_relative_to(a)

def config(path: Path) -> dict:
    try:
        require(path.is_absolute() and path.resolve(strict=True) == path and path.is_file(), "config-file")
        def no_duplicates(pairs):
            result = {}
            for k, v in pairs:
                require(k not in result, "config-duplicate-key")
                result[k] = v
            return result
        c = json.loads(path.read_text(encoding="utf-8"), object_pairs_hook=no_duplicates)
    except Rejected:
        raise
    except Exception:
        raise Rejected("config-file") from None
    require(type(c) is dict and set(c) == KEYS, "config-fields")
    require(c["public_repo_url"] == OWNER_URL, "config-official-repository")
    require(isinstance(c["public_ref"], str) and REF.fullmatch(c["public_ref"]) and
            ".." not in c["public_ref"] and "//" not in c["public_ref"] and
            not c["public_ref"].endswith(("/", ".", ".lock")), "config-ref")
    for k in ("public_sha", "public_tree"):
        require(isinstance(c[k], str) and HEX40.fullmatch(c[k]), "config-commit-tree")
    require(c["trusted_pin_format"] in ("sha256-text", "acceptance-json"), "config-pin-format")
    require(c["bind_host"] == "127.0.0.1", "config-loopback")
    for key in ("api_port", "web_port"):
        require(type(c[key]) is int and 1024 <= c[key] <= 65535, "config-port")
    require(c["api_port"] != c["web_port"], "config-port")
    for k in PATH_DIRS:
        _safe_regular(c[k], directory=True)
    for k in PATH_FILES:
        _safe_regular(c[k])
    for k in EXECUTABLES:
        _safe_regular(c[k], executable=True)
    root, snapshot, pin, lock, cache = map(Path, (c["work_root"], c["snapshot"],
        c["trusted_pin_source"], c["accept_mutex"], c["node_modules_cache"]))
    require(not overlaps(root, snapshot) and not overlaps(root, cache), "config-work-separation")
    require(not overlaps(pin, snapshot) and not pin.is_relative_to(root), "config-independent-pin")
    require(not lock.is_relative_to(root) and not lock.is_relative_to(snapshot), "config-lock-source")
    require(not any((d/".git").exists() or (d/".git").is_symlink() for d in (root, *root.parents)),
            "config-work-in-git")
    require(not (pin.stat().st_mode & (stat.S_IRWXG | stat.S_IRWXO)), "config-pin-permissions")
    require(hash_file(Path(c["browser_script"])) == BROWSER_SHA, "config-browser-sha")
    return c

def hash_file(path: Path):
    with path.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()

def clean_env(c, home: Path, tmp: Path):
    # Fixed toolchain dirs, no inherited proxy, credentials, PYTHONPATH or provider env.
    raw = [str(Path(c[k]).parent) for k in EXECUTABLES] + ["/usr/local/bin", "/usr/bin", "/bin"]
    return {
        "HOME": str(home), "TMPDIR": str(tmp), "PATH": os.pathsep.join(dict.fromkeys(raw)),
        "LANG": "C.UTF-8", "PYTHONUNBUFFERED": "1", "GIT_TERMINAL_PROMPT": "0",
        "GIT_CONFIG_NOSYSTEM": "1", "GIT_CONFIG_GLOBAL": "/dev/null",
        "GIT_CONFIG_SYSTEM": "/dev/null",
        "NO_PROXY": "*", "no_proxy": "*", "NPM_CONFIG_OFFLINE": "true",
        "NPM_CONFIG_AUDIT": "false", "NPM_CONFIG_FUND": "false",
    }

def acquire_lock(path: Path):
    # Do not create another lock or a replacement file.
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW)
    try:
        require(stat.S_ISREG(os.fstat(fd).st_mode), "lock-file")
        try:
            fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            raise Rejected("lock-busy") from None
        return fd
    except Exception:
        os.close(fd)
        raise

def lock_valid(fd, c):
    p = Path(c["accept_mutex"])
    a, b = os.fstat(fd), p.stat(follow_symlinks=False)
    require((a.st_dev, a.st_ino) == (b.st_dev,b.st_ino) and stat.S_ISREG(a.st_mode), "lock-inode")
    try:
        fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except BlockingIOError:
        raise Rejected("lock-busy") from None

def private_json(path, value):
    # New fixed-schema receipts only. No private contents are emitted.
    with os.fdopen(os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600), "w") as f:
        json.dump(value, f, ensure_ascii=True, sort_keys=True)

def pin_value(c):
    p = Path(c["trusted_pin_source"])
    if c["trusted_pin_format"] == "sha256-text":
        v = p.read_text(encoding="ascii").strip()
    else:
        raw = json.loads(p.read_text(encoding="utf-8"))
        require(type(raw) is dict and raw.get("result") == "SUCCESS" and
                raw.get("mode") == "offline-controlled", "pin-source-format")
        v = raw.get("knowledge_manifest_sha256")
    require(isinstance(v, str) and HEX64.fullmatch(v), "pin-source-format")
    return v

def group_stop(p):
    # Stop only a process group created by this runner.
    if p is not None:
        with contextlib.suppress(ProcessLookupError):
            os.killpg(p.pid, signal.SIGTERM)
        try:
            p.wait(timeout=8)
        except subprocess.TimeoutExpired:
            with contextlib.suppress(ProcessLookupError):
                os.killpg(p.pid, signal.SIGKILL)
            p.wait(timeout=8)
        # Its immediate parent may exit before browser descendants have.
        with contextlib.suppress(ProcessLookupError):
            os.killpg(p.pid, signal.SIGKILL)

def child_run(command, cwd, env, logfile, timeout, pass_fds=()):
    p = None
    try:
        with logfile.open("xb") as log:
            p = subprocess.Popen(command, cwd=cwd, env=env, stdin=subprocess.DEVNULL,
                                 stdout=log, stderr=subprocess.STDOUT,
                                 start_new_session=True, pass_fds=pass_fds)
            return p.wait(timeout=timeout)
    finally:
        group_stop(p)

def capture(command, cwd, env):
    return subprocess.check_output(command, cwd=cwd, env=env, text=True,
                                   stderr=subprocess.DEVNULL, timeout=60).strip()

def clone_public(c, r, env):
    code = r/"code"
    cmd = [c["git"], "-c", "protocol.file.allow=never", "clone", "--depth", "3",
           "--single-branch", "--branch", c["public_ref"], "--", OWNER_URL, str(code)]
    require(child_run(cmd, r, env, r/"clone.log", 180) == 0, "clone-official")
    require(child_run([c["git"], "checkout", "--detach", c["public_sha"]], code, env,
                      r/"checkout.log", 60) == 0, "checkout-sha")
    require(capture([c["git"], "remote", "get-url", "origin"], code, env) == OWNER_URL,
            "checkout-origin")
    require(capture([c["git"], "rev-parse", "HEAD"], code, env) == c["public_sha"],
            "checkout-sha")
    require(capture([c["git"], "rev-parse", "HEAD^{tree}"], code, env) == c["public_tree"],
            "checkout-tree")
    require(capture([c["git"], "status", "--porcelain", "--untracked-files=all"], code, env) == "",
            "checkout-clean")
    return code

def verify_network_namespace(c, r, env):
    require(set(n for _, n in socket.if_nameindex()) == {"lo"}, "network-not-isolated")
    require(child_run([c["ip"], "link", "set", "lo", "up"], r, env,
                      r/"net-loopback.log", 10) == 0, "network-loopback")
    require(set(n for _, n in socket.if_nameindex()) == {"lo"}, "network-not-isolated")
    route = capture([c["ip"], "-4", "route", "show", "default"], r, env)
    route6 = capture([c["ip"], "-6", "route", "show", "default"], r, env)
    require(route == "" and route6 == "", "network-default-route")
    # Bind and close the reserved test ports before creating services.
    for port in (c["api_port"], c["web_port"]):
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
            sock.bind(("127.0.0.1", port))

def safe_receipt(value):
    """Only accept the exact hardened v2 schema and full fixed assertion set."""
    required = {
        "schema", "success", "failed", "checks", "checkIds", "statuses", "aiStatuses",
        "aiFalse", "external", "blocked", "sockets", "pageErrors", "allowedPosts",
        "positiveAttempts", "refusalAttempts",
    }
    require(type(value) is dict and set(value) == required and
            value.get("schema") == "tianji-zero-context-v2", "browser-receipt-schema")
    ids = value.get("checkIds")
    require(type(ids) is list and all(type(i) is str and i in CHECK_IDS for i in ids) and
            len(ids) == len(set(ids)) and set(ids) == CHECK_IDS and
            type(value.get("checks")) is int and value.get("checks") == len(CHECK_IDS), "browser-receipt-checks")
    require(value.get("success") is True and value.get("failed") is None, "browser-assertions")
    require(value.get("statuses") == [200, 200] and value.get("aiStatuses") == [200, 200] and
            type(value.get("aiFalse")) is list and len(value["aiFalse"]) == 2 and
            all(v is True for v in value["aiFalse"]), "browser-receipt-status")
    require(all(type(value[k]) is int and value[k] == 0 for k in
                ("external", "blocked", "sockets", "pageErrors", "refusalAttempts")),
            "browser-receipt-isolation")
    require(type(value["allowedPosts"]) is int and value["allowedPosts"] == 2 and
            type(value["positiveAttempts"]) is int and value["positiveAttempts"] == 2,
            "browser-receipt-posts")
    # Construct a new whitelist object rather than print browser data verbatim.
    return {k: value[k] for k in ("checks", "statuses", "aiStatuses", "aiFalse",
        "external", "blocked", "sockets", "pageErrors", "allowedPosts",
        "positiveAttempts", "refusalAttempts")}

def wait_http(port, endpoint, p, timeout=45, body=False):
    deadline = time.monotonic()+timeout
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}), NoRedirect())
    url = f"http://127.0.0.1:{port}{endpoint}"
    while time.monotonic() < deadline:
        require(p.poll() is None, "service-exited")
        try:
            with opener.open(url, timeout=3) as resp:
                if resp.status == 200:
                    return json.loads(resp.read(65536)) if body else True
        except Exception:
            time.sleep(.25)
    raise Rejected("service-health")

class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None

def launch(command, cwd, env, logfile):
    with logfile.open("xb") as log:
        return subprocess.Popen(command, cwd=cwd, env=env, stdin=subprocess.DEVNULL,
                                stdout=log, stderr=subprocess.STDOUT, start_new_session=True)

def listening_free(c):
    # Independent bind proof only inside the isolated network namespace.
    for port in (c["api_port"], c["web_port"]):
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
            sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
            try:
                sock.bind(("127.0.0.1", port))
            except OSError:
                return False
    return True

def copy_cache(src, dst):
    # Do not let build write into the pre-existing dependency cache.
    shutil.copytree(src, dst, symlinks=True)
    for p in dst.rglob("*"):
        if p.is_symlink():
            try:
                resolved = p.resolve(strict=True)
            except OSError:
                raise Rejected("node-cache-link") from None
            require(resolved.is_relative_to(dst), "node-cache-link")

def _serve_source(port, counter):
    # Runs only on protected assembled backend in child namespace.
    return f"""import os,socket,uvicorn
from pathlib import Path
counter=Path({str(counter)!r})
class ForbiddenProvider:
    async def explain(self, *args, **kwargs):
        with counter.open('a', encoding='ascii') as f: f.write('1\\n')
        raise RuntimeError('provider forbidden')
original=socket.socket.connect
def local_only(sock,address):
    if isinstance(address,tuple) and address[0] not in ('127.0.0.1','::1','localhost'):
        raise RuntimeError('non-loopback forbidden')
    return original(sock,address)
socket.socket.connect=local_only
from tianji_kb.api import create_app
app=create_app(provider=ForbiddenProvider())
uvicorn.run(app,host='127.0.0.1',port={port},access_log=False)
"""

def offline_child(c, r, fd, parent_netns):
    result = {"tool": TOOL_VERSION, "success": False, "stage": "network-isolation",
              "public_sha": c["public_sha"], "public_tree": c["public_tree"],
              "network_isolated": False, "pin_match": False, "runtime_ready": False,
              "backend_http200": False, "frontend_http200": False,
              "ai_disabled_before": False, "ai_disabled_after": False,
              "provider_calls": None, "listeners_free": False, "browser": None}
    backend_proc = frontend_proc = None
    env = clean_env(c, r/"home", r/"tmp")
    try:
        lock_valid(fd, c)
        require(os.getpid() == 1 and str(os.readlink("/proc/self/ns/net")) != parent_netns, "network-namespace")
        verify_network_namespace(c, r, env)
        result["network_isolated"] = True
        code, backend, web = r/"code", r/"backend", r/"web"
        result["stage"] = "snapshot-verification"
        # Import exact public checkout helper only after independently verifying clone.
        sys.path.insert(0, str(code))
        from scripts import accept_offline
        from scripts.assemble_private_backend import assemble_private_backend
        with (r/"official-prep.log").open("x", encoding="utf-8") as log, \
                contextlib.redirect_stdout(log), contextlib.redirect_stderr(log):
            accept_offline._assert_public_checkout(code, c["public_sha"])
            pin = pin_value(c)
            snapshot = Path(c["snapshot"])
            manifest = accept_offline._verify_snapshot(snapshot, pin)
            details = assemble_private_backend(code, snapshot, backend)
            require(details["knowledge_files"] == manifest["file_count"], "snapshot-assembly")
        result["pin_match"] = True
        result["stage"] = "runtime-build"
        env["PYTHONPATH"] = os.pathsep.join((str(backend/"src"), str(backend/"tests")))
        env["TIANJI_AI_AUTHORIZATION_PATH"] = str(r/"no-ai-authority.json")
        env["TIANJI_ADMIN_DB_PATH"] = str(r/"admin-isolated.sqlite")
        for i, args in enumerate((
            ["scripts/validate_kb.py"], ["scripts/validate_knowledge.py"],
            ["scripts/build_production_runtime.py"], ["scripts/validate_phase2.py"],
            ["scripts/build_product_coverage.py"], ["scripts/build_product_coverage.py","--check"],
        )):
            require(child_run([c["python"], *args], backend, env, r/f"prep-{i}.log", 180) == 0,
                    "runtime-build")
        result["runtime_ready"] = True

        result["stage"] = "frontend-build"
        src_web=code/"web/visual-prototype"
        require(hash_file(Path(c["node_cache_lockfile"])) == hash_file(src_web/"package-lock.json"),
                "node-cache-lockfile")
        shutil.copytree(src_web, web, ignore=shutil.ignore_patterns("node_modules","dist","test-results"))
        copy_cache(Path(c["node_modules_cache"]), web/"node_modules")
        vite=web/"vite.config.ts"
        original=vite.read_text(encoding="utf-8")
        require(original.count("127.0.0.1:8000")==2, "frontend-proxy-contract")
        vite.write_text(original.replace("127.0.0.1:8000", f"127.0.0.1:{c['api_port']}"), encoding="utf-8")
        script=web/"zero-context-hardened-v2.mjs"
        shutil.copyfile(c["browser_script"], script)
        require(hash_file(script) == BROWSER_SHA, "browser-sha")
        require(child_run([c["npm"], "run", "build"], web, env, r/"frontend-build.log", 300) == 0,
                "frontend-build")

        result["stage"] = "backend-health"
        counter=r/"provider-calls.log"
        with counter.open("x", encoding="ascii"):
            pass
        server=r/"serve.py"
        server.write_text(_serve_source(c["api_port"], counter), encoding="utf-8")
        backend_proc=launch([c["python"], str(server)], backend, env, r/"backend.log")
        result["backend_http200"] = bool(wait_http(c["api_port"], "/health", backend_proc))
        ai=wait_http(c["api_port"], "/api/v1/ai/status", backend_proc, body=True)
        require(ai.get("ai_enabled") is False, "ai-enabled-before")
        result["ai_disabled_before"] = True

        result["stage"] = "frontend-health"
        frontend_proc=launch([c["node"], str(web/"node_modules/vite/bin/vite.js"), "preview",
             "--host", "127.0.0.1", "--port", str(c["web_port"]), "--strictPort"],
            web, env, r/"frontend.log")
        result["frontend_http200"] = bool(wait_http(c["web_port"], "/", frontend_proc))
        result["stage"] = "browser-run"
        out=r/"browser-receipt"
        browser_env=dict(env, TIANJI_ZERO_BASE_URL=f"http://127.0.0.1:{c['web_port']}",
                         TIANJI_ZERO_OUTPUT_DIR=str(out), PROTOTYPE_CHROMIUM=c["chromium"])
        rc=child_run([c["node"], str(script)], web, browser_env, r/"browser-private.log", 480)
        require(rc==0,"browser-run")
        result["browser"]=safe_receipt(json.loads((out/"summary.json").read_text(encoding="utf-8")))
        result["stage"] = "provider-verification"
        ai=wait_http(c["api_port"], "/api/v1/ai/status", backend_proc, body=True)
        require(ai.get("ai_enabled") is False, "ai-enabled-after")
        result["ai_disabled_after"] = True
        attempts=counter.read_text(encoding="ascii").splitlines()
        require(all(x=="1" for x in attempts), "provider-receipt")
        result["provider_calls"]=len(attempts)
        require(len(attempts)==0, "provider-called")
        # Reverify source held the independent pin throughout (writes only to staging).
        with (r/"snapshot-post.log").open("x", encoding="utf-8") as log, \
                contextlib.redirect_stdout(log), contextlib.redirect_stderr(log):
            accept_offline._verify_snapshot(snapshot, pin)
        result["stage"] = "success"
        result["success"] = True
    except Rejected as exc:
        result["stage"] = exc.stage
    except Exception:
        # No exception messages or raw private output ever leave trusted workdir.
        pass
    finally:
        try:
            group_stop(frontend_proc)
            group_stop(backend_proc)
            result["listeners_free"] = listening_free(c) if result["network_isolated"] else False
        except Exception:
            result["listeners_free"] = False
        if result["network_isolated"] and not result["listeners_free"]:
            result["success"]=False
            result["stage"]="service-cleanup"
        try:
            private_json(r/"runner-summary.json",result)
        except Exception:
            result["success"]=False
    return 0 if result["success"] else 1

def report(c=None, success=False, stage="config", **extra):
    result={"tool":TOOL_VERSION,"success":success,"stage":stage}
    if c:
        result.update(public_sha=c["public_sha"],public_tree=c["public_tree"])
    result.update(extra)
    print(json.dumps(result, sort_keys=True))

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("--config", type=Path, required=True)
    parser.add_argument("--check-config", action="store_true", help="read-only configuration checks")
    parser.add_argument("--offline-child", action="store_true", help=argparse.SUPPRESS)
    parser.add_argument("--run-dir", type=Path, help=argparse.SUPPRESS)
    parser.add_argument("--lock-fd", type=int, help=argparse.SUPPRESS)
    parser.add_argument("--parent-netns", help=argparse.SUPPRESS)
    ns=parser.parse_args()
    c=None; fd=None; stage="config"
    try:
        c=config(ns.config)
        if ns.check_config:
            report(c,True,"config-valid")
            return 0
        if ns.offline_child:
            require(ns.run_dir is not None and ns.lock_fd is not None and
                    ns.parent_netns is not None, "internal-arguments")
            r=ns.run_dir.resolve(strict=True)
            require(r.parent==Path(c["work_root"]) and r.name.startswith("trusted-retest-"),
                    "internal-run-dir")
            return offline_child(c,r,ns.lock_fd,ns.parent_netns)
        stage="lock"
        fd=acquire_lock(Path(c["accept_mutex"]))
        lock_valid(fd,c)
        stage="work-directory"
        r=Path(tempfile.mkdtemp(prefix="trusted-retest-",dir=c["work_root"]))
        r.chmod(0o700)
        for p in ("home","tmp"):
            (r/p).mkdir(mode=0o700)
        frozen=r/"controlled-config.json"
        private_json(frozen,c)
        env=clean_env(c,r/"home",r/"tmp")
        stage="official-clone"
        clone_public(c,r,env)
        stage="offline-namespace"
        parent_netns=os.readlink("/proc/self/ns/net")
        command=[c["unshare"],"--user","--map-root-user","--net","--pid","--fork","--kill-child","--mount-proc",
                 "--",c["python"],str(Path(__file__).resolve()),"--config",str(frozen),
                 "--offline-child","--run-dir",str(r),"--lock-fd",str(fd),
                 "--parent-netns",parent_netns]
        rc=child_run(command,r,env,r/"namespace-private.log",1500,pass_fds=(fd,))
        summary_path=r/"runner-summary.json"
        require(summary_path.is_file(), "offline-namespace")
        value=json.loads(summary_path.read_text(encoding="utf-8"))
        expected={"tool","success","stage","public_sha","public_tree","network_isolated",
            "pin_match","runtime_ready","backend_http200","frontend_http200",
            "ai_disabled_before","ai_disabled_after","provider_calls","listeners_free","browser"}
        require(type(value) is dict and set(value)==expected and value.get("tool")==TOOL_VERSION
                and value["public_sha"]==c["public_sha"] and value["public_tree"]==c["public_tree"],
                "runner-receipt")
        allowed_stages={"network-isolation","network-not-isolated","network-default-route",
            "network-loopback","network-namespace","snapshot-verification","snapshot-assembly",
            "pin-source-format","runtime-build","frontend-build","node-cache-lockfile",
            "node-cache-link","frontend-proxy-contract","browser-sha","backend-health",
            "frontend-health","service-exited","service-health","ai-enabled-before",
            "browser-run","browser-receipt-schema","browser-receipt-checks","browser-assertions",
            "browser-receipt-status","browser-receipt-isolation","browser-receipt-posts",
            "provider-verification","provider-receipt","provider-called","ai-enabled-after",
            "service-cleanup","success","lock-inode","lock-busy"}
        require(value["stage"] in allowed_stages, "runner-receipt-stage")
        for k in ("success","network_isolated","pin_match","runtime_ready","backend_http200",
                  "frontend_http200","ai_disabled_before","ai_disabled_after","listeners_free"):
            require(type(value[k]) is bool, "runner-receipt-type")
        require(value["provider_calls"] is None or (type(value["provider_calls"]) is int and value["provider_calls"] >= 0),
                "runner-receipt-type")
        if value["browser"] is not None:
            require(type(value["browser"]) is dict and set(value["browser"])==
                {"checks","statuses","aiStatuses","aiFalse","external","blocked",
                 "sockets","pageErrors","allowedPosts","positiveAttempts","refusalAttempts"},
                 "runner-receipt-browser")
            require(value["browser"]["checks"]==len(CHECK_IDS) and
                    value["browser"]["statuses"]==[200,200] and value["browser"]["aiStatuses"]==[200,200]
                    and type(value["browser"]["aiFalse"]) is list and len(value["browser"]["aiFalse"])==2 and
                    all(v is True for v in value["browser"]["aiFalse"]) and
                    all(type(value["browser"][k]) is int and value["browser"][k]==0 for k in
                        ("external","blocked","sockets","pageErrors","refusalAttempts")) and
                    type(value["browser"]["allowedPosts"]) is int and value["browser"]["allowedPosts"]==2 and
                    type(value["browser"]["positiveAttempts"]) is int and value["browser"]["positiveAttempts"]==2,
                    "runner-receipt-browser")
        passed=(rc==0 and value["success"] is True and value["stage"]=="success" and
                all(value[k] is True for k in ("network_isolated","pin_match","runtime_ready",
                    "backend_http200","frontend_http200","ai_disabled_before",
                    "ai_disabled_after","listeners_free")) and
                value["provider_calls"]==0 and value["browser"] is not None)
        value["success"]=passed
        if not passed and value["stage"]=="success":
            value["stage"]="runner-receipt"
        print(json.dumps(value,sort_keys=True))
        return 0 if passed else 1
    except Rejected as exc:
        report(c,False,exc.stage)
        return 1
    except Exception:
        report(c,False,stage)
        return 1
    finally:
        if fd is not None:
            os.close(fd)

if __name__=="__main__":
    # Signals turn into exceptions so finally closes child groups and releases lock.
    def terminate(signum, frame):
        raise RuntimeError("interrupted")
    signal.signal(signal.SIGTERM,terminate)
    signal.signal(signal.SIGINT,terminate)
    raise SystemExit(main())
