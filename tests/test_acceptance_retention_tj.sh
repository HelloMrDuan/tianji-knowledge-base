#!/usr/bin/env bash
# Simulation tests for the acceptance-batch retention section (Scheme A)
# of scripts/deploy-agent-tj.sh.
#
# SIMULATION ONLY: df, du, rm, mountpoint and sleep are PATH stubs; no
# real acceptance batches are ever deleted (all cases use synthetic
# batches under a fresh fake tree). Passing here never counts as
# real-machine acceptance. Each case runs in a fresh subshell with a
# fresh fake tree and sources the agent (main() does not run on source,
# by the BASH_SOURCE guard).
set -uo pipefail

ROOT=$(cd "$(dirname "$0")/.." && pwd)
AGENT=$ROOT/scripts/deploy-agent-tj.sh
PASS=0
FAIL=0
FAILED_DIRS=""

# --- syntax gate (fails the harness outright) ---
bash -n "$AGENT" || { echo "FAIL: bash -n scripts/deploy-agent-tj.sh"; exit 1; }
echo "PASS: bash -n scripts/deploy-agent-tj.sh"
if command -v shellcheck >/dev/null 2>&1; then
  shellcheck -S warning "$AGENT" && echo "PASS: shellcheck scripts/deploy-agent-tj.sh"
else
  echo "SKIP: shellcheck not installed"
fi

write_stubs() { # $1 = stubbin dir; $2 = case dir
  local bin=$1 case_dir=$2
  cat > "$bin/df" <<'STUBEOF'
#!/usr/bin/env bash
# Free space in exact bytes: DF_DATA_BYTES overrides, else
# DF_DATA_BASE_GB + DF_DATA_PER_GB * (deletions so far), in GiB.
# -B1 prints exact bytes; -BG prints GiB rounded UP (as real df does);
# any other form prints a full table. Deletions are counted by the rm
# stub in $CASE_DIR/rm-count.
deleted=0
[ -f "$CASE_DIR/rm-count" ] && deleted=$(cat "$CASE_DIR/rm-count")
gib=1073741824
if [ -n "${DF_DATA_BYTES:-}" ]; then data_bytes=$DF_DATA_BYTES; else data_bytes=$(( (${DF_DATA_BASE_GB:-100} + ${DF_DATA_PER_GB:-0} * deleted) * gib )); fi
root_bytes=$(( ${DF_ROOT_GB:-100} * gib ))
data_gb=$(( (data_bytes + gib - 1) / gib ))
root_gb=$(( (root_bytes + gib - 1) / gib ))
case "$*" in
  *-B1*)
    last="${@: -1}"
    if [ "$last" = "/data" ]; then printf 'Avail\n%s\n' "$data_bytes"; else printf 'Avail\n%s\n' "$root_bytes"; fi
    ;;
  *--output=avail*)
    last="${@: -1}"
    if [ "$last" = "/data" ]; then printf 'Avail\n%sG\n' "$data_gb"; else printf 'Avail\n%sG\n' "$root_gb"; fi
    ;;
  *)
    printf 'Filesystem Size Used Avail Use%% Mounted on\n/dev/root 16G 5G %sG 38%% /\n/dev/vdb 20G 17G %sG 87%% /data\n' "$root_gb" "$data_gb"
    ;;
esac
STUBEOF
  cat > "$bin/du" <<'STUBEOF'
#!/usr/bin/env bash
# Deterministic size: every build/batch dir is 300MiB.
last="${@: -1}"
printf '314572800\t%s\n' "$last"
STUBEOF
  cat > "$bin/rm" <<'STUBEOF'
#!/usr/bin/env bash
# Counts rm -rf deletions under the managed roots (for the dynamic df
# stub); optionally sleeps first (RM_SLEEP) so the interruption test can
# kill a run mid-cleanup. Delegates to /bin/rm for the real removal.
# Non-recursive rm (the agent's trap cleanup) is delegated, never counted
# or logged.
has_r=0; path="${@: -1}"
for a in "$@"; do case "$a" in -r|-rf|-fr|-R) has_r=1;; esac; done
if [ "$has_r" = "1" ]; then
  [ -n "${RM_SLEEP:-}" ] && /bin/sleep "$RM_SLEEP"
  echo "rm $*" >> "$CASE_DIR/rm.log"
  case "$path" in
    "$CASE_DIR"/base/build/*|"$CASE_DIR"/accept-root/*)
      /bin/rm -rf -- "$path" 2>/dev/null
      rc=$?
      if [ "$rc" = "0" ]; then
        n=0; [ -f "$CASE_DIR/rm-count" ] && n=$(cat "$CASE_DIR/rm-count")
        echo $((n+1)) > "$CASE_DIR/rm-count"
      fi
      exit $rc
      ;;
  esac
fi
/bin/rm "$@" 2>/dev/null
exit $?
STUBEOF
  cat > "$bin/mountpoint" <<'STUBEOF'
#!/usr/bin/env bash
# Exit 0 iff the target's basename is $MOUNTPOINT_NAME.
[ -n "${MOUNTPOINT_NAME:-}" ] && [ "$(basename "${@: -1}")" = "$MOUNTPOINT_NAME" ]
STUBEOF
  cat > "$bin/curl" <<'STUBEOF'
#!/usr/bin/env bash
# GitHub commits-API stub for the remote-SHA existence check.
# CURL_GITHUB_API: ok (default, HTTP 200), 404, 422, fail (network
# error: prints 000, exits 7). Prints only the HTTP code, like
# curl -fsS -w '%{http_code}'.
url=""
for a in "$@"; do case "$a" in http*) url=$a;; esac; done
echo "curl $url" >> "$CASE_DIR/curl.log"
case "$url" in
  *api.github.com/repos/*/commits/*)
    case "${CURL_GITHUB_API:-ok}" in
      ok) printf '200'; exit 0 ;;
      404) printf '404'; exit 22 ;;
      422) printf '422'; exit 22 ;;
      fail) printf '000'; exit 7 ;;
      *) printf '200'; exit 0 ;;
    esac
    ;;
  *) exit 0 ;;
esac
STUBEOF
  cat > "$bin/sleep" <<'STUBEOF'
#!/usr/bin/env bash
exit 0
STUBEOF
  chmod +x "$bin"/*
}

# run_case NAME FUNCTION [VAR=VAL ...]: fresh fake tree, stub PATH first,
# source the agent, run the case function under set -e (a failed assertion
# aborts the subshell, which fails the case).
run_case() {
  local name=$1 fn=$2; shift 2
  local case_dir
  case_dir=$(mktemp -d)
  mkdir -p "$case_dir/stubbin" "$case_dir/cicd/channels" "$case_dir/cicd/state" \
    "$case_dir/cicd/env" "$case_dir/evid" "$case_dir/base/build" "$case_dir/accept-root"
  : > "$case_dir/rm.log"
  write_stubs "$case_dir/stubbin" "$case_dir"
  # NOTE: the case subshell must NOT be the condition of an `if`: bash
  # suppresses `set -e` inside an if-condition (even inside a subshell
  # there), so a failing mid-case assertion would not abort the case and
  # only the function's last command would decide the result. Run the
  # subshell as a plain statement and capture $? immediately instead.
  (
    export CASE_DIR="$case_dir"
    export PATH="$case_dir/stubbin:$PATH"
    export BASE="$case_dir/base" CICD="$case_dir/cicd" STATE="$case_dir/cicd/state"
    export EVID="$case_dir/evid" LOG="$case_dir/evid/deploys.log"
    export BUILD_RETENTION_ROOT="$case_dir/base/build" ACCEPT_ROOT="$case_dir/accept-root"
    export DF_DATA_BASE_GB=100 DF_DATA_PER_GB=0 DF_ROOT_GB=100
    for kv in "$@"; do export "$kv"; done
    source "$AGENT"
    set -e
    "$fn"
  )
  local rc=$?
  if [ "$rc" = "0" ]; then
    PASS=$((PASS+1)); echo "PASS: $name"; rm -rf "$case_dir"
  else
    FAIL=$((FAIL+1)); echo "FAIL: $name (case dir kept: $case_dir)"
    FAILED_DIRS="$FAILED_DIRS $case_dir"
  fi
}

SHA40() { # $1 = char -> 40 copies (a realistic 40-hex SHA stand-in)
  printf "$1%.0s" $(seq 1 40)
}

HEX64() { # $1 = char -> 64 copies (a 64-hex manifest-SHA stand-in)
  printf "$1%.0s" $(seq 1 64)
}

seed_state() { # $1 = current full sha
  local cur=$1
  echo "$cur" > "$STATE/tianji-prerelease.sha"
  echo "tianji-api:cicd-prerelease-${cur:0:8}" > "$STATE/tianji-prerelease.api-image"
  echo "ghcr.io/hellomrduan/tianji-web:$cur" > "$STATE/tianji-prerelease.web-image"
}

# make_batch NUMBER SHA_CHAR MTIME OUTCOME: synthetic acceptance batch
# tj-accept-repro<NUMBER> with an accept log carrying an embedded result
# JSON (public_sha + knowledge_manifest_sha256) and the terminal line
# for SUCCESS/FAILED (none for INCOMPLETE), plus a diagnostics file and
# a code/ checkout (not a git repo unless the case makes it one).
make_batch() {
  local num=$1 ch=$2 mtime=$3 outcome=$4
  local sha short manifest d
  sha=$(SHA40 "$ch")
  short=${sha:0:7}
  manifest=$(HEX64 e)
  d="$ACCEPT_ROOT/tj-accept-repro$num"
  mkdir -p "$d/code"
  echo "code payload" > "$d/code/app.py"
  {
    echo "acceptance run for $sha"
    printf '{"public_sha": "%s", "knowledge_manifest_sha256": "%s", "result": "%s", "test_reports": []}\n' "$sha" "$manifest" "$outcome"
    case "$outcome" in
      SUCCESS) echo "OFFLINE ACCEPTANCE SUCCESSFUL" ;;
      FAILED) echo "OFFLINE ACCEPTANCE FAILED" ;;
    esac
  } > "$d/accept-$short.log"
  echo "diagnostics for repro$num" > "$d/diagnostics.txt"
  touch -d "$mtime" "$d/accept-$short.log" "$d/diagnostics.txt"
}

# verify_archive DIR: independent re-verification of an archive produced
# by acceptance_archive_batch -- manifest JSON parses, file_count
# matches, every listed file exists with the recorded size+SHA256, and
# no extra files are present besides the manifest.
verify_archive() {
  python3 - "$1" <<'PYEOF'
import json, hashlib, os, sys
ad = sys.argv[1]
m = json.load(open(os.path.join(ad, "archive-manifest.json")))
assert m["file_count"] == len(m["files"]), "file_count mismatch"
names = set()
for f in m["files"]:
    p = os.path.join(ad, f["name"])
    assert os.path.isfile(p), "missing " + f["name"]
    h = hashlib.sha256(open(p, "rb").read()).hexdigest()
    assert h == f["sha256"], "sha256 mismatch " + f["name"]
    assert os.path.getsize(p) == f["size"], "size mismatch " + f["name"]
    names.add(f["name"])
actual = set()
for root, dirs, files in os.walk(ad):
    for fn in files:
        rel = os.path.relpath(os.path.join(root, fn), ad)
        if rel != "archive-manifest.json":
            actual.add(rel)
assert actual == names, "extra/missing files: %s vs %s" % (actual, names)
PYEOF
}

case_acceptance_markers() {
  local m missing=0
  for m in acceptance_batch_outcome acceptance_batch_sha \
    acceptance_batch_completed_at acceptance_manifest_sha \
    acceptance_code_dirty acceptance_code_unpushed acceptance_is_protected \
    acceptance_remote_sha_exists acceptance_evidence_files \
    acceptance_result_json_archive_name \
    acceptance_archive_batch acceptance_archive_body acceptance_archive_commit \
    acceptance_archive_verify acceptance_verify_before_delete \
    acceptance_sweep_stale_tmp acceptance_delete_batch \
    acceptance_completed_batches prune_acceptance_post prune_acceptance_for_space \
    ACCEPT_KEEP_COMPLETED ACCEPT_ARCHIVE_ROOT RETENTION_WARN_GB RETENTION_DRY_RUN; do
    grep -q "$m" "$AGENT" || { echo "missing marker: $m"; missing=1; }
  done
  [ "$missing" = "0" ]
}

# Keep the newest 3 completed batches by completion time (accept-log
# mtime), not by repro number: repro37 is FAILED and older than repro36
# by time, so it is deleted while the lower-numbered repro36 is kept.
case_post_keeps_newest_three() {
  seed_state "$(SHA40 c)"
  make_batch 35 a "2026-12-01 10:00:00" SUCCESS
  make_batch 36 b "2026-12-05 10:00:00" SUCCESS
  make_batch 37 d "2026-12-02 10:00:00" FAILED
  make_batch 38 e "2026-12-04 10:00:00" SUCCESS
  make_batch 39 f "2026-12-03 10:00:00" SUCCESS
  prune_acceptance_post
  [ -d "$ACCEPT_ROOT/tj-accept-repro36" ]
  [ -d "$ACCEPT_ROOT/tj-accept-repro38" ]
  [ -d "$ACCEPT_ROOT/tj-accept-repro39" ]
  [ ! -d "$ACCEPT_ROOT/tj-accept-repro35" ]
  [ ! -d "$ACCEPT_ROOT/tj-accept-repro37" ]
  # Deleted batches were archived first.
  [ -d "$EVID/acceptance-archive/tj-accept-repro35" ]
  [ -d "$EVID/acceptance-archive/tj-accept-repro37" ]
  grep -q 'RETENTION_ACCEPTANCE' "$LOG"
  grep -q 'RETENTION_ARCHIVED' "$LOG"
}

# The archive of a deleted batch verifies independently (manifest JSON,
# file_count, per-file size+SHA256, no extra files), and the matching
# $EVID acceptance JSON is included in the archive.
case_archive_integrity() {
  local sha
  seed_state "$(SHA40 c)"
  make_batch 35 a "2026-12-01 10:00:00" SUCCESS
  make_batch 36 b "2026-12-02 10:00:00" SUCCESS
  make_batch 37 d "2026-12-03 10:00:00" SUCCESS
  make_batch 38 e "2026-12-04 10:00:00" SUCCESS
  sha=$(SHA40 a)
  printf '{"public_sha": "%s", "result": "SUCCESS"}\n' "$sha" \
    > "$EVID/acceptance-${sha:0:8}.json"
  prune_acceptance_post
  [ ! -d "$ACCEPT_ROOT/tj-accept-repro35" ]
  verify_archive "$EVID/acceptance-archive/tj-accept-repro35"
  [ -f "$EVID/acceptance-archive/tj-accept-repro35/acceptance-${sha:0:8}.json" ]
  python3 -c "import json; m=json.load(open('$EVID/acceptance-archive/tj-accept-repro35/archive-manifest.json')); assert m['batch']=='tj-accept-repro35' and m['public_sha']=='$sha' and m['outcome']=='SUCCESS' and m['result_json']=='acceptance-${sha:0:8}.json', m"
}

# An incomplete batch is never listed as completed, so it survives even
# when there are more than 3 completed batches; the oldest completed
# batch is still deleted.
case_incomplete_protected() {
  seed_state "$(SHA40 c)"
  make_batch 35 a "2026-12-01 10:00:00" SUCCESS
  make_batch 36 b "2026-12-02 10:00:00" INCOMPLETE
  make_batch 37 d "2026-12-03 10:00:00" SUCCESS
  make_batch 38 e "2026-12-04 10:00:00" SUCCESS
  make_batch 39 f "2026-12-05 10:00:00" SUCCESS
  prune_acceptance_post
  [ -d "$ACCEPT_ROOT/tj-accept-repro36" ]
  [ ! -d "$EVID/acceptance-archive/tj-accept-repro36" ]
  [ ! -d "$ACCEPT_ROOT/tj-accept-repro35" ]
  [ -d "$ACCEPT_ROOT/tj-accept-repro37" ]
  [ -d "$ACCEPT_ROOT/tj-accept-repro38" ]
  [ -d "$ACCEPT_ROOT/tj-accept-repro39" ]
}

# A batch whose SHA is the current deployed SHA is kept beyond the
# keep-count (protection beats the count).
case_production_sha_protected() {
  seed_state "$(SHA40 c)"
  make_batch 35 c "2026-12-01 10:00:00" SUCCESS
  make_batch 36 a "2026-12-02 10:00:00" SUCCESS
  make_batch 37 b "2026-12-03 10:00:00" SUCCESS
  make_batch 38 d "2026-12-04 10:00:00" SUCCESS
  prune_acceptance_post
  [ -d "$ACCEPT_ROOT/tj-accept-repro35" ]
  [ -d "$ACCEPT_ROOT/tj-accept-repro36" ]
  [ -d "$ACCEPT_ROOT/tj-accept-repro37" ]
  [ -d "$ACCEPT_ROOT/tj-accept-repro38" ]
  [ ! -d "$EVID/acceptance-archive/tj-accept-repro35" ]
  grep -q 'protected batch' "$LOG"
}

# A batch with a dirty code/ checkout is kept beyond the keep-count.
case_dirty_checkout_refused() {
  seed_state "$(SHA40 c)"
  make_batch 35 a "2026-12-01 10:00:00" SUCCESS
  make_batch 36 b "2026-12-02 10:00:00" SUCCESS
  make_batch 37 d "2026-12-03 10:00:00" SUCCESS
  make_batch 38 e "2026-12-04 10:00:00" SUCCESS
  git init -q "$ACCEPT_ROOT/tj-accept-repro35/code" >/dev/null 2>&1
  prune_acceptance_post
  [ -d "$ACCEPT_ROOT/tj-accept-repro35" ]
  [ -d "$ACCEPT_ROOT/tj-accept-repro36" ]
  [ -d "$ACCEPT_ROOT/tj-accept-repro37" ]
  [ -d "$ACCEPT_ROOT/tj-accept-repro38" ]
  [ ! -d "$EVID/acceptance-archive/tj-accept-repro35" ]
  grep -q 'protected batch' "$LOG"
}

# When the archive cannot be created, the batch is left intact and the
# failure is logged (a blocking file at the archive path makes mkdir fail).
case_archive_failure_refuses_deletion() {
  seed_state "$(SHA40 c)"
  make_batch 35 a "2026-12-01 10:00:00" SUCCESS
  make_batch 36 b "2026-12-02 10:00:00" SUCCESS
  make_batch 37 d "2026-12-03 10:00:00" SUCCESS
  make_batch 38 e "2026-12-04 10:00:00" SUCCESS
  mkdir -p "$EVID/acceptance-archive"
  echo blocker > "$EVID/acceptance-archive/tj-accept-repro35"
  prune_acceptance_post
  [ -d "$ACCEPT_ROOT/tj-accept-repro35" ]
  grep -q 'RETENTION_ARCHIVE_FAILED' "$LOG"
  grep -q 'archive not verified' "$LOG"
}

# While an acceptance run holds the unified mutex, the prune logs
# RETENTION_SKIPPED and deletes nothing. The mutex -- not a
# process-list scan -- is the mutual-exclusion mechanism (review fix 2).
case_acceptance_lock_blocks_prune() {
  local holder
  seed_state "$(SHA40 c)"
  make_batch 35 a "2026-12-01 10:00:00" SUCCESS
  make_batch 36 b "2026-12-02 10:00:00" SUCCESS
  make_batch 37 d "2026-12-03 10:00:00" SUCCESS
  make_batch 38 e "2026-12-04 10:00:00" SUCCESS
  # Hold the unified mutex in a background process, as a standalone
  # offline_accept would.
  ( exec 9>"$CICD/retention.lock"; flock 9; /bin/sleep 30 ) &
  holder=$!
  trap 'kill $holder 2>/dev/null || true' EXIT
  /bin/sleep 0.3
  prune_acceptance_post
  [ -d "$ACCEPT_ROOT/tj-accept-repro35" ]
  [ -d "$ACCEPT_ROOT/tj-accept-repro36" ]
  [ -d "$ACCEPT_ROOT/tj-accept-repro37" ]
  [ -d "$ACCEPT_ROOT/tj-accept-repro38" ]
  grep -q 'RETENTION_SKIPPED' "$LOG"
  ! grep -q 'RETENTION_ACCEPTANCE"' "$LOG"
  kill "$holder" 2>/dev/null || true
  trap - EXIT
}

# Build and acceptance prunes share one retention lock: while the lock
# is held elsewhere, the acceptance prune logs RETENTION_SKIPPED and
# deletes nothing.
case_shared_lock_mutex() {
  seed_state "$(SHA40 c)"
  make_batch 35 a "2026-12-01 10:00:00" SUCCESS
  make_batch 36 b "2026-12-02 10:00:00" SUCCESS
  make_batch 37 d "2026-12-03 10:00:00" SUCCESS
  make_batch 38 e "2026-12-04 10:00:00" SUCCESS
  exec 9>"$CICD/retention.lock"
  flock -n 9 || return 1
  prune_acceptance_post
  exec 9>&-
  [ -d "$ACCEPT_ROOT/tj-accept-repro35" ]
  [ -d "$ACCEPT_ROOT/tj-accept-repro36" ]
  [ -d "$ACCEPT_ROOT/tj-accept-repro37" ]
  [ -d "$ACCEPT_ROOT/tj-accept-repro38" ]
  grep -q 'RETENTION_SKIPPED' "$LOG"
  ! grep -q 'RETENTION_ACCEPTANCE"' "$LOG"
}

# Dry-run: no archive is created, nothing is deleted, and the dry-run
# log line records what would have been removed.
case_dry_run() {
  seed_state "$(SHA40 c)"
  make_batch 35 a "2026-12-01 10:00:00" SUCCESS
  make_batch 36 b "2026-12-02 10:00:00" SUCCESS
  make_batch 37 d "2026-12-03 10:00:00" SUCCESS
  make_batch 38 e "2026-12-04 10:00:00" SUCCESS
  RETENTION_DRY_RUN=1 prune_acceptance_post
  [ -d "$ACCEPT_ROOT/tj-accept-repro35" ]
  [ -d "$ACCEPT_ROOT/tj-accept-repro36" ]
  [ -d "$ACCEPT_ROOT/tj-accept-repro37" ]
  [ -d "$ACCEPT_ROOT/tj-accept-repro38" ]
  [ ! -d "$EVID/acceptance-archive/tj-accept-repro35" ]
  grep -q 'RETENTION_ACCEPTANCE_DRY_RUN' "$LOG"
  ! grep -q '"result": "RETENTION_ACCEPTANCE"' "$LOG"
  [ ! -s "$CASE_DIR/rm.log" ]
}

# Space mode: starting at 3GB free (1GB per deletion), the oldest
# completed batch beyond the keep-count is archived+deleted until 5GB,
# then the prune stops with the 3 newest batches intact.
case_space_deletes_oldest_beyond_keep() {
  seed_state "$(SHA40 c)"
  make_batch 35 a "2026-12-01 10:00:00" SUCCESS
  make_batch 36 b "2026-12-02 10:00:00" SUCCESS
  make_batch 37 d "2026-12-03 10:00:00" SUCCESS
  make_batch 38 e "2026-12-04 10:00:00" SUCCESS
  make_batch 39 f "2026-12-05 10:00:00" SUCCESS
  prune_acceptance_for_space
  [ -d "$ACCEPT_ROOT/tj-accept-repro37" ]
  [ -d "$ACCEPT_ROOT/tj-accept-repro38" ]
  [ -d "$ACCEPT_ROOT/tj-accept-repro39" ]
  [ ! -d "$ACCEPT_ROOT/tj-accept-repro35" ]
  [ ! -d "$ACCEPT_ROOT/tj-accept-repro36" ]
  [ -d "$EVID/acceptance-archive/tj-accept-repro35" ]
  [ -d "$EVID/acceptance-archive/tj-accept-repro36" ]
  [ "$(cat "$CASE_DIR/rm-count" 2>/dev/null || echo 0)" = "2" ]
}

# Direct delete-batch test: a symlinked batch dir is refused and the
# link target survives.
case_delete_batch_refuses_symlink() {
  mkdir -p "$CASE_DIR/sentinel"; echo keep > "$CASE_DIR/sentinel/keep.txt"
  ln -s "$CASE_DIR/sentinel" "$ACCEPT_ROOT/tj-accept-repro35"
  acceptance_delete_batch "$ACCEPT_ROOT/tj-accept-repro35" || true
  [ -L "$ACCEPT_ROOT/tj-accept-repro35" ]
  [ -f "$CASE_DIR/sentinel/keep.txt" ]
  grep -q 'refused symlink' "$LOG"
}

# Direct delete-batch test: a mount-point batch dir is refused and
# survives (the mountpoint stub reports MOUNTPOINT_NAME as mounted).
case_delete_batch_refuses_mountpoint() {
  seed_state "$(SHA40 c)"
  make_batch 35 a "2026-12-01 10:00:00" SUCCESS
  acceptance_delete_batch "$ACCEPT_ROOT/tj-accept-repro35" || true
  [ -d "$ACCEPT_ROOT/tj-accept-repro35" ]
  grep -q 'refused mount point' "$LOG"
}

# Kill a process and all of its descendants (a plain kill leaves the
# cleanup's pipeline subshell and the rm stub alive as orphans, which
# would keep deleting after the case dir -- and its PATH stubs -- are
# torn down).
kill_tree() {
  local pid=$1 child
  for child in $(pgrep -P "$pid" 2>/dev/null); do kill_tree "$child"; done
  kill -TERM "$pid" 2>/dev/null || true
}

# After killing a prune mid-run, a descendant spawned after kill_tree's
# pgrep snapshot can outlive the prune shell while still holding the
# lock fd (inherited): the enumeration phase forks a readlink per fd, so
# a new one spawns every few ms and no snapshot can cover it. The
# re-run's non-blocking flock would then skip immediately
# (RETENTION_SKIPPED) and the case would flake. Wait (bounded) for the
# lock to free before re-running; a lock that never frees is a real leak
# and fails the case instead of hanging. $1 = max seconds (default 5).
wait_lock_free() {
  local max_s=${1:-5} i=0
  local tries=$(( max_s * 10 ))
  while [ "$i" -lt "$tries" ]; do
    if ( exec 9>"$CICD/retention.lock"; flock -n 9 ); then return 0; fi
    /bin/sleep 0.1
    i=$((i+1))
  done
  return 1
}

# A pre-existing archive that verifies against the live sources is
# reused, not rewritten or deleted (review fix 1).
case_existing_archive_reused() {
  local manifest_before
  seed_state "$(SHA40 c)"
  make_batch 35 a "2026-12-01 10:00:00" SUCCESS
  make_batch 36 b "2026-12-02 10:00:00" SUCCESS
  make_batch 37 d "2026-12-03 10:00:00" SUCCESS
  make_batch 38 e "2026-12-04 10:00:00" SUCCESS
  acceptance_archive_batch "$ACCEPT_ROOT/tj-accept-repro35"
  manifest_before=$(sha256sum "$EVID/acceptance-archive/tj-accept-repro35/archive-manifest.json" | awk '{print $1}')
  [ -n "$manifest_before" ]
  prune_acceptance_post
  [ ! -d "$ACCEPT_ROOT/tj-accept-repro35" ]
  [ "$(sha256sum "$EVID/acceptance-archive/tj-accept-repro35/archive-manifest.json" | awk '{print $1}')" = "$manifest_before" ]
  verify_archive "$EVID/acceptance-archive/tj-accept-repro35"
  grep -q 'RETENTION_ARCHIVE_REUSED' "$LOG"
}

# A pre-existing archive that no longer matches the live sources is
# left untouched and the batch is kept (review fix 1).
case_existing_archive_mismatch_refuses() {
  local manifest_before
  seed_state "$(SHA40 c)"
  make_batch 35 a "2026-12-01 10:00:00" SUCCESS
  make_batch 36 b "2026-12-02 10:00:00" SUCCESS
  make_batch 37 d "2026-12-03 10:00:00" SUCCESS
  make_batch 38 e "2026-12-04 10:00:00" SUCCESS
  acceptance_archive_batch "$ACCEPT_ROOT/tj-accept-repro35"
  manifest_before=$(sha256sum "$EVID/acceptance-archive/tj-accept-repro35/archive-manifest.json" | awk '{print $1}')
  echo "tampered" >> "$ACCEPT_ROOT/tj-accept-repro35/diagnostics.txt"
  prune_acceptance_post
  [ -d "$ACCEPT_ROOT/tj-accept-repro35" ]
  # TJ-031.47: mismatched archive is quarantined (renamed, manifest
  # byte-identical), diff detail logged, live batch retained.
  q=$(ls -d "$EVID/acceptance-archive/.quarantine/tj-accept-repro35"-* 2>/dev/null | head -1)
  [ -n "$q" ]
  [ "$(sha256sum "$q/archive-manifest.json" | awk '{print $1}')" = "$manifest_before" ]
  [ -f "$q.json" ]
  [ -z "$(find "$EVID/acceptance-archive" -maxdepth 1 -type d -name '.tmp-*' 2>/dev/null)" ]
  grep -q 'does not match live sources' "$LOG"
  grep -q 'changed=1' "$LOG"
  grep -q 'RETENTION_QUARANTINED' "$LOG"
}

# An archive failure removes only the temp dir it created: a
# pre-existing archive survives byte-for-byte and the batch is kept.
case_archive_failure_cleans_only_tmp() {
  local manifest_before
  seed_state "$(SHA40 c)"
  make_batch 35 a "2026-12-01 10:00:00" SUCCESS
  make_batch 36 b "2026-12-02 10:00:00" SUCCESS
  make_batch 37 d "2026-12-03 10:00:00" SUCCESS
  make_batch 38 e "2026-12-04 10:00:00" SUCCESS
  acceptance_archive_batch "$ACCEPT_ROOT/tj-accept-repro35"
  manifest_before=$(sha256sum "$EVID/acceptance-archive/tj-accept-repro35/archive-manifest.json" | awk '{print $1}')
  # Replace an evidence file with a symlink: the archive must fail
  # rather than silently archive an incomplete set.
  rm "$ACCEPT_ROOT/tj-accept-repro35/diagnostics.txt"
  ln -s /etc/hostname "$ACCEPT_ROOT/tj-accept-repro35/diagnostics.txt"
  prune_acceptance_post
  [ -d "$ACCEPT_ROOT/tj-accept-repro35" ]
  [ "$(sha256sum "$EVID/acceptance-archive/tj-accept-repro35/archive-manifest.json" | awk '{print $1}')" = "$manifest_before" ]
  [ -z "$(find "$EVID/acceptance-archive" -maxdepth 1 -type d -name '.tmp-*' 2>/dev/null)" ]
  grep -q 'RETENTION_ARCHIVE_FAILED' "$LOG"
  grep -q 'archive not verified' "$LOG"
}

# The Python acceptance mutex: acquisition fails while another process
# holds the lock, succeeds when free, and is skipped when the ancestor
# token is set (review fix 2).
case_python_mutex() {
  local lockf="$CICD/retention.lock" py holder
  py=$(command -v python3)
  # Held elsewhere -> acquisition fails (short timeout so the test is fast).
  ( exec 9>"$lockf"; flock 9; /bin/sleep 10 ) &
  holder=$!
  /bin/sleep 0.3
  # NOTE: a bare "! python ..." would be vacuous here -- bash suppresses
  # set -e for a negated command -- so assert via if/return.
  if "$py" -c "
import sys; sys.path.insert(0, '$ROOT')
from scripts.accept_offline import acquire_tianji_mutex
sys.exit(0 if acquire_tianji_mutex('$lockf', timeout_s=2) else 1)
"; then echo "mutex acquired while held" >&2; return 1; fi
  kill "$holder" 2>/dev/null || true
  wait "$holder" 2>/dev/null || true
  # Free -> acquisition succeeds and releases.
  "$py" -c "
import sys; sys.path.insert(0, '$ROOT')
from scripts.accept_offline import acquire_tianji_mutex, release_tianji_mutex
assert acquire_tianji_mutex('$lockf', timeout_s=2)
release_tianji_mutex()
"
  # Ancestor token set -> acquisition is skipped even for a bogus path.
  TIANJI_MUTEX_HELD=1 "$py" -c "
import sys; sys.path.insert(0, '$ROOT')
from scripts.accept_offline import acquire_tianji_mutex
assert acquire_tianji_mutex('/nonexistent-dir-xyz/lock', timeout_s=1)
"
}

# A batch containing a nested mount point is never archived or deleted.
case_nested_mountpoint_refused() {
  local cur
  cur=$(SHA40 c)
  seed_state "$cur"
  make_batch 35 a "2026-12-01 10:00:00" SUCCESS
  make_batch 36 b "2026-12-02 10:00:00" SUCCESS
  make_batch 37 d "2026-12-03 10:00:00" SUCCESS
  make_batch 38 e "2026-12-04 10:00:00" SUCCESS
  mkdir -p "$ACCEPT_ROOT/tj-accept-repro35/sub"
  printf 'tmpfs %s/sub tmpfs rw 0 0\n' "$ACCEPT_ROOT/tj-accept-repro35" > "$CASE_DIR/mounts"
  export RETENTION_MOUNTS_FILE="$CASE_DIR/mounts"
  acceptance_delete_batch "$ACCEPT_ROOT/tj-accept-repro35" || true
  [ -d "$ACCEPT_ROOT/tj-accept-repro35" ]
  grep -q 'refused nested mount point' "$LOG"
  ! [ -d "$EVID/acceptance-archive/tj-accept-repro35" ]
}

# A batch for the previous deployed SHA is kept beyond the keep-count.
case_previous_production_batch_protected() {
  local cur prev
  cur=$(SHA40 c); prev=$(SHA40 b)
  seed_state "$cur"
  echo "$prev" > "$STATE/tianji-prerelease.prev-sha"
  echo "tianji-api:cicd-prerelease-${prev:0:8}" > "$STATE/tianji-prerelease.prev-api-image"
  echo "ghcr.io/hellomrduan/tianji-web:$prev" > "$STATE/tianji-prerelease.prev-web-image"
  make_batch 35 b "2026-12-01 10:00:00" SUCCESS
  make_batch 36 a "2026-12-02 10:00:00" SUCCESS
  make_batch 37 d "2026-12-03 10:00:00" SUCCESS
  make_batch 38 e "2026-12-04 10:00:00" SUCCESS
  prune_acceptance_post
  [ -d "$ACCEPT_ROOT/tj-accept-repro35" ]
  [ -d "$ACCEPT_ROOT/tj-accept-repro36" ]
  [ -d "$ACCEPT_ROOT/tj-accept-repro37" ]
  [ -d "$ACCEPT_ROOT/tj-accept-repro38" ]
  [ ! -d "$EVID/acceptance-archive/tj-accept-repro35" ]
  grep -q 'protected batch' "$LOG"
}

# A code checkout whose git status check fails is treated as dirty and
# kept (fail-closed, review fix 5).
case_git_status_failure_protects() {
  seed_state "$(SHA40 c)"
  make_batch 35 a "2026-12-01 10:00:00" SUCCESS
  make_batch 36 b "2026-12-02 10:00:00" SUCCESS
  make_batch 37 d "2026-12-03 10:00:00" SUCCESS
  make_batch 38 e "2026-12-04 10:00:00" SUCCESS
  rm -rf "$ACCEPT_ROOT/tj-accept-repro35/code/.git" 2>/dev/null || true
  echo garbage > "$ACCEPT_ROOT/tj-accept-repro35/code/.git"
  prune_acceptance_post
  [ -d "$ACCEPT_ROOT/tj-accept-repro35" ]
  [ -d "$ACCEPT_ROOT/tj-accept-repro36" ]
  [ -d "$ACCEPT_ROOT/tj-accept-repro37" ]
  [ -d "$ACCEPT_ROOT/tj-accept-repro38" ]
  [ ! -d "$EVID/acceptance-archive/tj-accept-repro35" ]
  grep -q 'protected batch' "$LOG"
}

# A code checkout whose HEAD is not the batch SHA (local commits on top)
# is kept (review fix 5).
case_unpushed_commits_protect() {
  seed_state "$(SHA40 c)"
  make_batch 35 a "2026-12-01 10:00:00" SUCCESS
  make_batch 36 b "2026-12-02 10:00:00" SUCCESS
  make_batch 37 d "2026-12-03 10:00:00" SUCCESS
  make_batch 38 e "2026-12-04 10:00:00" SUCCESS
  git init -q "$ACCEPT_ROOT/tj-accept-repro35/code" >/dev/null 2>&1
  git -C "$ACCEPT_ROOT/tj-accept-repro35/code" config user.email t@t.local
  git -C "$ACCEPT_ROOT/tj-accept-repro35/code" config user.name t
  git -C "$ACCEPT_ROOT/tj-accept-repro35/code" add -A >/dev/null 2>&1
  git -C "$ACCEPT_ROOT/tj-accept-repro35/code" commit -qm base >/dev/null 2>&1
  git -C "$ACCEPT_ROOT/tj-accept-repro35/code" commit -qm local --allow-empty >/dev/null 2>&1
  prune_acceptance_post
  [ -d "$ACCEPT_ROOT/tj-accept-repro35" ]
  [ -d "$ACCEPT_ROOT/tj-accept-repro36" ]
  [ -d "$ACCEPT_ROOT/tj-accept-repro37" ]
  [ -d "$ACCEPT_ROOT/tj-accept-repro38" ]
  [ ! -d "$EVID/acceptance-archive/tj-accept-repro35" ]
  grep -q 'protected batch' "$LOG"
}

# A completed batch whose public SHA cannot be determined is kept: with
# no SHA neither the production match nor the checkout rebuildability
# can be confirmed (review fix 5).
case_unknown_sha_protects() {
  local d
  seed_state "$(SHA40 c)"
  # Hand-built batch: terminal line present, but no public_sha anywhere
  # (no result JSON, hand-named log file).
  d="$ACCEPT_ROOT/tj-accept-repro35"
  mkdir -p "$d/code"
  echo "code payload" > "$d/code/app.py"
  echo "OFFLINE ACCEPTANCE SUCCESSFUL" > "$d/accept-manual.log"
  echo "diagnostics" > "$d/diagnostics.txt"
  touch -d "2026-12-01 10:00:00" "$d/accept-manual.log" "$d/diagnostics.txt"
  make_batch 36 b "2026-12-02 10:00:00" SUCCESS
  make_batch 37 d "2026-12-03 10:00:00" SUCCESS
  make_batch 38 e "2026-12-04 10:00:00" SUCCESS
  prune_acceptance_post
  [ -d "$ACCEPT_ROOT/tj-accept-repro35" ]
  [ -d "$ACCEPT_ROOT/tj-accept-repro36" ]
  [ -d "$ACCEPT_ROOT/tj-accept-repro37" ]
  [ -d "$ACCEPT_ROOT/tj-accept-repro38" ]
  [ ! -d "$EVID/acceptance-archive/tj-accept-repro35" ]
  grep -q 'protected batch' "$LOG"
}

# Killing a prune mid-cleanup leaves the protected set intact; a re-run
# converges (excess batches archived+deleted, archives verify) and
# removes the leftover archive temp dir (review fix 7).
case_interruption_recovery() {
  local cur p
  cur=$(SHA40 c)
  seed_state "$cur"
  make_batch 35 a "2026-12-01 10:00:00" SUCCESS
  make_batch 36 b "2026-12-02 10:00:00" SUCCESS
  make_batch 37 d "2026-12-03 10:00:00" SUCCESS
  make_batch 38 e "2026-12-04 10:00:00" SUCCESS
  make_batch 39 f "2026-12-05 10:00:00" SUCCESS
  # A stale temp dir left by an earlier killed run.
  mkdir -p "$EVID/acceptance-archive/.tmp-tj-accept-repro35-OLD"
  echo stale > "$EVID/acceptance-archive/.tmp-tj-accept-repro35-OLD/junk.txt"
  export RM_SLEEP=0.5
  prune_acceptance_post &
  p=$!
  /bin/sleep 0.4
  kill_tree "$p"
  wait "$p" 2>/dev/null || true
  # Protected set intact after the kill (newest 3 batches untouched).
  [ -d "$ACCEPT_ROOT/tj-accept-repro37" ]
  [ -d "$ACCEPT_ROOT/tj-accept-repro38" ]
  [ -d "$ACCEPT_ROOT/tj-accept-repro39" ]
  # The killed prune's orphaned descendant may still hold the lock;
  # wait (bounded) for it to die before re-running, or the re-run
  # skips and the case flakes.
  wait_lock_free 5
  # Re-run converges: excess batches gone, archives verify, no temp dirs left.
  unset RM_SLEEP
  prune_acceptance_post
  [ ! -d "$ACCEPT_ROOT/tj-accept-repro35" ]
  [ ! -d "$ACCEPT_ROOT/tj-accept-repro36" ]
  [ -d "$ACCEPT_ROOT/tj-accept-repro37" ]
  [ -d "$ACCEPT_ROOT/tj-accept-repro38" ]
  [ -d "$ACCEPT_ROOT/tj-accept-repro39" ]
  verify_archive "$EVID/acceptance-archive/tj-accept-repro35"
  verify_archive "$EVID/acceptance-archive/tj-accept-repro36"
  [ -z "$(find "$EVID/acceptance-archive" -maxdepth 1 -type d -name '.tmp-*' 2>/dev/null)" ]
}

# Without a determinable deployed SHA no acceptance batch is deleted.
case_state_unknown_refuses_all() {
  make_batch 35 a "2026-12-01 10:00:00" SUCCESS
  make_batch 36 b "2026-12-02 10:00:00" SUCCESS
  make_batch 37 d "2026-12-03 10:00:00" SUCCESS
  make_batch 38 e "2026-12-04 10:00:00" SUCCESS
  prune_acceptance_post
  [ -d "$ACCEPT_ROOT/tj-accept-repro35" ]
  [ -d "$ACCEPT_ROOT/tj-accept-repro36" ]
  [ -d "$ACCEPT_ROOT/tj-accept-repro37" ]
  [ -d "$ACCEPT_ROOT/tj-accept-repro38" ]
  [ ! -d "$EVID/acceptance-archive/tj-accept-repro35" ]
  grep -q 'cannot determine deployed SHA' "$LOG"
  ! grep -q '"result": "RETENTION_ACCEPTANCE"' "$LOG"
}

# A batch whose own log carries no manifest SHA records "unknown", never
# the current trusted-acceptance value (review fix 5).
case_manifest_unknown_not_current() {
  local tsha manifest d sha short
  tsha=$(HEX64 1)
  printf '%s' "$tsha" > "$CICD/env/trusted-acceptance"
  seed_state "$(SHA40 c)"
  # Batch 35: result JSON without a manifest SHA.
  d="$ACCEPT_ROOT/tj-accept-repro35"
  sha=$(SHA40 a); short=${sha:0:7}
  mkdir -p "$d/code"
  echo "code payload" > "$d/code/app.py"
  {
    echo "acceptance run for $sha"
    printf '{"public_sha": "%s", "result": "SUCCESS", "test_reports": []}\n' "$sha"
    echo "OFFLINE ACCEPTANCE SUCCESSFUL"
  } > "$d/accept-$short.log"
  echo "diagnostics" > "$d/diagnostics.txt"
  touch -d "2026-12-01 10:00:00" "$d/accept-$short.log" "$d/diagnostics.txt"
  make_batch 36 b "2026-12-02 10:00:00" SUCCESS
  make_batch 37 d "2026-12-03 10:00:00" SUCCESS
  make_batch 38 e "2026-12-04 10:00:00" SUCCESS
  prune_acceptance_post
  [ ! -d "$ACCEPT_ROOT/tj-accept-repro35" ]
  manifest=$(python3 -c "import json; print(json.load(open('$EVID/acceptance-archive/tj-accept-repro35/archive-manifest.json'))['knowledge_manifest_sha256'])")
  [ "$manifest" = "unknown" ]
}

# Review fix (round 2, item 1): evidence added to the batch AFTER
# archiving refuses deletion -- the archive no longer holds the full
# source set, even though every manifest file still matches.
case_archive_set_added_file_refuses() {
  seed_state "$(SHA40 c)"
  make_batch 35 a "2026-12-01 10:00:00" SUCCESS
  make_batch 36 b "2026-12-02 10:00:00" SUCCESS
  make_batch 37 d "2026-12-03 10:00:00" SUCCESS
  make_batch 38 e "2026-12-04 10:00:00" SUCCESS
  acceptance_archive_batch "$ACCEPT_ROOT/tj-accept-repro35"
  echo "late evidence" > "$ACCEPT_ROOT/tj-accept-repro35/late-note.txt"
  prune_acceptance_post
  [ -d "$ACCEPT_ROOT/tj-accept-repro35" ]
  grep -q 'RETENTION_SKIP' "$LOG"
}

# Review fix (round 2, item 1): an $EVID result JSON appearing after
# archiving (result_json was null at archive time) is added evidence
# and refuses deletion.
case_archive_set_added_result_json_refuses() {
  local sha
  seed_state "$(SHA40 c)"
  make_batch 35 a "2026-12-01 10:00:00" SUCCESS
  make_batch 36 b "2026-12-02 10:00:00" SUCCESS
  make_batch 37 d "2026-12-03 10:00:00" SUCCESS
  make_batch 38 e "2026-12-04 10:00:00" SUCCESS
  acceptance_archive_batch "$ACCEPT_ROOT/tj-accept-repro35"
  sha=$(SHA40 a)
  printf '{"public_sha": "%s", "result": "SUCCESS"}\n' "$sha" \
    > "$EVID/acceptance-${sha:0:8}.json"
  prune_acceptance_post
  [ -d "$ACCEPT_ROOT/tj-accept-repro35" ]
  grep -q 'RETENTION_SKIP' "$LOG"
}

# Review fix (round 2, item 1): a symlink added to the evidence area
# after archiving refuses deletion.
case_archive_set_added_symlink_refuses() {
  seed_state "$(SHA40 c)"
  make_batch 35 a "2026-12-01 10:00:00" SUCCESS
  make_batch 36 b "2026-12-02 10:00:00" SUCCESS
  make_batch 37 d "2026-12-03 10:00:00" SUCCESS
  make_batch 38 e "2026-12-04 10:00:00" SUCCESS
  acceptance_archive_batch "$ACCEPT_ROOT/tj-accept-repro35"
  ln -s "$ACCEPT_ROOT/tj-accept-repro35/diagnostics.txt" "$ACCEPT_ROOT/tj-accept-repro35/evil-link.txt"
  prune_acceptance_post
  [ -d "$ACCEPT_ROOT/tj-accept-repro35" ]
  grep -q 'RETENTION_SKIP' "$LOG"
}

# Review fix (round 2, item 2): the batch SHA is not confirmed on the
# remote (API 404) -- the batch is retained, never archived or deleted.
case_remote_sha_unconfirmed_protects() {
  seed_state "$(SHA40 c)"
  make_batch 35 a "2026-12-01 10:00:00" SUCCESS
  make_batch 36 b "2026-12-02 10:00:00" SUCCESS
  make_batch 37 d "2026-12-03 10:00:00" SUCCESS
  make_batch 38 e "2026-12-04 10:00:00" SUCCESS
  CURL_GITHUB_API=404 prune_acceptance_post
  [ -d "$ACCEPT_ROOT/tj-accept-repro35" ]
  [ ! -d "$EVID/acceptance-archive/tj-accept-repro35" ]
  grep -q 'protected batch' "$LOG"
}

# Review fix (round 2, item 2): the remote check failing outright
# (network error) fails closed -- the batch is retained.
case_remote_sha_network_failure_protects() {
  seed_state "$(SHA40 c)"
  make_batch 35 a "2026-12-01 10:00:00" SUCCESS
  make_batch 36 b "2026-12-02 10:00:00" SUCCESS
  make_batch 37 d "2026-12-03 10:00:00" SUCCESS
  make_batch 38 e "2026-12-04 10:00:00" SUCCESS
  CURL_GITHUB_API=fail prune_acceptance_post
  [ -d "$ACCEPT_ROOT/tj-accept-repro35" ]
  [ ! -d "$EVID/acceptance-archive/tj-accept-repro35" ]
  grep -q 'protected batch' "$LOG"
}

# Review fix (round 2, item 2): a confirmed remote SHA allows the
# normal archive+delete path, and the check actually queries the
# commits API for the batch SHA.
case_remote_sha_exists_queried() {
  local sha
  seed_state "$(SHA40 c)"
  make_batch 35 a "2026-12-01 10:00:00" SUCCESS
  make_batch 36 b "2026-12-02 10:00:00" SUCCESS
  make_batch 37 d "2026-12-03 10:00:00" SUCCESS
  make_batch 38 e "2026-12-04 10:00:00" SUCCESS
  prune_acceptance_post
  [ ! -d "$ACCEPT_ROOT/tj-accept-repro35" ]
  [ -d "$EVID/acceptance-archive/tj-accept-repro35" ]
  sha=$(SHA40 a)
  grep -q "api.github.com/repos/HelloMrDuan/tianji-knowledge-base/commits/$sha" "$CASE_DIR/curl.log"
}

# Review fix (round 2, item 3): a manual acceptance run takes the
# unified lock by default -- with no --mutex-lock argument, the
# RETENTION_LOCK path is used; with neither, the default lock path is
# resolved (checked without acquiring it, so the test never touches the
# real machine lock file).
case_python_mutex_default_lock() {
  local lockf="$CICD/retention-default.lock" py holder
  py=$(command -v python3)
  # Held elsewhere -> default-path acquisition fails (short timeout).
  ( exec 9>"$lockf"; flock 9; /bin/sleep 10 ) &
  holder=$!
  /bin/sleep 0.3
  # NOTE: a bare "! python ..." would be vacuous here -- bash suppresses
  # set -e for a negated command -- so assert via if/return.
  if RETENTION_LOCK="$lockf" "$py" -c "
import sys; sys.path.insert(0, '$ROOT')
from scripts.accept_offline import acquire_tianji_mutex
sys.exit(0 if acquire_tianji_mutex(timeout_s=2) else 1)
"; then echo "mutex acquired while held" >&2; return 1; fi
  kill "$holder" 2>/dev/null || true
  wait "$holder" 2>/dev/null || true
  # Free -> default-path acquisition succeeds and releases.
  RETENTION_LOCK="$lockf" "$py" -c "
import sys; sys.path.insert(0, '$ROOT')
from scripts.accept_offline import acquire_tianji_mutex, release_tianji_mutex
assert acquire_tianji_mutex(timeout_s=2)
release_tianji_mutex()
"
  # With no RETENTION_LOCK set, the default machine lock path is resolved.
  "$py" -c "
import sys; sys.path.insert(0, '$ROOT')
from scripts.accept_offline import _mutex_lock_path, DEFAULT_MUTEX_LOCK
assert _mutex_lock_path(None) == DEFAULT_MUTEX_LOCK, _mutex_lock_path(None)
assert DEFAULT_MUTEX_LOCK == '/data/workspace/platform-deploy/cicd/retention.lock'
"
}

# TJ-031.47 root-cause regression: evidence paths whose byte order and
# locale order differ (phase1/ vs phase1_candidates/) must verify and
# reuse, not mismatch forever.
case_archive_sort_order_regression() {
  seed_state "$(SHA40 c)"
  make_batch 35 a "2026-12-01 10:00:00" SUCCESS
  make_batch 36 b "2026-12-02 10:00:00" SUCCESS
  make_batch 37 d "2026-12-03 10:00:00" SUCCESS
  make_batch 38 e "2026-12-04 10:00:00" SUCCESS
  mkdir -p "$ACCEPT_ROOT/tj-accept-repro35/assembled/data/quarantine/phase1" \
           "$ACCEPT_ROOT/tj-accept-repro35/assembled/data/quarantine/phase1_candidates"
  echo x > "$ACCEPT_ROOT/tj-accept-repro35/assembled/data/quarantine/phase1/excerpts.txt"
  echo y > "$ACCEPT_ROOT/tj-accept-repro35/assembled/data/quarantine/phase1_candidates/item.json"
  acceptance_archive_batch "$ACCEPT_ROOT/tj-accept-repro35"
  acceptance_archive_verify "$ACCEPT_ROOT/tj-accept-repro35" "$EVID/acceptance-archive/tj-accept-repro35"
  prune_acceptance_post
  [ ! -d "$ACCEPT_ROOT/tj-accept-repro35" ]
  grep -q 'RETENTION_ARCHIVE_REUSED' "$LOG"
}

# TJ-031.47: after quarantine, the next cycle builds a fresh verified
# archive and only then may delete the live batch; a second mismatch
# with an existing quarantine refuses (no quarantine loop).
case_quarantine_then_fresh_archive() {
  seed_state "$(SHA40 c)"
  make_batch 35 a "2026-12-01 10:00:00" SUCCESS
  make_batch 36 b "2026-12-02 10:00:00" SUCCESS
  make_batch 37 d "2026-12-03 10:00:00" SUCCESS
  make_batch 38 e "2026-12-04 10:00:00" SUCCESS
  acceptance_archive_batch "$ACCEPT_ROOT/tj-accept-repro35"
  echo "added later" > "$ACCEPT_ROOT/tj-accept-repro35/extra-evidence.txt"
  prune_acceptance_post
  [ -d "$ACCEPT_ROOT/tj-accept-repro35" ]
  grep -q 'added=1' "$LOG"
  prune_acceptance_post
  [ ! -d "$ACCEPT_ROOT/tj-accept-repro35" ]
  verify_archive "$EVID/acceptance-archive/tj-accept-repro35"
  [ -f "$EVID/acceptance-archive/tj-accept-repro35/extra-evidence.txt" ]
}


run_case "acceptance markers present" case_acceptance_markers
run_case "post-deploy keeps newest 3 completed batches" case_post_keeps_newest_three
run_case "archive integrity independently verified" case_archive_integrity
run_case "incomplete batch protected" case_incomplete_protected
run_case "production SHA batch protected" case_production_sha_protected
run_case "dirty checkout refused" case_dirty_checkout_refused
run_case "archive failure refuses deletion" case_archive_failure_refuses_deletion
run_case "acceptance holding the mutex blocks prune" case_acceptance_lock_blocks_prune "DF_DATA_BASE_GB=100"
run_case "build+acceptance share one lock" case_shared_lock_mutex
run_case "dry-run deletes nothing, creates no archive" case_dry_run
run_case "space mode deletes oldest beyond keep until 5GB" case_space_deletes_oldest_beyond_keep "DF_DATA_BASE_GB=3" "DF_DATA_PER_GB=1"
run_case "delete batch refuses a symlink" case_delete_batch_refuses_symlink
run_case "delete batch refuses a mount point" case_delete_batch_refuses_mountpoint "MOUNTPOINT_NAME=tj-accept-repro35"
run_case "existing archive verified and reused" case_existing_archive_reused
run_case "mismatched existing archive refuses deletion" case_existing_archive_mismatch_refuses
run_case "archive failure cleans only its temp dir" case_archive_failure_cleans_only_tmp
run_case "python mutex: held, free, ancestor token" case_python_mutex
run_case "nested mount point refused" case_nested_mountpoint_refused
run_case "previous production batch protected" case_previous_production_batch_protected
run_case "git status failure protects batch" case_git_status_failure_protects
run_case "unpushed commits protect batch" case_unpushed_commits_protect
run_case "unknown batch SHA protects batch" case_unknown_sha_protects
run_case "interruption leaves protected set, re-run converges" case_interruption_recovery
run_case "unknown deployed SHA refuses all deletion" case_state_unknown_refuses_all
run_case "manifest unknown is not the current manifest" case_manifest_unknown_not_current
run_case "archive set: added evidence file refuses deletion" case_archive_set_added_file_refuses
run_case "archive set: added result JSON refuses deletion" case_archive_set_added_result_json_refuses
run_case "archive set: added symlink refuses deletion" case_archive_set_added_symlink_refuses
run_case "remote SHA unconfirmed (404) protects batch" case_remote_sha_unconfirmed_protects
run_case "remote SHA check network failure protects batch" case_remote_sha_network_failure_protects
run_case "remote SHA confirmed allows deletion, API queried" case_remote_sha_exists_queried
run_case "python mutex: default lock path" case_python_mutex_default_lock
run_case "archive sort order regression (phase1 vs phase1_candidates)" case_archive_sort_order_regression
run_case "quarantine then fresh archive releases batch" case_quarantine_then_fresh_archive

echo "----"
echo "simulation cases: PASS=$PASS FAIL=$FAIL"
[ "$FAILED_DIRS" = "" ] || echo "failed case dirs kept:$FAILED_DIRS"
[ "$FAIL" = "0" ]
