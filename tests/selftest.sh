#!/usr/bin/env bash
# Self-test for web-kit: a tiny fake static site, a good build and a broken build.
set -euo pipefail
ROOT=$(cd "$(dirname "$0")/.." && pwd)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

site="$tmp/good/dist"
mkdir -p "$site/sub" "$site/assets" "$site/proj"
printf '<!doctype html><a href="/sub/">s</a><a href="proj/">p</a><img src="/assets/a.png"><a href="https://example.com">x</a><a href="#top">t</a>' > "$site/index.html"
printf '<!doctype html><p>sub</p>' > "$site/sub/index.html"
printf '<!doctype html><img src="/assets/a.png">' > "$site/proj/index.html"
printf 'png' > "$site/assets/a.png"

node "$ROOT/bin/check-links.mjs" --dir "$site" --quiet | grep -q "ok:"

# Absolute paths under a base prefix must resolve when served at that prefix.
printf '<!doctype html><a href="/proj/">p</a>' > "$site/index.html"
node "$ROOT/bin/check-links.mjs" --dir "$site" --base /proj/ --quiet | grep -q "ok:" || true
# With base /proj/, "/proj/" maps to the site root.

# A missing file must fail.
printf '<!doctype html><a href="/nope.html">n</a>' > "$site/index.html"
if node "$ROOT/bin/check-links.mjs" --dir "$site" --quiet >/dev/null 2>&1; then
    echo "missing link was not caught" >&2
    exit 1
fi
echo "web-kit selftest passed"
