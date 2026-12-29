#!/usr/bin/env sh
set -eu

is_pdf() {
  [ -f "$1" ] && head -c 1024 -- "$1" | LC_ALL=C grep -Fq '%PDF'
}

curl_reason() {
  printf '%s\n' "$1" | awk '/curl:/ { curl = $0 } { last = $0 } END { print curl ? curl : last }'
}

promote_pdf() {
  [ ! -d "$2" ] || return 1
  mv -f -- "$1" "$2"
}

check_or_discard() {
  if is_pdf "$1"; then
    return 0
  fi
  if [ -f "$1" ]; then
    rm -f -- "$1"
  fi
  return 1
}

run_locked() {
  lock=$1
  shift
  (
    acq_pid=
    stop_code=
    lock_cleanup() {
      if [ -n "$acq_pid" ]; then
        kill -TERM "$acq_pid" 2>/dev/null || true
        wait "$acq_pid" 2>/dev/null || true
        acq_pid=
      fi
    }
    trap lock_cleanup EXIT
    trap 'stop_code=129' HUP
    trap 'stop_code=130' INT
    trap 'stop_code=143' TERM

    exec 9>>"$lock"
    if command -v flock >/dev/null 2>&1; then
      flock 9 2>/dev/null &
    elif command -v lockf >/dev/null 2>&1; then
      lockf -s 9 2>/dev/null &
    elif command -v perl >/dev/null 2>&1; then
      perl -MFcntl=:flock -e 'open my $fh, ">>&=", 9 or die $!; flock $fh, LOCK_EX or die $!' 2>/dev/null &
    else
      exit 125
    fi
    acq_pid=$!
    [ -z "$stop_code" ] || exit "$stop_code"
    trap 'exit 129' HUP
    trap 'exit 130' INT
    trap 'exit 143' TERM
    [ -z "$stop_code" ] || exit "$stop_code"
    wait "$acq_pid" || exit 1
    acq_pid=
    "$@"
  ) &
  child_pid=$!
  rc=0
  wait "$child_pid" || rc=$?
  child_pid=
  return "$rc"
}

fetch() {
  dir=$1
  tmp_dir=$2
  id=$3
  url=$4
  out="$dir/$id.pdf"
  tmp="$tmp_dir/$id.pdf"
  lock="$dir/.lock"
  pid_file="$tmp_dir/pid.$$"
  child_pid=

  worker_cleanup() {
    if [ -n "$child_pid" ]; then
      kill -TERM "$child_pid" 2>/dev/null || true
      wait "$child_pid" 2>/dev/null || true
      child_pid=
    fi
    rm -f -- "$pid_file"
  }
  trap worker_cleanup EXIT
  trap 'exit 129' HUP
  trap 'exit 130' INT
  trap 'exit 143' TERM

  printf '%s\n' "$$" > "$pid_file"
  [ ! -e "$tmp_dir/stop" ] || exit 143

  curl -fsSL --globoff --connect-timeout 15 --max-time 60 --retry 2 --retry-delay 1 --retry-all-errors -o "$tmp" -- "$url" 2>"$tmp.err" &
  child_pid=$!
  if wait "$child_pid"; then
    child_pid=
    if [ -d "$out" ]; then
      reason='destination is a directory'
    elif is_pdf "$tmp"; then
      rc=0
      run_locked "$lock" promote_pdf "$tmp" "$out" || rc=$?
      if [ "$rc" -eq 0 ]; then
        return
      fi
      if [ "$rc" -eq 125 ] && promote_pdf "$tmp" "$out"; then
        return
      fi
      if [ -d "$out" ]; then
        reason='destination is a directory'
      else
        reason='failed to save fixture'
      fi
    else
      reason='not a PDF'
    fi
  else
    child_pid=
    error=$(cat "$tmp.err" 2>/dev/null || true)
    reason="download failed; $(curl_reason "$error")"
  fi

  if is_pdf "$out" || run_locked "$lock" check_or_discard "$out"; then
    printf 'keep %s.pdf (cached; %s): %s\n' "$id" "$reason" "$url" >&2
  else
    printf 'skip %s.pdf (%s): %s\n' "$id" "$reason" "$url" >&2
  fi
}

if [ "${1:-}" = --fetch ]; then
  shift
  fetch "$@"
  exit
fi

DIR_ARG="${1:-$(dirname -- "$0")}"
if [ ! -d "$DIR_ARG" ]; then
  printf 'directory not found: %s\n' "$DIR_ARG" >&2
  exit 1
fi

DIR=$(CDPATH='' cd -- "$DIR_ARG" && pwd)
URLS="${DIR}/urls.txt"

if [ ! -f "$URLS" ]; then
  printf 'urls.txt not found in %s\n' "$DIR" >&2
  exit 1
fi

HELPERS="$(CDPATH='' cd -- "$(dirname -- "$0")/.." && pwd)/helpers.js"
TMP_DIR=$(mktemp -d "$DIR/.download.XXXXXX")
XARGS_PID=

cleanup() {
  if [ -n "$XARGS_PID" ]; then
    : > "$TMP_DIR/stop"
    kill -TERM "$XARGS_PID" 2>/dev/null || true
    for pid_file in "$TMP_DIR"/pid.*; do
      [ -f "$pid_file" ] || continue
      worker_pid=$(cat "$pid_file" 2>/dev/null || true)
      [ -n "$worker_pid" ] && kill -TERM "$worker_pid" 2>/dev/null || true
    done
    wait "$XARGS_PID" 2>/dev/null || true
    waited=0
    while [ "$waited" -lt 20 ]; do
      alive=0
      for pid_file in "$TMP_DIR"/pid.*; do
        [ -f "$pid_file" ] || continue
        worker_pid=$(cat "$pid_file" 2>/dev/null || true)
        if [ -n "$worker_pid" ] && kill -0 "$worker_pid" 2>/dev/null; then
          alive=1
          kill -TERM "$worker_pid" 2>/dev/null || true
        fi
      done
      [ "$alive" -eq 0 ] && break
      waited=$((waited + 1))
      sleep 0.05
    done
    XARGS_PID=
  fi
  rm -rf -- "$TMP_DIR"
}
trap cleanup EXIT
trap 'exit 129' HUP
trap 'exit 130' INT
trap 'exit 143' TERM

node -e '
  const [helpers, urls] = process.argv.slice(1)
  for (const url of require(helpers).readUrls(urls)) console.log(url)
' "$HELPERS" "$URLS" > "$TMP_DIR/urls"
total=$(($(wc -l < "$TMP_DIR/urls")))

if [ "$total" -gt 0 ]; then
  awk '{ print NR; print }' "$TMP_DIR/urls" | tr '\n' '\0' > "$TMP_DIR/args"
  xargs -0 -n 2 -P 8 sh "$0" --fetch "$DIR" "$TMP_DIR" < "$TMP_DIR/args" &
  XARGS_PID=$!
  wait "$XARGS_PID"
  XARGS_PID=
fi

ok=0
id=1
while [ "$id" -le "$total" ]; do
  if is_pdf "$DIR/$id.pdf"; then
    ok=$((ok + 1))
  fi
  id=$((id + 1))
done

missing=$((total - ok))
printf 'Ready %d/%d PDFs (%d missing)\n' "$ok" "$total" "$missing" >&2
[ "$total" -eq 0 ] || [ "$ok" -gt 0 ]
