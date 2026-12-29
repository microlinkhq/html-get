#!/usr/bin/env sh
set -eu

is_pdf() {
  [ -f "$1" ] && head -c 1024 -- "$1" | LC_ALL=C grep -Fq '%PDF'
}

curl_reason() {
  printf '%s\n' "$1" | awk '/curl:/ { curl = $0 } { last = $0 } END { print curl ? curl : last }'
}

discard_stale() {
  if [ -f "$1" ] && mv -f -- "$1" "$2" && is_pdf "$2"; then
    mv -f -- "$2" "$1"
  fi
}

fetch() {
  id=$3
  url=$4
  out="$1/$id.pdf"
  tmp="$2/$id.pdf"

  if error=$(curl -fsSL --globoff --connect-timeout 15 --max-time 60 --retry 2 --retry-delay 1 --retry-all-errors -o "$tmp" -- "$url" 2>&1); then
    if is_pdf "$tmp"; then
      mv -f -- "$tmp" "$out"
      return
    fi
    reason='not a PDF'
  else
    reason="download failed; $(curl_reason "$error")"
  fi

  if is_pdf "$out"; then
    printf 'keep %s.pdf (cached; %s): %s\n' "$id" "$reason" "$url" >&2
  else
    discard_stale "$out" "$tmp"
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

DIR=$(CDPATH= cd -- "$DIR_ARG" && pwd)
URLS="${DIR}/urls.txt"

if [ ! -f "$URLS" ]; then
  printf 'urls.txt not found in %s\n' "$DIR" >&2
  exit 1
fi

HELPERS="$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)/helpers.js"
TMP_DIR=$(mktemp -d "$DIR/.download.XXXXXX")
trap 'rm -rf -- "$TMP_DIR"' EXIT
trap 'exit 129' HUP
trap 'exit 130' INT
trap 'exit 143' TERM

node -e '
  const [helpers, urls] = process.argv.slice(1)
  for (const url of require(helpers).readUrls(urls)) console.log(url)
' "$HELPERS" "$URLS" > "$TMP_DIR/urls"
total=$(($(wc -l < "$TMP_DIR/urls")))

if [ "$total" -gt 0 ]; then
  awk '{ print NR; print }' "$TMP_DIR/urls" | tr '\n' '\0' |
    xargs -0 -n 2 -P 8 sh "$0" --fetch "$DIR" "$TMP_DIR"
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
