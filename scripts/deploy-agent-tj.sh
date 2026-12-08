#!/usr/bin/env bash
# InstaBox deploy agent for tj-core-01 — Tianji stable channel (prerelease)
# plus development-branch preview channels (TJ-027.1 evolution).
#
# EVOLUTION NOTE: this file is the additive evolution of the original
# stable-only agent, not a replacement. The stable path (deploy_tianji,
# offline_accept, sealed build, health + bazi gates, rollback, retention,
# flock, disk guard, fail-closed preflights) is unchanged except for two
# mechanical additions: the JSON log gains a "port" field, and the stable
# channel gains a main-only guard (see deploy_tianji). Everything
# preview-related is new code (deploy_preview and helpers) that never
# touches the stable env file, state files, or compose project.
#
# Pull-model: watches the public channel branch head. Release gate is the
# TRUSTED-MACHINE OFFLINE ACCEPTANCE (public repo scripts/accept_offline.py
# --suite all) run locally against the exact public SHA, the controlled
# knowledge snapshot under $BASE/secure, and the independently recorded
# trusted manifest SHA256 ($CICD/env/trusted-acceptance). No GitHub
# accepted-* tags and no private-repo Actions are used or required.
# After acceptance passes, the sealed API image is built locally (never
# pushed) with its recorded PIN, the web image is pulled from GHCR (local
# build fallback), the stack switches via the private repo's own compose,
# gates on health + a real bazi business probe run, and any gate failure
# auto-rolls back. Every attempt is logged as JSON to the evidence
# deploys.log. FAIL-CLOSED: missing private clone, public clone, snapshot
# or trusted-manifest record => log BLOCKED/ACCEPTANCE_FAILED, touch
# nothing.
#
# Preview channels (new): one operator-managed file per branch,
# $CICD/channels/tianji-preview-<slug>.branch, whose content is the branch
# name. Each preview is a web-only container on its own loopback port in
# its own compose project (tianji-preview-<slug>), attached to the stable
# network so /api/ proxies to the ALREADY-ACCEPTED stable sealed backend.
# Previews NEVER build a sealed API image, so the sealed-acceptance gate
# cannot be bypassed through a preview. A preview's health gate is: GHCR
# image pull + web /health (rag_ready:true via the stable backend) +
# frontend 200 + docker inspect image match. Failure rolls back to that
# preview's previous healthy web image only; stable is never touched.
# Capacity: at most MAX_PREVIEWS previews (default 5); beyond that, new
# previews are refused, never evicting an existing preview.
# Recovery: the systemd timer re-runs this agent; every channel
# reconciles only when its head SHA differs from recorded state, so a
# post-resume run is idempotent and deploys exactly the changed channels.
#
# All paths below are operator environment overrides; defaults match the
# tj-core-01 machine layout and are operator configuration, not secrets.
# This script contains no secrets and no private knowledge.
set -uo pipefail

BASE=${BASE:-/data/workspace/platform-deploy}
PRIV=${PRIV:-$BASE/projects/tianji-private-knowledge}
PUB=${PUB:-$BASE/projects/tianji-knowledge-base}
SNAP=${SNAP:-$BASE/secure/tianji-knowledge}
CICD=${CICD:-$BASE/cicd}
STATE=${STATE:-$CICD/state}
EVID=${EVID:-$BASE/deployment-evidence/tj-core-01}
LOG=${LOG:-$EVID/deploys.log}
SCRIPT_DIR=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
PREVIEW_COMPOSE=${PREVIEW_COMPOSE:-$SCRIPT_DIR/deploy-preview-compose.yml}
API_DB_OVERRIDE=${API_DB_OVERRIDE:-$CICD/deploy-api-db-override.yml}
PREVIEW_PORT_START=${PREVIEW_PORT_START:-8101}
MAX_PREVIEWS=${MAX_PREVIEWS:-5}
TIANJI_PREVIEW_NETWORK=${TIANJI_PREVIEW_NETWORK:-tianji_tianji-private-net}
# Build-dir + acceptance-batch retention (Scheme A, 2026-11-17; approved
# 2026-12-08): operator configuration, not secrets. RETENTION_DRY_RUN=1
# lists what would be deleted without deleting anything (first-run
# validation before automatic execution). The R1 protected set (current +
# previous + in-flight build) is at most 3 by construction, and protection
# always takes priority over count, so no keep-count cap is needed.
RETENTION_WARN_GB=${RETENTION_WARN_GB:-5}
RETENTION_DRY_RUN=${RETENTION_DRY_RUN:-0}
RETENTION_LOCK=${RETENTION_LOCK:-$CICD/retention.lock}
BUILD_RETENTION_ROOT=${BUILD_RETENTION_ROOT:-$BASE/build}
ACCEPT_ROOT=${ACCEPT_ROOT:-$(cd "$BASE/.." 2>/dev/null && pwd || true)}
ACCEPT_KEEP_COMPLETED=${ACCEPT_KEEP_COMPLETED:-3}
ACCEPT_ARCHIVE_ROOT=${ACCEPT_ARCHIVE_ROOT:-$EVID/acceptance-archive}
mkdir -p "$STATE" "$CICD/env" "$CICD/build" "$CICD/channels" "$EVID"
exec 9>"$CICD/agent-tj.lock"
flock -n 9 || exit 0
touch "$CICD/DEPLOYING-TJ"; trap 'rm -f "$CICD/DEPLOYING-TJ"' EXIT

jlog() {
  python3 - "$@" <<'PYEOF'
import json,sys,datetime
keys=["project","channel","branch","sha","image","port","result","detail"]
d=dict(zip(keys,sys.argv[1:9])); d["ts"]=datetime.datetime.now().astimezone().isoformat()
print(json.dumps(d,ensure_ascii=False))
PYEOF
}
log() { local line; line=$(jlog "$@"); echo "$line" >> "$LOG"; echo "$line"; }

# Disk guard: docker data lives on the root fs on this machine; build
# dirs live on /data. Both need headroom before a build starts.
ensure_disk_tj() {
  local free_root free_data
  free_root=$(df -BG --output=avail / | tail -1 | tr -dc 0-9)
  if [ "${free_root:-0}" -lt 5 ]; then docker builder prune -af --keep-storage 256MB >/dev/null 2>&1; docker image prune -f >/dev/null 2>&1; fi
  free_root=$(df -BG --output=avail / | tail -1 | tr -dc 0-9)
  free_data=$(df -BG --output=avail /data | tail -1 | tr -dc 0-9)
  [ "${free_root:-0}" -ge 4 ] && [ "${free_data:-0}" -ge 2 ]
}
prune_after_build() { docker builder prune -f --keep-storage 512MB >/dev/null 2>&1 || true; }

# --- Build-dir retention (Scheme A, 2026-11-17; approved 2026-12-08) ---
# $BASE/build holds one sealed-build dir per SHA (cicd-tianji-<7-char
# sha>, created by tianji/build-sealed-for.sh). The docker-prune guard
# never touches them, so they accumulate (~300MB each) until /data hits
# the 2GB hard floor. Two hooks manage them (post-deploy prune,
# pre-deploy space prune); both are best-effort and never fail a deploy
# (they log and return 0 on any internal error).
#
# Protected set (R1), always from trusted-machine $STATE files, never
# hardcoded SHAs: the current deployed SHA, the previous healthy pair
# (the rollback target), the in-flight SHA, and any dir a running
# process is using. Rollback itself never reads a build dir (R6, verified
# on tj-core-01: rollback restores the previous image pair from $STATE
# only; a deleted build dir costs at most a re-bundle, never a rollback).
# Scope: ONLY first-level cicd-tianji-* directories under $BASE/build.
# Other first-level entries (tianji-update-* work dirs, web build dirs,
# stray files) are foreign to this retention logic and are never touched.
# A single retention lock ($CICD/retention.lock) serializes all retention
# work; the agent's global flock already serializes whole agent runs.

# Prints the trailing hex run of a SHA or image tag (>= 7 chars), or
# nothing. API tags carry the SHA after the last '-'
# (tianji-api:cicd-<channel>-<8 hex>); web tags after the last ':'
# (ghcr.io/hellomrduan/tianji-web:<40 hex>).
retention_hex_suffix() { # $1 = sha or image ref
  local ref=${1:-} suffix
  suffix=${ref##*:}; suffix=${suffix##*-}
  case "$suffix" in
    *[!0-9a-f]*|'') return 1 ;;
  esac
  [ "${#suffix}" -ge 7 ] || return 1
  printf '%s\n' "$suffix"
}

# Maps a full SHA or an image tag to its sealed-build dir name
# (cicd-tianji-<first 7 hex chars>), or nothing when the input carries
# no usable SHA. Release tags (sealed-*/static-*, 7-char suffixes) map
# to nothing.
retention_dir_name() { # $1 = sha or image ref
  local suffix
  suffix=$(retention_hex_suffix "$1" || true)
  [ -n "$suffix" ] || return 1
  [ "${#suffix}" -ge 8 ] || return 1
  printf 'cicd-tianji-%s\n' "${suffix:0:7}"
}

# True when two SHAs (full or short) denote the same commit: either is a
# prefix of the other.
retention_sha_matches() { # $1 $2 = hex SHAs
  local a=${1:-} b=${2:-}
  [ -n "$a" ] && [ -n "$b" ] || return 1
  case "$a" in "$b"*) return 0 ;; esac
  case "$b" in "$a"*) return 0 ;; esac
  return 1
}

# Prints the protected build-dir names (R1), one per line. Sources: this
# channel's and the stable channel's $STATE files (current SHA, current
# pair), the previous pair passed by the caller (post-deploy only; empty
# before a deploy), and the in-flight SHA.
retention_protected_names() { # $1=channel $2=inflight $3=prev_api $4=prev_web
  local channel=${1:-} inflight=${2:-} prev_api=${3:-} prev_web=${4:-}
  local f s name
  for f in "$STATE/tianji-$channel.sha" "$STATE/tianji-$channel.api-image" \
           "$STATE/tianji-$channel.web-image" "$STATE/tianji-prerelease.sha" \
           "$STATE/tianji-prerelease.api-image" "$STATE/tianji-prerelease.web-image"; do
    [ -f "$f" ] || continue
    s=$(cat "$f" 2>/dev/null || true)
    [ -n "$s" ] || continue
    name=$(retention_dir_name "$s" || true)
    [ -n "$name" ] && printf '%s\n' "$name"
  done
  for s in "$prev_api" "$prev_web" "$inflight"; do
    [ -n "$s" ] || continue
    name=$(retention_dir_name "$s" || true)
    [ -n "$name" ] && printf '%s\n' "$name"
  done
}

# True when the build-dir basename $2 is in the protected set right now
# (fresh $STATE read on every call). Used by retention_delete_list to
# re-verify each item immediately before removal: a dir enumerated as
# deletable may have been promoted to current/previous/in-flight by a
# concurrent deploy writing $STATE after enumeration. $1=channel,
# $2=basename, $3=inflight, $4=prev_api, $5=prev_web.
retention_name_protected() {
  local channel=${1:-} name=${2:-} inflight=${3:-} prev_api=${4:-} prev_web=${5:-}
  [ -n "$name" ] || return 1
  # No -q: grep -q exits on the first match, so the producer would die
  # of SIGPIPE on its next write and, under pipefail, the pipeline would
  # report 141 instead of grep's 0. Reading to the end avoids that.
  retention_protected_names "$channel" "$inflight" "$prev_api" "$prev_web" | grep -xF "$name" >/dev/null
}

# True when $1 is a mount point (mountpoint(1) when present, else /proc/mounts).
retention_is_mountpoint() { # $1 = path
  local p=$1
  if command -v mountpoint >/dev/null 2>&1; then
    mountpoint -q "$p" 2>/dev/null
    return $?
  fi
  awk -v p="$p" '$2==p {found=1} END {exit !found}' /proc/mounts 2>/dev/null
}

# True when some running process has $1 as its cwd or an open fd under it
# (R1.4: a dir a running build/deploy agent is using is never deleted).
retention_in_use() { # $1 = dir
  local d=$1 pid link fd
  for pid in /proc/[0-9]*; do
    [ -d "$pid" ] || continue
    link=$(readlink "$pid/cwd" 2>/dev/null || true)
    case "$link" in "$d"|"$d"/*) return 0 ;; esac
    for fd in "$pid"/fd/*; do
      [ -e "$fd" ] || continue
      link=$(readlink "$fd" 2>/dev/null || true)
      case "$link" in "$d"|"$d"/*) return 0 ;; esac
    done
  done
  return 1
}

# Prints deletable build-dir paths, oldest mtime first. Applies every R5
# check: only first-level cicd-tianji-<hex, >=7 chars> entries under the
# build root, real directories (never symlinks), not mount points, not in
# use, and not in the protected set. $1 = protected names, newline-separated.
retention_candidates() { # $1 = protected names
  local protected=$1 root=${BUILD_RETENTION_ROOT:-$BASE/build}
  local d name suffix
  [ -d "$root" ] || return 0
  [ -L "$root" ] && return 0
  find "$root" -mindepth 1 -maxdepth 1 -type d -name 'cicd-tianji-*' -printf '%T@ %p\n' 2>/dev/null \
    | sort -n | cut -d' ' -f2- | while IFS= read -r d; do
    [ -d "$d" ] || continue
    [ -L "$d" ] && continue
    name=$(basename "$d")
    suffix=${name#cicd-tianji-}
    case "$suffix" in *[!0-9a-f]*|'') continue ;; esac
    [ "${#suffix}" -ge 7 ] || continue
    if printf '%s\n' "$protected" | grep -qxF "$name" 2>/dev/null; then continue; fi
    retention_is_mountpoint "$d" && continue
    retention_in_use "$d" && continue
    printf '%s\n' "$d"
  done
}

# Deletes the build dirs listed on stdin (one path per line),
# re-verifying each immediately before removal (real dir, not a symlink,
# not a mount point, not in use, and still not in the protected set --
# the last check re-reads $STATE fresh per item, so a dir promoted by a
# concurrent deploy after enumeration is never deleted). Logs the
# deletion list, freed bytes and df before/after to deploys.log.
# $1 = channel, $2 = result label, $3 = in-flight SHA/tag (may be empty),
# $4 = previous api image (may be empty), $5 = previous web image (may be
# empty). Honors RETENTION_DRY_RUN (lists only, deletes nothing). Always
# returns 0.
retention_delete_list() { # $1=channel $2=label $3=inflight $4=prev_api $5=prev_web; dir paths on stdin
  local channel=$1 label=$2 inflight=${3:-} prev_api=${4:-} prev_web=${5:-}
  local d size freed=0 deleted="" n=0 df_before df_after
  df_before=$(df -h / /data 2>/dev/null | tr '\n' ';' || true)
  while IFS= read -r d; do
    [ -n "$d" ] || continue
    [ -d "$d" ] || continue
    if [ -L "$d" ]; then log tianji "$channel" "" "" "" "" RETENTION_SKIP "refused symlink $d"; continue; fi
    if retention_is_mountpoint "$d"; then log tianji "$channel" "" "" "" "" RETENTION_SKIP "refused mount point $d"; continue; fi
    if retention_in_use "$d"; then log tianji "$channel" "" "" "" "" RETENTION_SKIP "refused in-use dir $d"; continue; fi
    if retention_name_protected "$channel" "$(basename "$d")" "$inflight" "$prev_api" "$prev_web"; then
      log tianji "$channel" "" "" "" "" RETENTION_SKIP "now protected $d; skipping"
      continue
    fi
    size=$(du -sb "$d" 2>/dev/null | cut -f1 || true)
    size=${size:-0}
    case "$size" in *[!0-9]*|'') size=0 ;; esac
    if [ "${RETENTION_DRY_RUN:-0}" = "1" ]; then
      deleted="${deleted}${deleted:+, }$d"; freed=$((freed + size)); n=$((n+1))
      continue
    fi
    if rm -rf -- "$d" 2>/dev/null; then
      deleted="${deleted}${deleted:+, }$d"; freed=$((freed + size)); n=$((n+1))
    else
      log tianji "$channel" "" "" "" "" RETENTION_FAILED "could not remove $d"
    fi
  done
  df_after=$(df -h / /data 2>/dev/null | tr '\n' ';' || true)
  if [ "$n" -gt 0 ]; then
    if [ "${RETENTION_DRY_RUN:-0}" = "1" ]; then
      log tianji "$channel" "" "" "" "" "${label}_DRY_RUN" "would remove $n build dir(s) ($((freed/1048576))MB): $deleted; df before: $df_before; df after: $df_after"
    else
      log tianji "$channel" "" "" "" "" "$label" "removed $n build dir(s) ($((freed/1048576))MB): $deleted; df before: $df_before; df after: $df_after"
    fi
  fi
  return 0
}

# Free space on /data in whole GB (same df form as ensure_disk_tj).
retention_free_data_gb() {
  df -BG --output=avail /data 2>/dev/null | tail -1 | tr -dc 0-9
}

# Runs a retention worker ($2.. are passed through) with the retention
# lock held. If another retention run holds the lock, logs
# RETENTION_SKIPPED and returns 0 (a skipped cleanup never fails a
# deploy). $1 = channel (for the log).
retention_with_lock() { # $1=channel $2=worker $3..=args
  local channel=$1 worker=$2; shift 2
  local lockf=${RETENTION_LOCK:-$CICD/retention.lock}
  if ! exec 10>"$lockf" 2>/dev/null; then
    log tianji "$channel" "" "" "" "" RETENTION_FAILED "cannot open retention lock $lockf"
    return 0
  fi
  if ! flock -n 10 2>/dev/null; then
    log tianji "$channel" "" "" "" "" RETENTION_SKIPPED "another retention run holds $lockf; skipping"
    exec 10>&-
    return 0
  fi
  "$worker" "$@"
  local rc=$?
  exec 10>&-
  return $rc
}

# Post-deploy hook (R2): after a successful DEPLOYED, keep only the
# protected set; delete every other cicd-tianji-* build dir, oldest first.
# $1=channel $2=inflight $3=prev_api $4=prev_web. Always returns 0.
_prune_build_dirs_post() {
  local channel=$1 inflight=${2:-} prev_api=${3:-} prev_web=${4:-}
  local protected cands
  protected=$(retention_protected_names "$channel" "$inflight" "$prev_api" "$prev_web" | sort -u)
  cands=$(retention_candidates "$protected")
  if [ -z "$cands" ]; then
    log tianji "$channel" "" "" "" "" RETENTION_NOTHING "no non-protected build dirs to remove"
    return 0
  fi
  printf '%s\n' "$cands" | retention_delete_list "$channel" RETENTION_CLEANUP "$inflight" "$prev_api" "$prev_web"
  return 0
}
prune_build_dirs_post() { retention_with_lock "$1" _prune_build_dirs_post "$@"; }

# Pre-deploy hook (R3): while /data is below the 5GB warning level,
# delete the oldest unprotected build dir, then stop. The caller re-runs
# ensure_disk_tj afterwards; the hard floors still fail closed.
# $1=channel $2=inflight. Always returns 0.
_prune_build_dirs_for_space() {
  local channel=$1 inflight=${2:-}
  local free_data protected cands oldest last_oldest="" last_free=-1
  free_data=$(retention_free_data_gb)
  while [ "${free_data:-0}" -lt "${RETENTION_WARN_GB:-5}" ]; do
    protected=$(retention_protected_names "$channel" "$inflight" "" "" | sort -u)
    cands=$(retention_candidates "$protected")
    if [ -z "$cands" ]; then
      log tianji "$channel" "" "" "" "" RETENTION_SPACE_NONE "no deletable build dirs; /data still below ${RETENTION_WARN_GB:-5}GB"
      return 0
    fi
    oldest=$(printf '%s\n' "$cands" | head -1)
    [ -n "$oldest" ] || return 0
    if [ "$oldest" = "$last_oldest" ] && [ "$free_data" = "$last_free" ]; then
      log tianji "$channel" "" "" "" "" RETENTION_SPACE_STUCK "no progress deleting $oldest; stopping space prune"
      return 0
    fi
    last_oldest=$oldest; last_free=$free_data
    printf '%s\n' "$oldest" | retention_delete_list "$channel" RETENTION_SPACE "$inflight" "" ""
    free_data=$(retention_free_data_gb)
  done
  return 0
}
prune_build_dirs_for_space() { retention_with_lock "$1" _prune_build_dirs_for_space "$@"; }

# --- Acceptance-batch retention (same Scheme A; added 2026-12-08) ---
# Sealed-acceptance batches live in first-level directories
# tj-accept-repro[0-9]* under the workspace root ($BASE/..). Each batch
# holds a public-code checkout (code/, reproducible from git) plus unique
# evidence (accept logs, diagnostics, driver scripts). A batch is
# "completed" when an accept-*.log inside it carries a terminal outcome
# line (OFFLINE ACCEPTANCE SUCCESSFUL / FAILED); anything else (running,
# interrupted, never started, no log) is incomplete and force-protected.
# Regular retention keeps the newest 3 completed batches; older completed
# batches are archived first (evidence copied to
# $EVID/acceptance-archive/<batch>/ and verified by count/size/SHA256)
# and only then deleted. The checkout itself is never archived (it is
# reproducible from the recorded public SHA). Batches for the current or
# previous deployed SHA, and batches with a dirty checkout, are
# force-protected ahead of the count limit. Nothing outside
# tj-accept-repro[0-9]* directories is ever touched by this section.
# Mutex: the retention lock serializes cleanups; a live acceptance run
# (accept_offline.py in any process command line) makes the whole
# acceptance prune skip; every batch is re-verified immediately before
# deletion, so an acceptance that starts mid-cleanup is still protected.

# Prints the terminal outcome of a batch dir: SUCCESS, FAILED, or INCOMPLETE.
acceptance_batch_outcome() { # $1 = batch dir
  local d=$1
  [ -d "$d" ] || { printf 'INCOMPLETE\n'; return 0; }
  if grep -q "OFFLINE ACCEPTANCE SUCCESSFUL" "$d"/accept-*.log 2>/dev/null; then printf 'SUCCESS\n'; return 0; fi
  if grep -q "OFFLINE ACCEPTANCE FAILED" "$d"/accept-*.log 2>/dev/null; then printf 'FAILED\n'; return 0; fi
  printf 'INCOMPLETE\n'
}

# Prints the batch's public SHA (full when the result JSON embedded in
# the accept log carries it, else the short SHA from the accept log
# filename), or nothing when neither is determinable.
acceptance_batch_sha() { # $1 = batch dir
  local d=$1 f base sha
  sha=$(grep -hoE '"public_sha": *"[^"]+"' "$d"/accept-*.log 2>/dev/null | head -1 | grep -oE '[0-9a-f]{40}' || true)
  [ -n "$sha" ] && { printf '%s\n' "$sha"; return 0; }
  for f in "$d"/accept-*.log "$d"/accept-*.out; do
    [ -f "$f" ] || continue
    base=$(basename "$f")
    sha=${base#accept-}; sha=${sha%.*}
    case "$sha" in *[!0-9a-f]*|'') continue ;; esac
    printf '%s\n' "$sha"
    return 0
  done
  return 1
}

# Completion time of a batch: newest mtime (epoch) among its accept logs, or empty.
acceptance_batch_completed_at() { # $1 = batch dir
  local d=$1 t
  t=$(stat -c %Y "$d"/accept-*.log 2>/dev/null | sort -n | tail -1 || true)
  [ -n "$t" ] && printf '%s\n' "$t"
}

# The trusted manifest SHA256 for a batch: from the result JSON embedded
# in the accept log when present, else from the trusted-acceptance
# record, else "unknown".
acceptance_manifest_sha() { # $1 = batch dir
  local d=$1 s
  s=$(grep -hoE '"knowledge_manifest_sha256": *"[^"]+"' "$d"/accept-*.log 2>/dev/null | head -1 | grep -oE '[0-9a-f]{64}' || true)
  [ -n "$s" ] && { printf '%s\n' "$s"; return 0; }
  s=$(grep -oE '[0-9a-f]{64}' "$CICD/env/trusted-acceptance" 2>/dev/null | head -1 || true)
  [ -n "$s" ] && { printf '%s\n' "$s"; return 0; }
  printf 'unknown\n'
}

# True when an acceptance run is currently executing on this machine
# (accept_offline.py in any process command line).
acceptance_running() {
  local c
  for c in /proc/[0-9]*/cmdline; do
    [ -r "$c" ] || continue
    if tr '\0' ' ' < "$c" 2>/dev/null | grep -q "accept_offline.py"; then return 0; fi
  done
  return 1
}

# True when the batch's code checkout has uncommitted changes (a dirty
# checkout must never be deleted: it may hold work not in any commit).
# Batches without a git checkout are not dirty by this check.
acceptance_code_dirty() { # $1 = batch dir
  local d=$1
  [ -d "$d/code/.git" ] || return 1
  [ -n "$(git -C "$d/code" status --porcelain 2>/dev/null || true)" ]
}

# True when the batch is force-protected: incomplete, for the current or
# previous deployed SHA, or with a dirty checkout. $STATE is the source
# for deployed SHAs (never hardcoded). $1 = batch dir.
acceptance_is_protected() { # $1 = batch dir
  local d=$1 outcome sha f s tok
  outcome=$(acceptance_batch_outcome "$d")
  [ "$outcome" = "INCOMPLETE" ] && return 0
  sha=$(acceptance_batch_sha "$d" || true)
  if [ -n "$sha" ]; then
    for f in "$STATE"/tianji-*.sha "$STATE"/tianji-*.api-image "$STATE"/tianji-*.web-image; do
      [ -f "$f" ] || continue
      s=$(cat "$f" 2>/dev/null || true)
      [ -n "$s" ] || continue
      tok=$(retention_hex_suffix "$s" || true)
      [ -n "$tok" ] || continue
      retention_sha_matches "$sha" "$tok" && return 0
    done
  fi
  acceptance_code_dirty "$d" && return 0
  return 1
}

# Prints the batch's evidence files (relative to the batch dir), one per
# line: everything except the reproducible code/ checkout. Symlinks are
# never followed and never listed (their targets are not batch evidence).
acceptance_evidence_files() { # $1 = batch dir
  local d=$1
  find "$d" -type f ! -path "$d/code/*" -printf '%P\n' 2>/dev/null | sort
}

# Archives one completed batch's evidence into
# $EVID/acceptance-archive/<batch>/ and verifies the archive by
# count/size/SHA256 against the sources. Writes archive-manifest.json
# into the archive dir. Returns 0 only when the archive is complete and
# verified; on any failure it logs RETENTION_ARCHIVE_FAILED, removes a
# partial archive, and returns 1 (the caller must then refuse deletion).
acceptance_archive_batch() { # $1 = batch dir; 0 = archived+verified
  local d=$1 name sha outcome archive_dir manifest_sha
  name=$(basename "$d")
  sha=$(acceptance_batch_sha "$d" || true)
  outcome=$(acceptance_batch_outcome "$d")
  if [ "$outcome" = "INCOMPLETE" ]; then
    log tianji retention "" "" "" "" RETENTION_ARCHIVE_FAILED "refused to archive incomplete batch $d"
    return 1
  fi
  archive_dir=${ACCEPT_ARCHIVE_ROOT:-$EVID/acceptance-archive}/$name
  manifest_sha=$(acceptance_manifest_sha "$d" || true)
  if ( acceptance_archive_body "$d" "$archive_dir" "$name" "$sha" "$outcome" "$manifest_sha" ); then
    return 0
  fi
  log tianji retention "" "" "" "" RETENTION_ARCHIVE_FAILED "archive verification failed for $d; batch left intact"
  rm -rf -- "$archive_dir" 2>/dev/null || true
  return 1
}

# The archive body (runs in a subshell; exit 1 on any failure so the
# caller can remove a partial archive). $1=batch dir, $2=archive dir,
# $3=batch name, $4=sha, $5=outcome, $6=manifest sha.
acceptance_archive_body() {
  local d=$1 archive_dir=$2 name=$3 sha=$4 outcome=$5 manifest_sha=$6
  local tmp_list tmp_files rel src dst src_sha src_size dst_sha dst_size
  local count=0 v_count=0 json_src="" json_name="" j
  tmp_list=$(mktemp) || exit 1
  tmp_files=$(mktemp) || exit 1
  trap 'rm -f "$tmp_list" "$tmp_files" "$tmp_files.src"' EXIT
  # Evidence JSON from $EVID when present and matching this batch.
  if [ -n "$sha" ]; then
    for j in "$EVID"/acceptance-"${sha:0:8}"*.json; do
      [ -f "$j" ] || continue
      if grep -q "\"public_sha\": *\"$sha" "$j" 2>/dev/null; then json_src=$j; json_name=$(basename "$j"); break; fi
    done
  fi
  mkdir -p "$archive_dir" || exit 1
  acceptance_evidence_files "$d" > "$tmp_files" || exit 1
  # Copy each source file, recording its size+SHA256 first (so the
  # verification compares the archive against the live sources, not
  # against a manifest derived from the copies).
  while IFS= read -r rel; do
    [ -n "$rel" ] || continue
    src="$d/$rel"
    [ -f "$src" ] || exit 1
    [ -L "$src" ] && exit 1
    src_sha=$(sha256sum "$src" 2>/dev/null | awk '{print $1}' || true)
    src_size=$(stat -c %s "$src" 2>/dev/null || true)
    [ -n "$src_sha" ] && [ -n "$src_size" ] || exit 1
    mkdir -p "$archive_dir/$(dirname "$rel")" || exit 1
    cp -p -- "$src" "$archive_dir/$rel" || exit 1
    printf '%s %s %s\n' "$src_sha" "$src_size" "$rel" >> "$tmp_list"
    count=$((count+1))
  done < "$tmp_files"
  if [ -n "$json_src" ]; then
    # Avoid clobbering a batch file of the same name.
    [ -e "$archive_dir/$json_name" ] && json_name="result-$json_name"
    src_sha=$(sha256sum "$json_src" 2>/dev/null | awk '{print $1}' || true)
    src_size=$(stat -c %s "$json_src" 2>/dev/null || true)
    [ -n "$src_sha" ] && [ -n "$src_size" ] || exit 1
    cp -p -- "$json_src" "$archive_dir/$json_name" || exit 1
    printf '%s %s %s\n' "$src_sha" "$src_size" "$json_name" >> "$tmp_list"
    count=$((count+1))
  fi
  # Verify: every source file present in the archive with the same
  # size+SHA256, and no extra files in the archive.
  # NOTE: no IFS= prefix here -- with IFS empty, read would put the
  # whole line in src_sha and leave rel empty, so no file would ever
  # verify. Default IFS splits the three fields; rel (last) keeps any
  # spaces in the filename.
  while read -r src_sha src_size rel; do
    [ -n "$rel" ] || continue
    dst="$archive_dir/$rel"
    [ -f "$dst" ] || exit 1
    dst_sha=$(sha256sum "$dst" 2>/dev/null | awk '{print $1}' || true)
    dst_size=$(stat -c %s "$dst" 2>/dev/null || true)
    [ "$dst_sha" = "$src_sha" ] && [ "$dst_size" = "$src_size" ] || exit 1
    v_count=$((v_count+1))
  done < "$tmp_list"
  [ "$v_count" = "$count" ] || exit 1
  find "$archive_dir" -type f ! -name 'archive-manifest.json' -printf '%P\n' 2>/dev/null | sort > "$tmp_files" || exit 1
  cut -d' ' -f3- "$tmp_list" | sort > "$tmp_files.src" || exit 1
  cmp -s "$tmp_files" "$tmp_files.src" || exit 1
  # Write the archive manifest (verified values only), then a final
  # readability pass over the manifest and every archived file.
  python3 - "$archive_dir/archive-manifest.json" "$name" "$sha" "$outcome" "$manifest_sha" "$json_name" "$tmp_list" <<'PYEOF' || exit 1
import json,sys,datetime
out, name, sha, outcome, manifest_sha, json_name, lst = sys.argv[1:8]
files=[]
for line in open(lst):
    parts=line.rstrip("\n").split(" ",2)
    if len(parts)==3:
        files.append({"name":parts[2],"size":int(parts[1]),"sha256":parts[0]})
d={"batch":name,"public_sha":sha,"outcome":outcome,
   "knowledge_manifest_sha256":manifest_sha,
   "result_json":json_name if json_name else None,
   "files":files,"file_count":len(files),
   "archived_at":datetime.datetime.now(datetime.timezone.utc).isoformat()}
json.dump(d,open(out,"w"),ensure_ascii=False,indent=1)
PYEOF
  sha256sum "$archive_dir/archive-manifest.json" >/dev/null 2>&1 || exit 1
  # Same as above: default IFS so the three fields split (see note).
  while read -r _s _z rel; do
    [ -n "$rel" ] || continue
    sha256sum "$archive_dir/$rel" >/dev/null 2>&1 || exit 1
  done < "$tmp_list"
  rm -f "$tmp_list" "$tmp_files" "$tmp_files.src"
  log tianji retention "" "" "" "" RETENTION_ARCHIVED "batch $name archived+verified ($count files, outcome $outcome)"
  exit 0
}

# Deletes one archived batch dir, re-verifying immediately before removal:
# still completed, still archived+verified, not protected, real dir, not
# a symlink, not a mount point, no acceptance running. Returns 0 only
# when the dir is gone (or was already gone); 1 when refused.
acceptance_delete_batch() { # $1 = batch dir
  local d=$1 name outcome size df_before df_after
  name=$(basename "$d")
  [ -d "$d" ] || return 0
  if [ -L "$d" ]; then log tianji retention "" "" "" "" RETENTION_SKIP "refused symlink $d"; return 1; fi
  if retention_is_mountpoint "$d"; then log tianji retention "" "" "" "" RETENTION_SKIP "refused mount point $d"; return 1; fi
  if acceptance_running; then log tianji retention "" "" "" "" RETENTION_SKIP "acceptance running; refused $d"; return 1; fi
  outcome=$(acceptance_batch_outcome "$d")
  if [ "$outcome" = "INCOMPLETE" ]; then log tianji retention "" "" "" "" RETENTION_SKIP "refused incomplete batch $d"; return 1; fi
  if acceptance_is_protected "$d"; then log tianji retention "" "" "" "" RETENTION_SKIP "refused protected batch $d"; return 1; fi
  if [ "${RETENTION_DRY_RUN:-0}" = "1" ]; then
    log tianji retention "" "" "" "" RETENTION_ACCEPTANCE_DRY_RUN "would archive+remove batch $name (outcome $outcome)"
    return 0
  fi
  # The archive must exist and still verify against the live sources.
  if ! acceptance_archive_batch "$d"; then
    log tianji retention "" "" "" "" RETENTION_SKIP "archive not verified for $d; refusing deletion"
    return 1
  fi
  df_before=$(df -h / /data 2>/dev/null | tr '\n' ';' || true)
  size=$(du -sb "$d" 2>/dev/null | cut -f1 || true)
  size=${size:-0}
  case "$size" in *[!0-9]*|'') size=0 ;; esac
  if rm -rf -- "$d" 2>/dev/null; then
    df_after=$(df -h / /data 2>/dev/null | tr '\n' ';' || true)
    log tianji retention "" "" "" "" RETENTION_ACCEPTANCE "removed batch $name ($((size/1048576))MB, outcome $outcome); df before: $df_before; df after: $df_after"
    return 0
  fi
  log tianji retention "" "" "" "" RETENTION_FAILED "could not remove $d"
  return 1
}

# Lists completed acceptance batches (dir paths), newest first by
# completion time (newest accept-log mtime). Only first-level
# tj-accept-repro[0-9]* directories under ACCEPT_ROOT.
acceptance_completed_batches() {
  local root=${ACCEPT_ROOT:-}
  local d outcome at
  [ -n "$root" ] && [ -d "$root" ] || return 0
  [ -L "$root" ] && return 0
  for d in "$root"/tj-accept-repro[0-9]*; do
    [ -d "$d" ] || continue
    [ -L "$d" ] && continue
    outcome=$(acceptance_batch_outcome "$d")
    [ "$outcome" = "INCOMPLETE" ] && continue
    at=$(acceptance_batch_completed_at "$d" || true)
    [ -n "$at" ] || continue
    printf '%s %s\n' "$at" "$d"
  done | sort -rn | cut -d' ' -f2-
}

# Post-deploy hook: keep the newest ACCEPT_KEEP_COMPLETED completed
# batches; archive+delete the rest (protected batches are kept beyond
# the count). Always returns 0.
_prune_acceptance_post() {
  local keep=${ACCEPT_KEEP_COMPLETED:-3} i=0 d tmp
  if acceptance_running; then
    log tianji retention "" "" "" "" RETENTION_SKIPPED "acceptance running; skipping acceptance-batch prune"
    return 0
  fi
  tmp=$(mktemp) || return 0
  acceptance_completed_batches > "$tmp" || true
  while IFS= read -r d; do
    [ -n "$d" ] || continue
    i=$((i+1))
    [ "$i" -le "$keep" ] && continue
    if acceptance_is_protected "$d"; then
      log tianji retention "" "" "" "" RETENTION_SKIP "protected batch $d kept beyond keep-count"
      continue
    fi
    acceptance_delete_batch "$d" || true
  done < "$tmp"
  rm -f "$tmp"
  return 0
}
prune_acceptance_post() { retention_with_lock retention _prune_acceptance_post; }

# Pre-deploy hook: while /data is below the 5GB warning level, archive
# and delete the oldest completed batch beyond the keep-count, then stop.
# The caller re-runs ensure_disk_tj afterwards; the hard floors still
# fail closed. Always returns 0.
_prune_acceptance_for_space() {
  local free_data keep=${ACCEPT_KEEP_COMPLETED:-3} list total cands d
  local last_oldest="" last_free=-1 tmpc
  free_data=$(retention_free_data_gb)
  while [ "${free_data:-0}" -lt "${RETENTION_WARN_GB:-5}" ]; do
    if acceptance_running; then
      log tianji retention "" "" "" "" RETENTION_SKIPPED "acceptance running; skipping acceptance-batch space prune"
      return 0
    fi
    list=$(acceptance_completed_batches)
    [ -n "$list" ] || return 0
    total=$(printf '%s\n' "$list" | wc -l)
    [ "$total" -gt "$keep" ] || return 0
    cands=$(printf '%s\n' "$list" | tac | head -n $((total - keep)))
    [ -n "$cands" ] || return 0
    tmpc=$(mktemp) || return 0
    printf '%s\n' "$cands" > "$tmpc"
    d=""
    while IFS= read -r cand; do
      if acceptance_is_protected "$cand"; then
        log tianji retention "" "" "" "" RETENTION_SKIP "protected batch $cand kept"
        continue
      fi
      d=$cand
      break
    done < "$tmpc"
    rm -f "$tmpc"
    [ -n "$d" ] || return 0
    if [ "$d" = "$last_oldest" ] && [ "$free_data" = "$last_free" ]; then
      log tianji retention "" "" "" "" RETENTION_SPACE_STUCK "no progress deleting $d; stopping acceptance space prune"
      return 0
    fi
    last_oldest=$d; last_free=$free_data
    acceptance_delete_batch "$d" || true
    free_data=$(retention_free_data_gb)
  done
  return 0
}
prune_acceptance_for_space() { retention_with_lock retention _prune_acceptance_for_space; }
# Audit-DB override (TJ-027.1 wiring for TJ-026.5): the sealed api runs
# read-only as user 10001 with no volumes in the private compose, and its
# audit DB default path is relative (resolves to read-only /opt/tianji), so
# a fresh sealed image crashes at startup (fail-fast, by design). The
# override pins the DB to a host bind mount the operator prepares once
# (mkdir + chown 10001:10001; see PREVIEW_DEPLOY_AGENT.md). It is generated
# here, not shipped as a separate template, so it exists before EVERY stable
# up call, deploy or rollback; a write failure aborts loudly instead of
# running up without the mount.
ensure_api_db_override() {
  cat > "$API_DB_OVERRIDE" <<'EOF'
services:
  tianji-api:
    environment:
      - TIANJI_ADMIN_DB_PATH=/var/lib/tianji/tianji_admin.db
    volumes:
      - /data/workspace/platform-deploy/data/tianji-admin:/var/lib/tianji:rw
EOF
  [ -s "$API_DB_OVERRIDE" ]
}
gh_head() { git ls-remote "https://github.com/HelloMrDuan/$1.git" "refs/heads/$2" 2>/dev/null | cut -f1; }

ACCEPT_RAN=0
offline_accept() { # $1 = exact public sha. Runs the full offline suite at
  # most once per SHA (success cached as evidence JSON; failure throttled
  # to one run per 30 min). Returns 0 only on a verified SUCCESS evidence
  # whose public_sha and knowledge_manifest_sha256 match this SHA and the
  # independently recorded trusted manifest SHA256.
  local sha=$1 tsha ev out fmark
  tsha=$(grep -oE '[0-9a-f]{64}' "$CICD/env/trusted-acceptance" 2>/dev/null | head -1)
  [ -n "$tsha" ] || return 1
  ev="$EVID/acceptance-$sha.json"
  if [ -f "$ev" ] && python3 - "$ev" "$sha" "$tsha" <<'PYEOF'
import json,sys
try:
  d=json.load(open(sys.argv[1]))
except Exception:
  sys.exit(1)
ok = (d.get("result")=="SUCCESS" and d.get("mode")=="offline-controlled"
      and d.get("public_sha")==sys.argv[2]
      and d.get("knowledge_manifest_sha256")==sys.argv[3]
      and d.get("suite")=="all")
sys.exit(0 if ok else 1)
PYEOF
  then return 0; fi
  fmark="$STATE/accept-failed-$sha"
  if [ -f "$fmark" ] && [ $(( $(date +%s) - $(stat -c %Y "$fmark") )) -lt 1800 ]; then return 1; fi
  git -C "$PUB" fetch -q origin || return 1
  git -C "$PUB" checkout -q --detach "$sha" || return 1
  [ "$(git -C "$PUB" rev-parse HEAD)" = "$sha" ] || return 1
  out="$CICD/build/acceptance-$sha.out"
  ACCEPT_RAN=1
  local py=python3
  [ -x "$CICD/env/accept-venv/bin/python" ] && py="$CICD/env/accept-venv/bin/python"
  ( cd "$PUB" && "$py" scripts/accept_offline.py --public-code "$PUB" \
      --expected-sha "$sha" --knowledge-snapshot "$SNAP" \
      --trusted-manifest-sha256 "$tsha" --suite all ) > "$out" 2>&1
  local rc=$?
  python3 - "$out" "$ev" <<'PYEOF'
import json,sys
txt=open(sys.argv[1],errors="replace").read()
dec=json.JSONDecoder(); best=None
for i,ch in enumerate(txt):
  if ch=="{":
    try:
      obj,_=dec.raw_decode(txt[i:])
    except Exception:
      continue
    if isinstance(obj,dict) and obj.get("result")=="SUCCESS": best=obj
if best is None: sys.exit(1)
json.dump(best,open(sys.argv[2],"w"),ensure_ascii=False,indent=1)
PYEOF
  if [ "$rc" -eq 0 ] && [ -f "$ev" ] && python3 - "$ev" "$sha" "$tsha" <<'PYEOF'
import json,sys
try:
  d=json.load(open(sys.argv[1]))
except Exception:
  sys.exit(1)
ok = (d.get("result")=="SUCCESS"
      and d.get("mode")=="offline-controlled"
      and d.get("public_sha")==sys.argv[2]
      and d.get("knowledge_manifest_sha256")==sys.argv[3]
      and d.get("suite")=="all")
sys.exit(0 if ok else 1)
PYEOF
  then
    rm -f "$fmark"
    return 0
  fi
  rm -f "$ev"
  touch "$fmark"
  return 1
}

deploy_tianji() { # channel branch port envfile projargs
  local channel=$1 br=$2 port=$3 envf=$4 proj=$5
  local sha cur api_img web_img used_web prev_api prev_web ok i pin
  # Stable-channel protection (hard rule, TJ-027.1 preview evolution):
  # the prerelease channel IS the stable service on port 8080. It accepts
  # main only. Any attempt to point it at another branch is refused and
  # logged (once per day, like the other operator markers); the running
  # service is untouched. Preview branches must use deploy_preview below,
  # never this path.
  if [ "$channel" = "prerelease" ] && [ "$br" != "main" ]; then
    local rmarker="$STATE/tianji-prerelease-refused-$(date +%F)"
    [ -f "$rmarker" ] || { touch "$rmarker"; log tianji "$channel" "$br" "" "" "$port" REFUSED "stable channel accepts main only; branch $br refused; running service untouched"; }
    return 0
  fi
  if [ -f "$CICD/channels/tianji-$channel.paused" ]; then
    local marker="$STATE/tianji-$channel-paused-$(date +%F)"
    [ -f "$marker" ] || { touch "$marker"; log tianji "$channel" "$br" "" "" "$port" PAUSED "channel paused by operator; running service untouched"; }
    return 0
  fi
  # Preflight: without the private clone (read-only deploy key), neither
  # the sealed build nor its knowledge source can run. Fail closed.
  if [ ! -d "$PRIV/.git" ]; then
    local bmarker="$STATE/tianji-blocked-clone-$(date +%F)"
    [ -f "$bmarker" ] || { touch "$bmarker"; log tianji "$channel" "$br" "" "" "$port" BLOCKED "private repo clone missing on tj-core-01 (no .git at $PRIV); add the read-only deploy key and clone to activate auto-deploy; running service untouched"; }
    return 0
  fi
  # Preflight: offline acceptance prerequisites (public clone, controlled
  # knowledge snapshot, independently recorded trusted manifest SHA256).
  if [ ! -d "$PUB/.git" ] || [ ! -d "$SNAP" ] || [ ! -s "$CICD/env/trusted-acceptance" ]; then
    local amarker="$STATE/tianji-blocked-accept-$(date +%F)"
    [ -f "$amarker" ] || { touch "$amarker"; log tianji "$channel" "$br" "" "" "$port" BLOCKED "offline acceptance prerequisites missing (public clone / knowledge snapshot / trusted manifest record); running service untouched"; }
    return 0
  fi
  sha=$(gh_head tianji-knowledge-base "$br"); [ -n "$sha" ] || { log tianji "$channel" "$br" "" "" "$port" FAILED "ls-remote failed"; return; }
  cur=$(cat "$STATE/tianji-$channel.sha" 2>/dev/null || true)
  [ "$sha" = "$cur" ] && return 0
  ACCEPT_RAN=0
  if ! offline_accept "$sha"; then
    [ "$ACCEPT_RAN" = 1 ] && log tianji "$channel" "$br" "$sha" "" "$port" ACCEPTANCE_FAILED "offline acceptance (accept_offline.py --suite all vs trusted manifest) did not pass; see cicd/build/acceptance-$sha.out; running service untouched"
    return
  fi
  log tianji "$channel" "$br" "$sha" "" "$port" ACCEPTED "offline acceptance SUCCESS (evidence: deployment-evidence/tj-core-01/acceptance-$sha.json)"
  # Retention (Scheme A, R3): if /data is below the 5GB warning level,
  # drop the oldest unprotected build dirs and the oldest archived
  # acceptance batches first, then re-run the guard below. The hard
  # floors are unchanged and still fail closed.
  prune_build_dirs_for_space "$channel" "$sha" || true
  prune_acceptance_for_space || true
  ensure_disk_tj || { log tianji "$channel" "$br" "$sha" "" "$port" FAILED "disk guard: insufficient free space on / or /data after prune"; return; }
  api_img="tianji-api:cicd-$channel-${sha:0:8}"
  web_img="ghcr.io/hellomrduan/tianji-web:$sha"; used_web="$web_img"
  "$BASE/tianji/build-sealed-for.sh" "$sha" "$api_img" >>"$CICD/build/tianji-build.log" 2>&1 \
    || { log tianji "$channel" "$br" "$sha" "" "$port" FAILED "sealed build/verify/smoke failed"; return; }
  pin=$(grep "sealed ok sha=$sha" "$CICD/build/tianji-build.log" | tail -1 | grep -oE 'pin=[0-9a-f]{64}' | cut -d= -f2)
  [ -n "$pin" ] || { log tianji "$channel" "$br" "$sha" "" "$port" FAILED "sealed build did not report a PIN"; return; }
  if ! docker pull "$web_img" >/dev/null 2>&1; then
    log tianji "$channel" "$br" "$sha" "$web_img" "$port" WAITING_IMAGE "GHCR image unavailable; running service untouched"
    return 0
  fi
  prune_after_build
  prev_api=$(cat "$STATE/tianji-$channel.api-image" 2>/dev/null || echo tianji-api:sealed-82b119e)
  prev_web=$(cat "$STATE/tianji-$channel.web-image" 2>/dev/null || echo tianji-web:static-82b119e)
  printf "TIANJI_PRIVATE_API_IMAGE=%s\nTIANJI_PUBLIC_WEB_IMAGE=%s\nTIANJI_HOST_PORT=%s\n" "$api_img" "$web_img" "$port" > "$envf"; chmod 600 "$envf"
  ensure_api_db_override || { log tianji "$channel" "$br" "$sha" "$api_img" "$port" FAILED "cannot write api db override $API_DB_OVERRIDE; running service untouched"; return; }
  ( cd "$PRIV" && docker compose -f deploy/compose.yml -f "$API_DB_OVERRIDE" --env-file "$envf" $proj up -d >/dev/null 2>&1 )
  ok=0; for i in $(seq 1 40); do sleep 2
    curl -sf -m 3 "http://127.0.0.1:$port/health" 2>/dev/null | grep -q '"rag_ready":true' && { ok=1; break; }
  done
  local actual_web actual_api
  actual_web=$(docker inspect tianji-tianji-web-1 --format '{{.Config.Image}}' 2>/dev/null || true)
  actual_api=$(docker inspect tianji-tianji-api-1 --format '{{.Config.Image}}' 2>/dev/null || true)
  if [ "$ok" = 1 ] && [ "$actual_web" = "$web_img" ] && [ "$actual_api" = "$api_img" ] && curl -sf -m 10 -X POST "http://127.0.0.1:$port/api/v1/public/execute" -H 'Content-Type: application/json' \
      -d '{"domain":"bazi","input":{"year_ganzhi":"庚午","month_ganzhi":"壬午","day_ganzhi":"甲子","hour_ganzhi":"甲子"}}' 2>/dev/null | grep -q '"pillars"'; then
    echo "$sha" > "$STATE/tianji-$channel.sha"; echo "$api_img" > "$STATE/tianji-$channel.api-image"; echo "$web_img" > "$STATE/tianji-$channel.web-image"
    log tianji "$channel" "$br" "$sha" "$api_img" "$port" DEPLOYED "health+bazi ok; port $port; web=$used_web; pin=$pin"
    # Retention: keep ONLY the just-deployed pair and the previous
    # healthy pair among agent-created tags. Release tags (sealed-*/
    # static-*) and the protected rollback pair are never matched here.
    local img_ref
    for img_ref in $(docker images --format '{{.Repository}}:{{.Tag}}' | grep -E '^tianji-api:cicd-' || true); do
      if [ "$img_ref" != "$api_img" ] && [ "$img_ref" != "$prev_api" ]; then docker rmi "$img_ref" >/dev/null 2>&1 || true; fi
    done
    for img_ref in $(docker images --format '{{.Repository}}:{{.Tag}}' | grep -E '^ghcr\.io/hellomrduan/tianji-web:' || true); do
      if [ "$img_ref" != "$web_img" ] && [ "$img_ref" != "$prev_web" ]; then docker rmi "$img_ref" >/dev/null 2>&1 || true; fi
    done
    # Build-dir + acceptance-batch retention (Scheme A, R2): after a
    # successful deploy, keep only the protected build dirs and the
    # newest 3 completed acceptance batches. Best effort: never fails
    # the deploy.
    prune_build_dirs_post "$channel" "$sha" "$prev_api" "$prev_web" || true
    prune_acceptance_post || true
    return
  fi
  printf "TIANJI_PRIVATE_API_IMAGE=%s\nTIANJI_PUBLIC_WEB_IMAGE=%s\nTIANJI_HOST_PORT=%s\n" "$prev_api" "$prev_web" "$port" > "$envf"; chmod 600 "$envf"
  ensure_api_db_override || { log tianji "$channel" "$br" "$sha" "$api_img" "$port" FAILED "health gate failed and rollback aborted: cannot write api db override $API_DB_OVERRIDE; running service still on failed $api_img, operator must restore $prev_api manually"; return; }
  ( cd "$PRIV" && docker compose -f deploy/compose.yml -f "$API_DB_OVERRIDE" --env-file "$envf" $proj up -d >/dev/null 2>&1 )
  log tianji "$channel" "$br" "$sha" "$api_img" "$port" FAILED_ROLLED_BACK "health/business gate failed; restored $prev_api"
}

# ---- Preview channels (TJ-027.1 evolution; additive only) ----

slugify_branch() { # $1 = branch or filename fragment -> safe slug
  printf '%s' "$1" | tr '[:upper:]' '[:lower:]' | sed -e 's/[^a-z0-9_.-]/-/g' -e 's/^[^a-z0-9_]*//' -e 's/[-._]*$//'
}

assign_preview_port() { # $1 = slug; prints the port. On first assignment
  # it records $STATE/tianji-preview-$slug.port. Returns 1 when the
  # capacity guard refuses a new preview (no port, no eviction).
  local slug=$1 existing p used f count
  existing=$(cat "$STATE/tianji-preview-$slug.port" 2>/dev/null || true)
  if [ -n "$existing" ]; then echo "$existing"; return 0; fi
  count=0
  for f in "$STATE"/tianji-preview-*.port; do [ -f "$f" ] && count=$((count+1)); done
  if [ "$count" -ge "${MAX_PREVIEWS:-5}" ]; then return 1; fi
  local start=${PREVIEW_PORT_START:-8101}
  p=$start
  while [ $((p - start)) -lt "${MAX_PREVIEWS:-5}" ]; do
    used=0
    for f in "$STATE"/tianji-preview-*.port; do
      [ -f "$f" ] || continue
      [ "$(cat "$f" 2>/dev/null)" = "$p" ] && { used=1; break; }
    done
    if [ "$used" = 0 ]; then echo "$p" > "$STATE/tianji-preview-$slug.port"; echo "$p"; return 0; fi
    p=$((p+1))
  done
  return 1
}

deploy_preview() { # $1 = slug, $2 = branch. Web-only preview: never builds
  # a sealed API image, never touches stable env/state/project.
  local slug=$1 br=$2
  local port envf proj sha cur web_img prev_web ok i actual
  # Guards: main belongs to the stable channel, and the stable channel
  # name prerelease can never be a preview. An empty/unsafe slug is
  # refused rather than guessed.
  if [ "$br" = "main" ] || [ "$slug" = "prerelease" ] || [ -z "$slug" ]; then
    log tianji "preview-$slug" "$br" "" "" "" REFUSED "preview refused: main and the stable channel name prerelease are never previews; running service untouched"
    return 0
  fi
  if [ -f "$CICD/channels/tianji-preview-$slug.paused" ]; then
    local marker="$STATE/tianji-preview-$slug-paused-$(date +%F)"
    [ -f "$marker" ] || { touch "$marker"; log tianji "preview-$slug" "$br" "" "" "" PAUSED "preview channel paused by operator; running preview untouched"; }
    return 0
  fi
  if ! port=$(assign_preview_port "$slug"); then
    local cmarker="$STATE/tianji-preview-$slug-capacity-$(date +%F)"
    [ -f "$cmarker" ] || { touch "$cmarker"; log tianji "preview-$slug" "$br" "" "" "" CAPACITY_REFUSED "preview capacity reached (MAX_PREVIEWS=${MAX_PREVIEWS:-5}); no new preview created and no existing preview evicted"; }
    return 0
  fi
  envf="$CICD/env/tianji-preview-$slug.env"
  proj="tianji-preview-$slug"
  sha=$(gh_head tianji-knowledge-base "$br"); [ -n "$sha" ] || { log tianji "preview-$slug" "$br" "" "" "$port" FAILED "ls-remote failed"; return; }
  cur=$(cat "$STATE/tianji-preview-$slug.sha" 2>/dev/null || true)
  [ "$sha" = "$cur" ] && return 0
  # Preview gate: GHCR web image only. The preview web container joins
  # the stable network, so /api/ proxies to the already-accepted stable
  # sealed backend; the backend is by construction the accepted version
  # and the sealed-acceptance gate cannot be bypassed through a preview.
  ensure_disk_tj || { log tianji "preview-$slug" "$br" "$sha" "" "$port" FAILED "disk guard: insufficient free space after prune"; return; }
  web_img="ghcr.io/hellomrduan/tianji-web:$sha"
  if ! docker pull "$web_img" >/dev/null 2>&1; then
    log tianji "preview-$slug" "$br" "$sha" "$web_img" "$port" WAITING_IMAGE "GHCR image unavailable; running preview untouched"
    return 0
  fi
  prev_web=$(cat "$STATE/tianji-preview-$slug.web-image" 2>/dev/null || true)
  printf "TIANJI_PUBLIC_WEB_IMAGE=%s\nTIANJI_HOST_PORT=%s\n" "$web_img" "$port" > "$envf"; chmod 600 "$envf"
  docker compose -p "$proj" -f "$PREVIEW_COMPOSE" --env-file "$envf" up -d >/dev/null 2>&1
  ok=0; for i in $(seq 1 40); do sleep 2
    curl -sf -m 3 "http://127.0.0.1:$port/health" 2>/dev/null | grep -q '"rag_ready":true' && { ok=1; break; }
  done
  actual=$(docker inspect "tianji-preview-$slug-tianji-web-1" --format '{{.Config.Image}}' 2>/dev/null || true)
  if [ "$ok" = 1 ] && [ "$actual" = "$web_img" ] && curl -sf -m 3 "http://127.0.0.1:$port/" >/dev/null 2>&1; then
    echo "$sha" > "$STATE/tianji-preview-$slug.sha"; echo "$web_img" > "$STATE/tianji-preview-$slug.web-image"
    log tianji "preview-$slug" "$br" "$sha" "$web_img" "$port" DEPLOYED "preview health ok (via stable sealed backend); port $port"
    # First successful deploy of this preview: publish its loopback port
    # so it gets a public URL. Best effort only: a publish failure is
    # logged and never breaks the deploy; the marker stays absent so the
    # next successful deploy retries.
    if [ ! -f "$STATE/tianji-preview-$slug.published" ]; then
      if command -v instabox-port >/dev/null 2>&1; then
        if instabox-port publish "$port" >/dev/null 2>&1; then
          touch "$STATE/tianji-preview-$slug.published"
          log tianji "preview-$slug" "$br" "$sha" "$web_img" "$port" PUBLISHED "instabox-port publish $port ok"
        else
          log tianji "preview-$slug" "$br" "$sha" "$web_img" "$port" PUBLISH_NOTE "instabox-port publish $port failed; preview still deployed on loopback; publish manually"
        fi
      else
        log tianji "preview-$slug" "$br" "$sha" "$web_img" "$port" PUBLISH_NOTE "instabox-port not found on this machine; preview deployed on loopback only"
      fi
    fi
    # Retention: keep ONLY the just-deployed and the previous healthy web
    # image for this preview. Never -f: images in use by running
    # containers (including stable) cannot be removed this way.
    local img_ref
    for img_ref in $(docker images --format '{{.Repository}}:{{.Tag}}' | grep -E '^ghcr\.io/hellomrduan/tianji-web:' || true); do
      if [ "$img_ref" != "$web_img" ] && [ "$img_ref" != "$prev_web" ]; then docker rmi "$img_ref" >/dev/null 2>&1 || true; fi
    done
    return
  fi
  if [ -n "$prev_web" ]; then
    printf "TIANJI_PUBLIC_WEB_IMAGE=%s\nTIANJI_HOST_PORT=%s\n" "$prev_web" "$port" > "$envf"; chmod 600 "$envf"
    docker compose -p "$proj" -f "$PREVIEW_COMPOSE" --env-file "$envf" up -d >/dev/null 2>&1
    log tianji "preview-$slug" "$br" "$sha" "$web_img" "$port" FAILED_ROLLED_BACK "preview health gate failed; restored $prev_web; stable untouched"
  else
    docker compose -p "$proj" -f "$PREVIEW_COMPOSE" --env-file "$envf" down >/dev/null 2>&1
    log tianji "preview-$slug" "$br" "$sha" "$web_img" "$port" FAILED "preview health gate failed and no previous healthy preview exists; preview removed; stable untouched"
  fi
}

main() {
  local br
  br=$(cat "$CICD/channels/tianji-prerelease.branch" 2>/dev/null || echo main)
  deploy_tianji prerelease "$br" 8080 "$CICD/env/tianji-prerelease.env" ""
  # Preview channels: one operator-managed file per branch,
  # $CICD/channels/tianji-preview-<slug>.branch, whose content is the
  # branch name. Adding a file enables a preview; removing it stops
  # reconciliation (the container keeps running until removed manually).
  # Recovery after a machine resume needs nothing special: the systemd
  # timer re-runs this agent, and each channel reconciles only when its
  # head SHA differs from recorded state (idempotent).
  local bf slug pbr
  for bf in "$CICD"/channels/tianji-preview-*.branch; do
    [ -f "$bf" ] || continue
    slug=$(basename "$bf" .branch); slug=${slug#tianji-preview-}
    slug=$(slugify_branch "$slug")
    [ -n "$slug" ] || continue
    pbr=$(cat "$bf" 2>/dev/null || true)
    [ -n "$pbr" ] || continue
    deploy_preview "$slug" "$pbr"
  done
}

# Run main only when executed, not when sourced (the simulation harness
# sources this file to test deploy_preview and the guards directly).
if [ "${BASH_SOURCE[0]:-$0}" = "$0" ]; then
  main "$@"
fi
