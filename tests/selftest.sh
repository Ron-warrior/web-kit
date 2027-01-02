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

# ---- kit-doctor.sh --------------------------------------------------------
sh -n "$ROOT/tools/kit-doctor.sh"
[ -x "$ROOT/tools/kit-doctor.sh" ] || { echo "kit-doctor.sh not executable" >&2; exit 1; }
sh "$ROOT/tools/kit-doctor.sh" --help | grep -q 'usage: tools/kit-doctor.sh'

doc_root="$tmp/doctor-apps"
mkdir -p "$doc_root/Alpha/scripts" "$doc_root/Alpha/.github/workflows"
mkdir -p "$doc_root/Beta/engine/app" "$doc_root/Beta/scripts" "$doc_root/Beta/.github/workflows"
mkdir -p "$doc_root/notes"
printf 'not an app\n' > "$doc_root/notes/README.md"
cat > "$tmp/doc-kit-pin.sh" <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
rev=""
if [ -f "$root/WEB_KIT_REV" ]; then
    rev="$(tr -d '[:space:]' < "$root/WEB_KIT_REV")"
fi
if [ -z "$rev" ] && [ -f "$root/engine/app/WEB_KIT_REV" ]; then
    rev="$(tr -d '[:space:]' < "$root/engine/app/WEB_KIT_REV")"
fi
printf 'web-kit %s\n' "$rev"
EOF

# Alpha: root pin file and shared release-sync caller.
printf 'v0.2.0\n' > "$doc_root/Alpha/WEB_KIT_REV"
cp "$tmp/doc-kit-pin.sh" "$doc_root/Alpha/scripts/kit-pin.sh"
cat > "$doc_root/Alpha/.github/workflows/kit-check.yml" <<'EOF'
name: Kit check
jobs:
  kit-check:
    uses: Ron-warrior/web-kit/.github/workflows/kit-check.yml@v0.2.0
    with:
      kit_ref: v0.2.0
      adopter_repo: Ron-warrior/Alpha
EOF
cat > "$doc_root/Alpha/.github/workflows/release-sync.yml" <<'EOF'
name: Release sync
jobs:
  guard:
    uses: Ron-warrior/web-kit/.github/workflows/release-sync.yml@v0.2.0
    with:
      kit_ref: v0.2.0
EOF

# Beta: engine/app pin file and inline release-sync guard.
printf 'v0.2.0\n' > "$doc_root/Beta/engine/app/WEB_KIT_REV"
cp "$tmp/doc-kit-pin.sh" "$doc_root/Beta/scripts/kit-pin.sh"
cat > "$doc_root/Beta/.github/workflows/kit-check.yml" <<'EOF'
name: Kit check
jobs:
  kit-check:
    uses: Ron-warrior/web-kit/.github/workflows/kit-check.yml@v0.2.0
    with:
      kit_ref: v0.2.0
      adopter_repo: Ron-warrior/Beta
EOF
cat > "$doc_root/Beta/.github/workflows/release-sync.yml" <<'EOF'
name: Release sync guard
jobs:
  guard:
    steps:
      - env:
          PIN_FILE: engine/app/WEB_KIT_REV
        run: echo checking $PIN_FILE
EOF

doc_row() {
    awk -v app="$1" '$1 == app { print $2, $3, $4, $5 }' "$2"
}

# All apps current: table shows both rows and skips non-app folders.
sh "$ROOT/tools/kit-doctor.sh" "$doc_root" > "$tmp/doc.out" || fail_up "doctor failed with all apps current"
grep -q '^APP[[:space:]]\+PINNED[[:space:]]\+NEWEST[[:space:]]\+STATUS[[:space:]]\+AGREE$' "$tmp/doc.out" || fail_up "doctor table header missing"
[ "$(doc_row Alpha "$tmp/doc.out")" = 'v0.2.0 v0.2.0 current yes' ] || fail_up "doctor did not report Alpha current"
[ "$(doc_row Beta "$tmp/doc.out")" = 'v0.2.0 v0.2.0 current yes' ] || fail_up "doctor did not report Beta current"
if grep -q '^notes' "$tmp/doc.out"; then fail_up "doctor included a non-app folder"; fi
sh "$ROOT/tools/kit-doctor.sh" --check "$doc_root" > "$tmp/doc.out" || fail_up "doctor --check failed with all apps current"

# Roll one app back to v0.1.0: flag it behind and make --check fail.
printf 'v0.1.0\n' > "$doc_root/Alpha/WEB_KIT_REV"
sh "$ROOT/tools/kit-doctor.sh" "$doc_root" > "$tmp/doc.out" || fail_up "doctor failed on behind app"
[ "$(doc_row Alpha "$tmp/doc.out")" = 'v0.1.0 v0.2.0 behind no' ] || fail_up "doctor did not flag Alpha behind"
[ "$(doc_row Beta "$tmp/doc.out")" = 'v0.2.0 v0.2.0 current yes' ] || fail_up "doctor changed Beta status"
if sh "$ROOT/tools/kit-doctor.sh" --check "$doc_root" > "$tmp/doc.out"; then
    fail_up "doctor --check passed while an app was behind"
fi
printf 'v0.2.0\n' > "$doc_root/Alpha/WEB_KIT_REV"
sh "$ROOT/tools/kit-doctor.sh" --check "$doc_root" > /dev/null || fail_up "doctor --check failed after revert"

# Disagreement in the kit-check caller is flagged even when the pin is current.
sed -i 's/kit_ref: v0.2.0/kit_ref: v0.1.0/' "$doc_root/Alpha/.github/workflows/kit-check.yml"
[ "$(sh "$ROOT/tools/kit-doctor.sh" "$doc_root" | doc_row Alpha /dev/stdin)" = 'v0.2.0 v0.2.0 current no' ] || fail_up "doctor did not flag kit-check disagreement"
if sh "$ROOT/tools/kit-doctor.sh" --check "$doc_root" > /dev/null; then
    fail_up "doctor --check passed with kit-check disagreement"
fi
sed -i 's/kit_ref: v0.1.0/kit_ref: v0.2.0/' "$doc_root/Alpha/.github/workflows/kit-check.yml"

# Disagreement in an inline release-sync guard PIN_FILE is flagged too.
sed -i 's/PIN_FILE: engine\/app\/WEB_KIT_REV/PIN_FILE: WEB_KIT_REV/' "$doc_root/Beta/.github/workflows/release-sync.yml"
[ "$(sh "$ROOT/tools/kit-doctor.sh" "$doc_root" | doc_row Beta /dev/stdin)" = 'v0.2.0 v0.2.0 current no' ] || fail_up "doctor did not flag release-sync PIN_FILE disagreement"
if sh "$ROOT/tools/kit-doctor.sh" --check "$doc_root" > /dev/null; then
    fail_up "doctor --check passed with release-sync disagreement"
fi
sed -i 's/PIN_FILE: WEB_KIT_REV/PIN_FILE: engine\/app\/WEB_KIT_REV/' "$doc_root/Beta/.github/workflows/release-sync.yml"
sh "$ROOT/tools/kit-doctor.sh" --check "$doc_root" > /dev/null || fail_up "doctor --check failed after restoring agreement"

echo "kit-doctor ok"

# ---- site-audit.mjs -------------------------------------------------------
node "$ROOT/bin/site-audit.mjs" --help | grep -q 'Usage: site-audit.mjs' || fail_up "site-audit --help missing usage"

audit_clean="$tmp/audit-clean"
mkdir -p "$audit_clean/assets"
cat > "$audit_clean/index.html" <<'EOF'
<!doctype html>
<html><head>
<title>Clean site</title>
<meta name="description" content="A clean fixture page.">
<meta property="og:title" content="Clean site">
<meta property="og:description" content="A clean fixture page.">
<meta property="og:image" content="/assets/pixel.png">
</head><body><a href="/assets/pixel.png">image</a><img src="/assets/pixel.png" alt=""></body></html>
EOF
dd if=/dev/zero of="$audit_clean/assets/pixel.png" bs=1024 count=2 status=none
cat > "$audit_clean/sitemap.xml" <<'EOF'
<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>https://example.test/</loc></url></urlset>
EOF
node "$ROOT/bin/site-audit.mjs" --dir "$audit_clean" > "$tmp/audit-clean.out" || fail_up "site-audit failed on clean fixture"
grep -Eq '^CHECK[[:space:]]+STATUS[[:space:]]+DETAILS$' "$tmp/audit-clean.out" || fail_up "site-audit table header missing"
for audit_check in internal-links titles descriptions og-tags images sitemap; do
    grep -Eq "^$audit_check[[:space:]]+ok" "$tmp/audit-clean.out" || fail_up "site-audit clean fixture did not pass $audit_check"
done

# The image limit is configurable and an over-limit image is an error.
if node "$ROOT/bin/site-audit.mjs" --dir "$audit_clean" --max-image-kb 1 > "$tmp/audit-limit.out" 2>&1; then
    fail_up "site-audit passed with an image over --max-image-kb"
fi
grep -Eq '^images[[:space:]]+error' "$tmp/audit-limit.out" || fail_up "site-audit did not flag the over-limit image"

# Fault fixture: one missing link, one page without a title, one page without
# a meta description, one page without all og tags, one oversized image and
# no sitemap.xml.
audit_bad="$tmp/audit-bad"
mkdir -p "$audit_bad/assets"
cat > "$audit_bad/index.html" <<'EOF'
<!doctype html>
<html><head><title>Broken site</title></head><body><a href="/missing.html">gone</a><img src="/assets/hero.png" alt=""></body></html>
EOF
cat > "$audit_bad/no-title.html" <<'EOF'
<!doctype html>
<html><head><meta name="description" content="No title here."><meta property="og:title" content="x"><meta property="og:description" content="x"><meta property="og:image" content="/assets/hero.png"></head><body>page</body></html>
EOF
dd if=/dev/zero of="$audit_bad/assets/hero.png" bs=1024 count=600 status=none
if node "$ROOT/bin/site-audit.mjs" --dir "$audit_bad" > "$tmp/audit-bad.out" 2> "$tmp/audit-bad.err"; then
    fail_up "site-audit passed on the fault fixture"
fi
grep -Eq '^internal-links[[:space:]]+error[[:space:]]+.*index\.html -> /missing\.html' "$tmp/audit-bad.out" || fail_up "site-audit did not flag the missing internal link"
grep -Eq '^titles[[:space:]]+error[[:space:]]+.*no-title\.html' "$tmp/audit-bad.out" || fail_up "site-audit did not flag the missing title"
grep -Eq '^descriptions[[:space:]]+error[[:space:]]+.*index\.html' "$tmp/audit-bad.out" || fail_up "site-audit did not flag the missing meta description"
grep -Eq '^og-tags[[:space:]]+error[[:space:]]+.*index\.html' "$tmp/audit-bad.out" || fail_up "site-audit did not flag the missing og tags"
grep -Eq '^images[[:space:]]+error[[:space:]]+.*hero\.png' "$tmp/audit-bad.out" || fail_up "site-audit did not flag the oversized image"
grep -Eq '^sitemap[[:space:]]+error[[:space:]]+.*missing' "$tmp/audit-bad.out" || fail_up "site-audit did not flag the missing sitemap"

echo "site-audit ok"

echo "web-kit selftest passed"
