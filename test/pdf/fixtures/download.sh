#!/usr/bin/env sh
set -eu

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

TMP_DIR=$(mktemp -d)
cleanup() {
  rm -rf -- "$TMP_DIR"
}
trap cleanup EXIT
trap 'cleanup; trap - INT; kill -INT $$' INT
trap 'cleanup; trap - TERM; kill -TERM $$' TERM

is_pdf() {
  [ -f "$1" ] && head -c 1024 -- "$1" | LC_ALL=C grep -aFq '%PDF'
}

total=$(awk '{ sub(/\r$/, "") } NF { n++ } END { print n + 0 }' "$URLS")

if [ "$total" -gt 0 ]; then
  awk '{ sub(/\r$/, "") } NF { n++; printf "%d%c%s%c", n, 0, $1, 0 }' "$URLS" | \
    FIXTURES_DIR="$DIR" FIXTURES_TMP="$TMP_DIR" xargs -0 -n 2 -P 8 sh -c '
      set -eu
      id=$1
      url=$2
      out="$FIXTURES_DIR/$id.pdf"
      tmp="$FIXTURES_TMP/$id.pdf"

      is_pdf() {
        [ -f "$1" ] && head -c 1024 -- "$1" | LC_ALL=C grep -aFq "%PDF"
      }

      if curl -fsL --connect-timeout 15 --max-time 60 --retry 2 --retry-delay 1 -o "$tmp" -- "$url"; then
        if is_pdf "$tmp"; then
          mv -f -- "$tmp" "$out"
          exit 0
        fi
        reason="not a PDF"
      else
        reason="download failed"
      fi

      rm -f -- "$tmp"
      if is_pdf "$out"; then
        printf "keep %s.pdf (cached; %s): %s\n" "$id" "$reason" "$url" >&2
      else
        rm -f -- "$out"
        printf "skip %s.pdf (%s): %s\n" "$id" "$reason" "$url" >&2
      fi
    ' _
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
