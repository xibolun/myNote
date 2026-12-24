#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
out=${1:-"$PWD/public"}
if [[ -e "$out" ]] && [[ -n "$(ls -A "$out")" ]]; then
  echo 'Use a new or empty build directory.' >&2
  exit 1
fi
if ! hugo version 2>/dev/null | grep -q 'v0\.111\.3[-+]'; then
  echo 'This build needs Hugo 0.111.3. See README.md.' >&2
  exit 1
fi
node --check assets/site.js
hugo --destination "$out" --environment production --printPathWarnings
# Hugo aliases redirect HTML only. Keep old RSS readers subscribed too.
for pair in tags/go:tags/golang tags/prometheues:tags/prometheus categories/tools:categories/tool posts:post; do
  cp "$out/${pair#*:}/index.xml" "$out/${pair%:*}/index.xml"
done
touch "$out/.nojekyll"
python3 scripts/check.py "$out" "${@:2}"
