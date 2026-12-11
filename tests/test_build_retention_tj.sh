#!/usr/bin/env bash
# Simulation tests for the build-dir retention section (Scheme A) of
# scripts/deploy-agent-tj.sh.
#
# SIMULATION ONLY: df, du, rm, mountpoint and sleep are PATH stubs; no
# real build dirs are ever deleted (all cases use synthetic dirs under a
# fresh fake tree). Passing here never counts as real-machine acceptance.
# Each case runs in a fresh subshell with a fresh fake tree and sources
# the agent (main() does not run on source, by the BASH_SOURCE guard).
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

make_build_dir() { # $1 = 7-char short sha, $2 = mtime
  local d="$BUILD_RETENTION_ROOT/cicd-tianji-$1"
  mkdir -p "$d/tmp"
  echo "payload" > "$d/tmp/reviewed-sha256-pin"
  touch -d "$2" "$d/tmp/reviewed-sha256-pin" "$d/tmp" "$d"
}

seed_state() { # $1 = current full sha; sets PREV_API/PREV_WEB globals when $2 given
  local cur=$1 prev=${2:-}
  echo "$cur" > "$STATE/tianji-prerelease.sha"
  echo "tianji-api:cicd-prerelease-${cur:0:8}" > "$STATE/tianji-prerelease.api-image"
  echo "ghcr.io/hellomrduan/tianji-web:$cur" > "$STATE/tianji-prerelease.web-image"
  PREV_API=""; PREV_WEB=""
  if [ -n "$prev" ]; then
    PREV_API="tianji-api:cicd-prerelease-${prev:0:8}"
    PREV_WEB="ghcr.io/hellomrduan/tianji-web:$prev"
  fi
}

# Kill a process and all of its descendants (a plain kill leaves the
# cleanup's pipeline subshell and the rm stub alive as orphans, which
# would keep deleting after the case dir -- and its PATH stubs -- are
# torn down, making later df calls resolve to the real df).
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

case_retention_markers() {
  local m missing=0
  for m in retention_dir_name retention_protected_names retention_name_protected \
    retention_candidates retention_delete_list retention_with_lock \
    retention_mutex_acquire retention_has_nested_mountpoint \
    retention_state_known retention_free_data_bytes \
    prune_build_dirs_post prune_build_dirs_for_space RETENTION_WARN_GB \
    RETENTION_DRY_RUN RETENTION_NOTHING "Scheme A"; do
    grep -q "$m" "$AGENT" || { echo "missing marker: $m"; missing=1; }
  done
  [ "$missing" = "0" ]
}

case_post_keeps_current_and_previous() {
  local cur prev old1 old2 line
  cur=$(SHA40 c); prev=$(SHA40 b); old1=$(SHA40 a); old2=$(SHA40 d)
  seed_state "$cur" "$prev"
  make_build_dir "${cur:0:7}" "2026-12-07 10:00:00"
  make_build_dir "${prev:0:7}" "2026-12-06 10:00:00"
  make_build_dir "${old1:0:7}" "2026-12-01 10:00:00"
  make_build_dir "${old2:0:7}" "2026-12-03 10:00:00"
  # A foreign first-level entry must never be touched.
  mkdir -p "$BUILD_RETENTION_ROOT/tianji-update-20261201/tmp"
  echo x > "$BUILD_RETENTION_ROOT/tianji-update-20261201/tmp/f"
  # A sentinel outside the build root (acceptance .out) must survive.
  mkdir -p "$CICD/build"; echo out > "$CICD/build/acceptance-$cur.out"
  prune_build_dirs_post prerelease "$cur" "$PREV_API" "$PREV_WEB"
  [ -d "$BUILD_RETENTION_ROOT/cicd-tianji-${cur:0:7}" ]
  [ -d "$BUILD_RETENTION_ROOT/cicd-tianji-${prev:0:7}" ]
  [ ! -d "$BUILD_RETENTION_ROOT/cicd-tianji-${old1:0:7}" ]
  [ ! -d "$BUILD_RETENTION_ROOT/cicd-tianji-${old2:0:7}" ]
  [ -d "$BUILD_RETENTION_ROOT/tianji-update-20261201" ]
  [ -f "$CICD/build/acceptance-$cur.out" ]
  [ "$(cat "$STATE/tianji-prerelease.sha")" = "$cur" ]
  grep -q 'RETENTION_CLEANUP' "$LOG"
  grep -q "cicd-tianji-${old1:0:7}" "$LOG"
  grep -q "cicd-tianji-${old2:0:7}" "$LOG"
  line=$(grep 'RETENTION_CLEANUP' "$LOG")
  case "$line" in *"cicd-tianji-${cur:0:7}"*) return 1 ;; esac
  case "$line" in *"cicd-tianji-${prev:0:7}"*) return 1 ;; esac
  grep -q '600MB' "$LOG"
  grep -q 'df before' "$LOG"
  grep -q 'df after' "$LOG"
}

case_space_deletes_oldest_until_5gb() {
  local cur old1 old2 old3
  cur=$(SHA40 c); old1=$(SHA40 a); old2=$(SHA40 b); old3=$(SHA40 d)
  seed_state "$cur"
  make_build_dir "${cur:0:7}" "2026-12-07 10:00:00"
  make_build_dir "${old1:0:7}" "2026-12-01 10:00:00"
  make_build_dir "${old2:0:7}" "2026-12-02 10:00:00"
  make_build_dir "${old3:0:7}" "2026-12-03 10:00:00"
  prune_build_dirs_for_space prerelease "$cur"
  [ ! -d "$BUILD_RETENTION_ROOT/cicd-tianji-${old1:0:7}" ]
  [ ! -d "$BUILD_RETENTION_ROOT/cicd-tianji-${old2:0:7}" ]
  [ -d "$BUILD_RETENTION_ROOT/cicd-tianji-${old3:0:7}" ]
  [ -d "$BUILD_RETENTION_ROOT/cicd-tianji-${cur:0:7}" ]
  grep -q 'RETENTION_SPACE' "$LOG"
}

case_space_stops_and_guard_still_fails() {
  local cur
  cur=$(SHA40 c)
  seed_state "$cur"
  make_build_dir "${cur:0:7}" "2026-12-07 10:00:00"
  prune_build_dirs_for_space prerelease "$cur"
  [ -d "$BUILD_RETENTION_ROOT/cicd-tianji-${cur:0:7}" ]
  # Guard still fails closed (free_data 1G < 2G hard floor). No space
  # deletion happened (the RETENTION_SPACE result label is absent; the
  # RETENTION_SPACE_NONE audit line does not count as a deletion).
  # NOTE: a bare "! ensure_disk_tj" would be vacuous here -- bash
  # suppresses set -e for a negated command -- so assert via if/return.
  if ensure_disk_tj; then echo "guard passed with 1G free" >&2; return 1; fi
  ! grep -q '"result": "RETENTION_SPACE"' "$LOG"
}

case_delete_list_refuses_symlink() {
  mkdir -p "$CASE_DIR/sentinel"; echo keep > "$CASE_DIR/sentinel/keep.txt"
  ln -s "$CASE_DIR/sentinel" "$BUILD_RETENTION_ROOT/cicd-tianji-aaaaaaa"
  printf '%s\n' "$BUILD_RETENTION_ROOT/cicd-tianji-aaaaaaa" | retention_delete_list prerelease RETENTION_CLEANUP
  [ -L "$BUILD_RETENTION_ROOT/cicd-tianji-aaaaaaa" ]
  [ -f "$CASE_DIR/sentinel/keep.txt" ]
  grep -q 'refused symlink' "$LOG"
}

case_symlink_dir_never_enumerated() {
  local cur old1
  cur=$(SHA40 c); old1=$(SHA40 a)
  seed_state "$cur"
  make_build_dir "${cur:0:7}" "2026-12-07 10:00:00"
  mkdir -p "$CASE_DIR/sentinel"; echo keep > "$CASE_DIR/sentinel/keep.txt"
  ln -s "$CASE_DIR/sentinel" "$BUILD_RETENTION_ROOT/cicd-tianji-${old1:0:7}"
  make_build_dir "bbbbbbb" "2026-12-02 10:00:00"
  prune_build_dirs_post prerelease "$cur" "" ""
  [ -L "$BUILD_RETENTION_ROOT/cicd-tianji-${old1:0:7}" ]
  [ -f "$CASE_DIR/sentinel/keep.txt" ]
  [ ! -d "$BUILD_RETENTION_ROOT/cicd-tianji-bbbbbbb" ]
}

case_mountpoint_refused() {
  local cur old1 old2
  cur=$(SHA40 c); old1=$(SHA40 a); old2=$(SHA40 b)
  seed_state "$cur"
  make_build_dir "${cur:0:7}" "2026-12-07 10:00:00"
  make_build_dir "${old1:0:7}" "2026-12-01 10:00:00"
  make_build_dir "${old2:0:7}" "2026-12-03 10:00:00"
  prune_build_dirs_post prerelease "$cur" "" ""
  # The mount-point dir survives (excluded at enumeration); the other old
  # dir proves the prune actually ran and deleted something.
  [ -d "$BUILD_RETENTION_ROOT/cicd-tianji-${old1:0:7}" ]
  [ ! -d "$BUILD_RETENTION_ROOT/cicd-tianji-${old2:0:7}" ]
  grep -q "cicd-tianji-${old2:0:7}" "$LOG"
  ! grep -q "cicd-tianji-${old1:0:7}" "$LOG"
}

# Direct delete-list test: a mount point passed on stdin is refused with
# a RETENTION_SKIP log line, and the target survives.
case_delete_list_refuses_mountpoint() {
  local old1
  old1=$(SHA40 a)
  make_build_dir "${old1:0:7}" "2026-12-01 10:00:00"
  printf '%s\n' "$BUILD_RETENTION_ROOT/cicd-tianji-${old1:0:7}" \
    | retention_delete_list prerelease RETENTION_CLEANUP "" "" ""
  [ -d "$BUILD_RETENTION_ROOT/cicd-tianji-${old1:0:7}" ]
  grep -q 'refused mount point' "$LOG"
}

# A dir promoted to the current deployed SHA after enumeration must not
# be deleted: the delete list re-reads $STATE per item. A second, still
# unprotected dir proves the re-check is selective, not a blanket refusal.
case_delete_list_skips_now_protected() {
  local old1 old2
  old1=$(SHA40 a); old2=$(SHA40 d)
  seed_state "$(SHA40 c)"
  make_build_dir "${old1:0:7}" "2026-12-01 10:00:00"
  make_build_dir "${old2:0:7}" "2026-12-03 10:00:00"
  # Simulate a concurrent deploy promoting old1 to current after the
  # delete list was enumerated.
  printf '%s' "$old1" > "$STATE/tianji-prerelease.sha"
  printf '%s\n%s\n' "$BUILD_RETENTION_ROOT/cicd-tianji-${old1:0:7}" \
    "$BUILD_RETENTION_ROOT/cicd-tianji-${old2:0:7}" \
    | retention_delete_list prerelease RETENTION_CLEANUP "" "" ""
  [ -d "$BUILD_RETENTION_ROOT/cicd-tianji-${old1:0:7}" ]
  [ ! -d "$BUILD_RETENTION_ROOT/cicd-tianji-${old2:0:7}" ]
  grep -q 'now protected' "$LOG"
}

case_in_use_protected() {
  local cur old1 old2 sleep_bin sleeper
  cur=$(SHA40 c); old1=$(SHA40 a); old2=$(SHA40 b)
  seed_state "$cur"
  make_build_dir "${cur:0:7}" "2026-12-07 10:00:00"
  make_build_dir "${old1:0:7}" "2026-12-01 10:00:00"
  make_build_dir "${old2:0:7}" "2026-12-02 10:00:00"
  sleep_bin=/bin/sleep
  [ -x "$sleep_bin" ] || sleep_bin=/usr/bin/sleep
  ( cd "$BUILD_RETENTION_ROOT/cicd-tianji-${old1:0:7}" && exec "$sleep_bin" 60 ) &
  sleeper=$!
  trap 'kill $sleeper 2>/dev/null || true' EXIT
  /bin/sleep 1
  prune_build_dirs_post prerelease "$cur" "" ""
  [ -d "$BUILD_RETENTION_ROOT/cicd-tianji-${old1:0:7}" ]
  [ ! -d "$BUILD_RETENTION_ROOT/cicd-tianji-${old2:0:7}" ]
  [ -d "$BUILD_RETENTION_ROOT/cicd-tianji-${cur:0:7}" ]
  # The in-use dir never reaches the delete list via enumeration (it is
  # excluded there), so the refusal itself is proven by a direct
  # delete-list call while the sleeper still holds the dir.
  printf '%s\n' "$BUILD_RETENTION_ROOT/cicd-tianji-${old1:0:7}" \
    | retention_delete_list prerelease RETENTION_CLEANUP "" "" ""
  [ -d "$BUILD_RETENTION_ROOT/cicd-tianji-${old1:0:7}" ]
  grep -q 'refused in-use dir' "$LOG"
  kill "$sleeper" 2>/dev/null || true
  trap - EXIT
}

case_concurrency_mutex() {
  local cur p1 p2
  cur=$(SHA40 c)
  seed_state "$cur"
  make_build_dir "${cur:0:7}" "2026-12-07 10:00:00"
  make_build_dir "aaaaaaa" "2026-12-01 10:00:00"
  make_build_dir "bbbbbbb" "2026-12-02 10:00:00"
  make_build_dir "ddddddd" "2026-12-03 10:00:00"
  export RM_SLEEP=0.2
  prune_build_dirs_post prerelease "$cur" "" "" &
  p1=$!
  prune_build_dirs_post prerelease "$cur" "" "" &
  p2=$!
  wait "$p1"; wait "$p2"
  [ -d "$BUILD_RETENTION_ROOT/cicd-tianji-${cur:0:7}" ]
  [ ! -d "$BUILD_RETENTION_ROOT/cicd-tianji-aaaaaaa" ]
  [ ! -d "$BUILD_RETENTION_ROOT/cicd-tianji-bbbbbbb" ]
  [ ! -d "$BUILD_RETENTION_ROOT/cicd-tianji-ddddddd" ]
  [ "$(grep -c 'RETENTION_CLEANUP' "$LOG")" = "1" ]
  grep -q 'RETENTION_SKIPPED' "$LOG"
  [ "$(grep -c 'cicd-tianji-aaaaaaa' "$CASE_DIR/rm.log")" = "1" ]
  [ "$(grep -c 'cicd-tianji-bbbbbbb' "$CASE_DIR/rm.log")" = "1" ]
  [ "$(grep -c 'cicd-tianji-ddddddd' "$CASE_DIR/rm.log")" = "1" ]
}

case_interruption_converges() {
  local cur p
  cur=$(SHA40 c)
  seed_state "$cur"
  make_build_dir "${cur:0:7}" "2026-12-07 10:00:00"
  make_build_dir "aaaaaaa" "2026-12-01 10:00:00"
  make_build_dir "bbbbbbb" "2026-12-02 10:00:00"
  make_build_dir "ddddddd" "2026-12-03 10:00:00"
  export RM_SLEEP=0.5
  prune_build_dirs_post prerelease "$cur" "" "" &
  p=$!
  /bin/sleep 0.7
  kill_tree "$p"
  wait "$p" 2>/dev/null || true
  # Protected set intact after the kill.
  [ -d "$BUILD_RETENTION_ROOT/cicd-tianji-${cur:0:7}" ]
  # The killed prune's orphaned descendant may still hold the lock;
  # wait (bounded) for it to die before re-running, or the re-run
  # skips and the case flakes.
  wait_lock_free 5
  # Re-run converges: everything non-protected is gone.
  unset RM_SLEEP
  prune_build_dirs_post prerelease "$cur" "" ""
  [ ! -d "$BUILD_RETENTION_ROOT/cicd-tianji-aaaaaaa" ]
  [ ! -d "$BUILD_RETENTION_ROOT/cicd-tianji-bbbbbbb" ]
  [ ! -d "$BUILD_RETENTION_ROOT/cicd-tianji-ddddddd" ]
  [ -d "$BUILD_RETENTION_ROOT/cicd-tianji-${cur:0:7}" ]
}

case_dry_run() {
  local cur
  cur=$(SHA40 c)
  seed_state "$cur"
  make_build_dir "${cur:0:7}" "2026-12-07 10:00:00"
  make_build_dir "aaaaaaa" "2026-12-01 10:00:00"
  make_build_dir "bbbbbbb" "2026-12-02 10:00:00"
  RETENTION_DRY_RUN=1 prune_build_dirs_post prerelease "$cur" "" ""
  [ -d "$BUILD_RETENTION_ROOT/cicd-tianji-aaaaaaa" ]
  [ -d "$BUILD_RETENTION_ROOT/cicd-tianji-bbbbbbb" ]
  [ -d "$BUILD_RETENTION_ROOT/cicd-tianji-${cur:0:7}" ]
  grep -q 'RETENTION_CLEANUP_DRY_RUN' "$LOG"
  grep -q 'cicd-tianji-aaaaaaa' "$LOG"
  ! grep -q '"result": "RETENTION_CLEANUP"' "$LOG"
  [ ! -s "$CASE_DIR/rm.log" ]
}

case_rollback_protection() {
  local cur prev
  cur=$(SHA40 c); prev=$(SHA40 b)
  seed_state "$cur" "$prev"
  make_build_dir "${cur:0:7}" "2026-12-07 10:00:00"
  make_build_dir "${prev:0:7}" "2026-12-06 10:00:00"
  make_build_dir "aaaaaaa" "2026-12-01 10:00:00"
  mkdir -p "$CICD/build"; echo out > "$CICD/build/acceptance-$cur.out"
  prune_build_dirs_post prerelease "$cur" "$PREV_API" "$PREV_WEB"
  # Rollback inputs intact: state files + acceptance .out untouched.
  [ "$(cat "$STATE/tianji-prerelease.sha")" = "$cur" ]
  [ "$(cat "$STATE/tianji-prerelease.api-image")" = "tianji-api:cicd-prerelease-${cur:0:8}" ]
  [ "$(cat "$STATE/tianji-prerelease.web-image")" = "ghcr.io/hellomrduan/tianji-web:$cur" ]
  [ -f "$CICD/build/acceptance-$cur.out" ]
  [ -d "$BUILD_RETENTION_ROOT/cicd-tianji-${prev:0:7}" ]
  # Static check: the rollback path (gate failure -> FAILED_ROLLED_BACK)
  # never touches a build dir or a prune function.
  sed -n '/health gate failed and rollback aborted/,/FAILED_ROLLED_BACK/p' "$AGENT" | grep -qi 'BUILD_RETENTION_ROOT\|prune_build_dirs\|/build/' && return 1
  return 0
}

# Without a determinable deployed SHA the protected set is unknown:
# every prune refuses everything (review fix 5). No $STATE files here.
case_state_unknown_refuses_all() {
  local old1 old2
  old1=$(SHA40 a); old2=$(SHA40 b)
  make_build_dir "${old1:0:7}" "2026-12-01 10:00:00"
  make_build_dir "${old2:0:7}" "2026-12-02 10:00:00"
  prune_build_dirs_post prerelease "" "" ""
  [ -d "$BUILD_RETENTION_ROOT/cicd-tianji-${old1:0:7}" ]
  [ -d "$BUILD_RETENTION_ROOT/cicd-tianji-${old2:0:7}" ]
  grep -q 'cannot determine deployed SHA' "$LOG"
  # A direct delete-list call also refuses when the state is unknown.
  printf '%s\n' "$BUILD_RETENTION_ROOT/cicd-tianji-${old1:0:7}" \
    | retention_delete_list prerelease RETENTION_CLEANUP "" "" ""
  [ -d "$BUILD_RETENTION_ROOT/cicd-tianji-${old1:0:7}" ]
  grep -q 'deployed SHA unknown' "$LOG"
  ! grep -q '"result": "RETENTION_CLEANUP"' "$LOG"
}

# A build dir containing a nested mount point is never enumerated and
# never deleted (review fix 4); the sibling old dir proves the prune ran.
case_nested_mountpoint_refused() {
  local cur old1 old2
  cur=$(SHA40 c); old1=$(SHA40 a); old2=$(SHA40 b)
  seed_state "$cur"
  make_build_dir "${cur:0:7}" "2026-12-07 10:00:00"
  make_build_dir "${old1:0:7}" "2026-12-01 10:00:00"
  make_build_dir "${old2:0:7}" "2026-12-03 10:00:00"
  mkdir -p "$BUILD_RETENTION_ROOT/cicd-tianji-${old1:0:7}/sub"
  printf 'tmpfs %s/sub tmpfs rw 0 0\n' "$BUILD_RETENTION_ROOT/cicd-tianji-${old1:0:7}" > "$CASE_DIR/mounts"
  export RETENTION_MOUNTS_FILE="$CASE_DIR/mounts"
  prune_build_dirs_post prerelease "$cur" "" ""
  [ -d "$BUILD_RETENTION_ROOT/cicd-tianji-${old1:0:7}" ]
  [ ! -d "$BUILD_RETENTION_ROOT/cicd-tianji-${old2:0:7}" ]
  [ -d "$BUILD_RETENTION_ROOT/cicd-tianji-${cur:0:7}" ]
  # A direct delete-list call refuses it too.
  printf '%s\n' "$BUILD_RETENTION_ROOT/cicd-tianji-${old1:0:7}" \
    | retention_delete_list prerelease RETENTION_CLEANUP "" "" ""
  [ -d "$BUILD_RETENTION_ROOT/cicd-tianji-${old1:0:7}" ]
  grep -q 'refused nested mount point' "$LOG"
}

# The previous production pair is protected from the persisted $STATE
# prev files alone, with no prev args passed (review fix 5).
case_previous_production_protected_via_state() {
  local cur prev old1
  cur=$(SHA40 c); prev=$(SHA40 b); old1=$(SHA40 a)
  seed_state "$cur"
  echo "$prev" > "$STATE/tianji-prerelease.prev-sha"
  echo "tianji-api:cicd-prerelease-${prev:0:8}" > "$STATE/tianji-prerelease.prev-api-image"
  echo "ghcr.io/hellomrduan/tianji-web:$prev" > "$STATE/tianji-prerelease.prev-web-image"
  make_build_dir "${cur:0:7}" "2026-12-07 10:00:00"
  make_build_dir "${prev:0:7}" "2026-12-06 10:00:00"
  make_build_dir "${old1:0:7}" "2026-12-01 10:00:00"
  prune_build_dirs_post prerelease "$cur" "" ""
  [ -d "$BUILD_RETENTION_ROOT/cicd-tianji-${cur:0:7}" ]
  [ -d "$BUILD_RETENTION_ROOT/cicd-tianji-${prev:0:7}" ]
  [ ! -d "$BUILD_RETENTION_ROOT/cicd-tianji-${old1:0:7}" ]
}

# Exact bytes, not df -BG rounding (review fix 8): 1.5GiB free reads as
# 2G under -BG and would have passed the 2GB hard floor; with -B1 the
# guard fails closed.
case_bytes_guard_fractional_fail() {
  local cur
  cur=$(SHA40 c)
  seed_state "$cur"
  make_build_dir "${cur:0:7}" "2026-12-07 10:00:00"
  # NOTE: a bare "! ensure_disk_tj" would be vacuous here -- bash
  # suppresses set -e for a negated command -- so assert via if/return.
  if ensure_disk_tj; then echo "guard passed with 1.5GiB free" >&2; return 1; fi
  [ -d "$BUILD_RETENTION_ROOT/cicd-tianji-${cur:0:7}" ]
}

# Just over 2GiB free passes the same guard.
case_bytes_guard_fractional_pass() {
  local cur
  cur=$(SHA40 c)
  seed_state "$cur"
  make_build_dir "${cur:0:7}" "2026-12-07 10:00:00"
  ensure_disk_tj
  [ -d "$BUILD_RETENTION_ROOT/cicd-tianji-${cur:0:7}" ]
}

# The unified mutex is re-entrant: a prune called while the run mutex
# is held (token) runs instead of skipping itself (review fix 2).
case_mutex_token_reentrant() {
  local cur holder
  cur=$(SHA40 c)
  seed_state "$cur"
  make_build_dir "${cur:0:7}" "2026-12-07 10:00:00"
  make_build_dir "aaaaaaa" "2026-12-01 10:00:00"
  make_build_dir "bbbbbbb" "2026-12-02 10:00:00"
  retention_mutex_acquire
  prune_build_dirs_post prerelease "$cur" "" ""
  [ -d "$BUILD_RETENTION_ROOT/cicd-tianji-${cur:0:7}" ]
  [ ! -d "$BUILD_RETENTION_ROOT/cicd-tianji-aaaaaaa" ]
  [ ! -d "$BUILD_RETENTION_ROOT/cicd-tianji-bbbbbbb" ]
  grep -q 'RETENTION_CLEANUP' "$LOG"
  ! grep -q 'RETENTION_SKIPPED' "$LOG"
  retention_mutex_release
  # After release, an externally held lock makes the prune skip again.
  ( exec 9>"$CICD/retention.lock"; flock 9; /bin/sleep 5 ) &
  holder=$!
  /bin/sleep 0.3
  make_build_dir "ddddddd" "2026-12-03 10:00:00"
  prune_build_dirs_post prerelease "$cur" "" ""
  [ -d "$BUILD_RETENTION_ROOT/cicd-tianji-ddddddd" ]
  grep -q 'RETENTION_SKIPPED' "$LOG"
  kill "$holder" 2>/dev/null || true
}

run_case "retention markers present" case_retention_markers
run_case "post-deploy keeps current+previous, deletes old" case_post_keeps_current_and_previous
run_case "space mode deletes oldest until 5GB" case_space_deletes_oldest_until_5gb "DF_DATA_BASE_GB=3" "DF_DATA_PER_GB=1"
run_case "space mode stops, guard still fails closed" case_space_stops_and_guard_still_fails "DF_DATA_BASE_GB=1" "DF_DATA_PER_GB=0"
run_case "delete list refuses a symlink" case_delete_list_refuses_symlink
run_case "symlink build dir never enumerated" case_symlink_dir_never_enumerated
run_case "mount point refused" case_mountpoint_refused "MOUNTPOINT_NAME=cicd-tianji-aaaaaaa"
run_case "delete list refuses a mount point" case_delete_list_refuses_mountpoint "MOUNTPOINT_NAME=cicd-tianji-aaaaaaa"
run_case "delete list skips a now-protected dir" case_delete_list_skips_now_protected
run_case "in-use dir protected" case_in_use_protected
run_case "concurrent prunes are serialized by the lock" case_concurrency_mutex
run_case "interruption leaves protected set, re-run converges" case_interruption_converges
run_case "dry-run deletes nothing" case_dry_run
run_case "rollback inputs untouched by prune" case_rollback_protection
run_case "unknown deployed SHA refuses all deletion" case_state_unknown_refuses_all
run_case "nested mount point refused" case_nested_mountpoint_refused
run_case "previous production protected via persisted state" case_previous_production_protected_via_state
run_case "1.5GiB free fails the 2GB floor (bytes, not -BG)" case_bytes_guard_fractional_fail "DF_DATA_BYTES=1610612736"
run_case "just over 2GiB free passes the 2GB floor" case_bytes_guard_fractional_pass "DF_DATA_BYTES=2147483649"
run_case "mutex token makes nested prune re-entrant" case_mutex_token_reentrant

echo "----"
echo "simulation cases: PASS=$PASS FAIL=$FAIL"
[ "$FAILED_DIRS" = "" ] || echo "failed case dirs kept:$FAILED_DIRS"
[ "$FAIL" = "0" ]
