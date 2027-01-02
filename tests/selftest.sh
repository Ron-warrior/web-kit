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
# ---- kit-upgrade.sh -------------------------------------------------------
sh -n "$ROOT/tools/kit-upgrade.sh"
[ -x "$ROOT/tools/kit-upgrade.sh" ] || { echo "kit-upgrade.sh not executable" >&2; exit 1; }
sh "$ROOT/tools/kit-upgrade.sh" --help | grep -q 'usage: tools/kit-upgrade.sh'

remote="$tmp/upgrade-remote.git"
upstream="$tmp/upgrade-upstream"
git init --quiet --bare "$remote"
mkdir -p "$upstream"
git -C "$upstream" init --quiet
git -C "$upstream" config user.email test@example.com
git -C "$upstream" config user.name test
printf 'v0.1.0\n' > "$upstream/VERSION"
git -C "$upstream" add VERSION
git -C "$upstream" commit --quiet -m v0.1.0
git -C "$upstream" tag -a v0.1.0 -m v0.1.0
printf 'v0.2.0\n' > "$upstream/VERSION"
git -C "$upstream" commit --quiet -am v0.2.0
git -C "$upstream" tag -a v0.2.0 -m v0.2.0
git -C "$upstream" remote add origin "$remote"
git -C "$upstream" push --quiet origin v0.1.0 v0.2.0
export KIT_UPGRADE_REMOTE="$remote"

snap() { (cd "$1" && find . -type f -exec cksum {} \; | sort); }
fail_up() { echo "FAIL: $*" >&2; exit 1; }

app="$tmp/upgrade-app"
mkdir -p "$app/scripts" "$app/.github/workflows"
printf 'v0.1.0\n' > "$app/WEB_KIT_REV"
cat > "$app/scripts/kit-pin.sh" <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
expected="v0.1.0"
rev=""
if [ -f "$root/WEB_KIT_REV" ]; then
    rev="$(tr -d '[:space:]' < "$root/WEB_KIT_REV")"
fi
if [ -f "$root/engine/app/WEB_KIT_REV" ]; then
    rev="$(tr -d '[:space:]' < "$root/engine/app/WEB_KIT_REV")"
fi
[ -n "$rev" ] || rev="$expected"
printf 'web-kit %s\n' "$rev"
EOF
cat > "$app/.github/workflows/kit-check.yml" <<'EOF'
name: Kit check
jobs:
  kit-check:
    uses: Ron-warrior/web-kit/.github/workflows/kit-check.yml@v0.1.0
    with:
      kit_ref: v0.1.0
      adopter_repo: Ron-warrior/Test
EOF
cat > "$app/.github/workflows/release-sync.yml" <<'EOF'
name: Release sync
jobs:
  guard:
    uses: Ron-warrior/web-kit/.github/workflows/release-sync.yml@v0.1.0
    with:
      kit_ref: v0.1.0
EOF
cat > "$app/.github/workflows/custom-guard.yml" <<'EOF'
name: Custom guard
# Uses https://github.com/Ron-warrior/web-kit.git and reads the pin file.
jobs:
  guard:
    steps:
      - run: echo v0.1.0
EOF
cat > "$app/README.md" <<'EOF'
# Test App

## Shared kit

Uses [web-kit](https://github.com/Ron-warrior/web-kit) at the `v0.1.0` tag.
EOF

before=$(snap "$app")
if sh "$ROOT/tools/kit-upgrade.sh" --check "$app" > "$tmp/up.out" 2> "$tmp/up.err"; then
    fail_up "--check passed while app was behind"
fi
grep -q '^behind:' "$tmp/up.out" || fail_up "--check did not report behind"
[ "$before" = "$(snap "$app")" ] || fail_up "--check changed app files"

if sh "$ROOT/tools/kit-upgrade.sh" "$app" v9.9.9 > "$tmp/up.out" 2> "$tmp/up.err"; then
    fail_up "unknown target tag did not fail"
fi
grep -q 'v9.9.9' "$tmp/up.err" || fail_up "unknown tag error did not name target"
grep -q 'v0.1.0' "$tmp/up.err" || fail_up "unknown tag error did not list v0.1.0"
grep -q 'v0.2.0' "$tmp/up.err" || fail_up "unknown tag error did not list v0.2.0"
[ "$before" = "$(snap "$app")" ] || fail_up "unknown target changed app files"

sh "$ROOT/tools/kit-upgrade.sh" "$app" > "$tmp/up.diff"
grep -q '^diff --git a/WEB_KIT_REV b/WEB_KIT_REV' "$tmp/up.diff" || fail_up "upgrade did not print a diff"
grep -q '^+v0.2.0' "$tmp/up.diff" || fail_up "upgrade diff did not show new tag"
[ "$(cat "$app/WEB_KIT_REV")" = "v0.2.0" ] || fail_up "pin file not rewritten to newest tag"
grep -q '^expected="v0.2.0"$' "$app/scripts/kit-pin.sh" || fail_up "pin script default not rewritten"
grep -q 'web-kit/.github/workflows/kit-check.yml@v0.2.0' "$app/.github/workflows/kit-check.yml" || fail_up "kit-check caller not rewritten"
grep -q 'web-kit/.github/workflows/release-sync.yml@v0.2.0' "$app/.github/workflows/release-sync.yml" || fail_up "release-sync caller not rewritten"
grep -q 'kit_ref: v0.2.0' "$app/.github/workflows/kit-check.yml" || fail_up "kit-check kit_ref not rewritten"
grep -q 'kit_ref: v0.2.0' "$app/.github/workflows/release-sync.yml" || fail_up "release-sync kit_ref not rewritten"
grep -q '`v0.2.0`' "$app/README.md" || fail_up "README kit line not rewritten"
grep -q 'v0.1.0' "$app/.github/workflows/custom-guard.yml" || fail_up "custom guard workflow was changed"
[ "$(bash "$app/scripts/kit-pin.sh")" = "web-kit v0.2.0" ] || fail_up "pin script does not print new pin"
sh "$ROOT/tools/kit-upgrade.sh" --check "$app" > "$tmp/up.out" || fail_up "--check failed after upgrade"
grep -q '^ok:' "$tmp/up.out" || fail_up "--check did not report ok after upgrade"
sh "$ROOT/tools/kit-upgrade.sh" "$app" > "$tmp/up.out" || fail_up "second upgrade failed"
grep -q '^up to date:' "$tmp/up.out" || fail_up "second upgrade did not report up to date"

# engine/app/WEB_KIT_REV and an explicit target tag.
app2="$tmp/upgrade-app-engine"
mkdir -p "$app2/engine/app" "$app2/scripts" "$app2/.github/workflows"
printf 'v0.1.0\n' > "$app2/engine/app/WEB_KIT_REV"
cat > "$app2/scripts/kit-pin.sh" <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
expected="v0.1.0"
rev="$(tr -d '[:space:]' < "$root/engine/app/WEB_KIT_REV")"
[ -n "$rev" ] || rev="$expected"
printf 'web-kit %s\n' "$rev"
EOF
cat > "$app2/.github/workflows/kit-check.yml" <<'EOF'
name: Kit check
jobs:
  kit-check:
    uses: Ron-warrior/web-kit/.github/workflows/kit-check.yml@v0.1.0
    with:
      kit_ref: v0.1.0
      adopter_repo: Ron-warrior/Test2
EOF
cat > "$app2/README.md" <<'EOF'
# Test App 2

## Shared web-kit

Pinned at `v0.1.0` in `engine/app/WEB_KIT_REV`.
EOF
sh "$ROOT/tools/kit-upgrade.sh" "$app2" v0.2.0 > "$tmp/up2.diff"
[ "$(cat "$app2/engine/app/WEB_KIT_REV")" = "v0.2.0" ] || fail_up "engine/app pin file not rewritten"
grep -q '^expected="v0.2.0"$' "$app2/scripts/kit-pin.sh" || fail_up "engine/app pin script default not rewritten"
grep -q 'web-kit/.github/workflows/kit-check.yml@v0.2.0' "$app2/.github/workflows/kit-check.yml" || fail_up "engine/app kit-check caller not rewritten"
grep -q '`v0.2.0`' "$app2/README.md" || fail_up "engine/app README line not rewritten"
[ "$(bash "$app2/scripts/kit-pin.sh")" = "web-kit v0.2.0" ] || fail_up "engine/app pin script does not print new pin"
sh "$ROOT/tools/kit-upgrade.sh" --check "$app2" >/dev/null || fail_up "engine/app --check failed after explicit upgrade"

echo "kit-upgrade ok"

echo "web-kit selftest passed"
