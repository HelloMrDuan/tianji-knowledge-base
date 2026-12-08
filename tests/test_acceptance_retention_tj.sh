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
# Dynamic free space: DF_DATA_BASE_GB + DF_DATA_PER_GB * (deletions so far).
# Deletions are counted by the rm stub in $CASE_DIR/rm-count. The
# --output=avail form prints a single column (as the agent parses it);
# any other form prints a full table.
deleted=0
[ -f "$CASE_DIR/rm-count" ] && deleted=$(cat "$CASE_DIR/rm-count")
data_gb=$(( ${DF_DATA_BASE_GB:-100} + ${DF_DATA_PER_GB:-0} * deleted ))
root_gb=${DF_ROOT_GB:-100}
case "$*" in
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
  if (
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
  ); then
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
  for m in acceptance_batch_outcome acceptance_batch_sha \
    acceptance_batch_completed_at acceptance_manifest_sha acceptance_running \
    acceptance_code_dirty acceptance_is_protected acceptance_evidence_files \
    acceptance_archive_batch acceptance_archive_body acceptance_delete_batch \
    acceptance_completed_batches prune_acceptance_post prune_acceptance_for_space \
    ACCEPT_KEEP_COMPLETED ACCEPT_ARCHIVE_ROOT RETENTION_WARN_GB RETENTION_DRY_RUN; do
    grep -q "$m" "$AGENT"
  done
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

# While an acceptance run is executing, the prune logs RETENTION_SKIPPED
# and deletes nothing.
case_running_acceptance_skips() {
  local runner
  seed_state "$(SHA40 c)"
  make_batch 35 a "2026-12-01 10:00:00" SUCCESS
  make_batch 36 b "2026-12-02 10:00:00" SUCCESS
  make_batch 37 d "2026-12-03 10:00:00" SUCCESS
  make_batch 38 e "2026-12-04 10:00:00" SUCCESS
  ( exec -a accept_offline.py /bin/sleep 30 ) &
  runner=$!
  trap 'kill $runner 2>/dev/null || true' EXIT
  /bin/sleep 0.3
  prune_acceptance_post
  [ -d "$ACCEPT_ROOT/tj-accept-repro35" ]
  [ -d "$ACCEPT_ROOT/tj-accept-repro36" ]
  [ -d "$ACCEPT_ROOT/tj-accept-repro37" ]
  [ -d "$ACCEPT_ROOT/tj-accept-repro38" ]
  grep -q 'RETENTION_SKIPPED' "$LOG"
  ! grep -q 'RETENTION_ACCEPTANCE"' "$LOG"
  kill "$runner" 2>/dev/null || true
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

run_case "acceptance markers present" case_acceptance_markers
run_case "post-deploy keeps newest 3 completed batches" case_post_keeps_newest_three
run_case "archive integrity independently verified" case_archive_integrity
run_case "incomplete batch protected" case_incomplete_protected
run_case "production SHA batch protected" case_production_sha_protected
run_case "dirty checkout refused" case_dirty_checkout_refused
run_case "archive failure refuses deletion" case_archive_failure_refuses_deletion
run_case "acceptance running skips prune" case_running_acceptance_skips "DF_DATA_BASE_GB=100"
run_case "build+acceptance share one lock" case_shared_lock_mutex
run_case "dry-run deletes nothing, creates no archive" case_dry_run
run_case "space mode deletes oldest beyond keep until 5GB" case_space_deletes_oldest_beyond_keep "DF_DATA_BASE_GB=3" "DF_DATA_PER_GB=1"
run_case "delete batch refuses a symlink" case_delete_batch_refuses_symlink
run_case "delete batch refuses a mount point" case_delete_batch_refuses_mountpoint "MOUNTPOINT_NAME=tj-accept-repro35"

echo "----"
echo "simulation cases: PASS=$PASS FAIL=$FAIL"
[ "$FAILED_DIRS" = "" ] || echo "failed case dirs kept:$FAILED_DIRS"
[ "$FAIL" = "0" ]
