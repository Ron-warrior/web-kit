#!/bin/sh
# One-command upgrade for an app that pins web-kit.
#
#   tools/kit-upgrade.sh <app-repo> [target-tag]
#   tools/kit-upgrade.sh --check <app-repo> [target-tag]
#
# target-tag defaults to the newest v* tag on the web-kit remote. The tool
# rewrites WEB_KIT_REV (root or engine/app/WEB_KIT_REV), any pin default in
# scripts/kit-pin.sh, web-kit workflow caller refs, and the README kit line.
set -eu

KIT=web-kit
REMOTE=${KIT_UPGRADE_REMOTE:-https://github.com/Ron-warrior/web-kit.git}

usage() {
    cat <<EOF
usage: tools/kit-upgrade.sh [--check] <app-repo> [target-tag]

Upgrade <app-repo> to a web-kit tag (newest tag by default).

It rewrites:
  - WEB_KIT_REV (or engine/app/WEB_KIT_REV)
  - any pin default in scripts/kit-pin.sh
  - web-kit caller refs in .github/workflows/ (Kit check, release sync and
    any other workflow calling this kit)
  - the README kit line

Options:
  --check   print status only, change nothing, exit non-zero when behind
  --help    show this help

It prints a unified diff and does not commit or push. An unknown target tag
fails and lists the tags that exist.
EOF
}

die() {
    printf 'kit-upgrade: %s\n' "$*" >&2
    exit 1
}

is_tag() {
    printf '%s\n' "$1" | grep -Eq '^v[0-9]+\.[0-9]+\.[0-9]+([.-][0-9A-Za-z]+)*$'
}

replace_literal() {
    awk -v old="$2" -v new="$3" '
        function repl(line, o, n,   out, i) {
            out = ""
            while ((i = index(line, o)) > 0) {
                out = out substr(line, 1, i - 1) n
                line = substr(line, i + length(o))
            }
            return out line
        }
        { print repl($0, old, new) }
    ' "$1"
}

check=0
app=""
target=""

add_arg() {
    if [ -z "$app" ]; then
        app=$1
    elif [ -z "$target" ]; then
        target=$1
    else
        die "unexpected argument: $1 (try --help)"
    fi
}

while [ $# -gt 0 ]; do
    case "$1" in
        -h|--help)
            usage
            exit 0
            ;;
        --check)
            check=1
            shift
            ;;
        --)
            shift
            while [ $# -gt 0 ]; do
                add_arg "$1"
                shift
            done
            ;;
        -*)
            die "unknown option: $1 (try --help)"
            ;;
        *)
            add_arg "$1"
            shift
            ;;
    esac
done

[ -n "$app" ] || { usage >&2; exit 2; }
[ -d "$app" ] || die "app repo folder not found: $app"

raw=$(git ls-remote --tags --refs "$REMOTE" 'refs/tags/v*' 2>/dev/null) ||
    die "cannot list tags from $REMOTE"
tags=$(printf '%s\n' "$raw" |
    sed -n 's#.*refs/tags/##p' |
    grep -E '^v[0-9]+\.[0-9]+\.[0-9]+([.-][0-9A-Za-z]+)*$' |
    sort -V || true)
[ -n "$tags" ] || die "$KIT has no version tags at $REMOTE"
newest=$(printf '%s\n' "$tags" | tail -n 1)
tag_list=$(printf '%s\n' "$tags" | tr '\n' ' ' | sed 's/ $//')

[ -n "$target" ] || target=$newest
if ! is_tag "$target"; then
    die "target $target is not a version tag; existing tags: $tag_list"
fi
if ! printf '%s\n' "$tags" | grep -qxF "$target"; then
    die "target tag $target does not exist in $REMOTE; existing tags: $tag_list"
fi

tmpdir=$(mktemp -d "${TMPDIR:-/tmp}/kit-upgrade.XXXXXX")
trap 'rm -rf "$tmpdir"' 0 HUP INT TERM
stage=$tmpdir/stage
mkdir -p "$stage"
: > "$tmpdir/list"

stage_put() {
    rel=$1
    mkdir -p "$stage/$(dirname "$rel")"
    cat > "$stage/$rel"
    printf '%s\n' "$rel" >> "$tmpdir/list"
}

# ---- pin file: WEB_KIT_REV or engine/app/WEB_KIT_REV ----------------------
pin_rel=""
old=""
for rel in WEB_KIT_REV engine/app/WEB_KIT_REV; do
    f="$app/$rel"
    if [ -f "$f" ]; then
        val=$(tr -d '[:space:]' < "$f")
        if [ -n "$val" ]; then
            pin_rel=$rel
            old=$val
            break
        fi
    fi
done
[ -n "$pin_rel" ] || die "missing WEB_KIT_REV at root or engine/app/WEB_KIT_REV"

for rel in WEB_KIT_REV engine/app/WEB_KIT_REV; do
    f="$app/$rel"
    [ -f "$f" ] || continue
    val=$(tr -d '[:space:]' < "$f")
    [ -n "$val" ] || continue
    if [ "$val" = "$target" ]; then
        cp "$f" "$tmpdir/pin"
    elif [ "$val" = "$old" ]; then
        if [ "$(tail -c 1 "$f" | od -An -tx1 | tr -d ' \n')" = "0a" ]; then
            printf '%s\n' "$target" > "$tmpdir/pin"
        else
            printf '%s' "$target" > "$tmpdir/pin"
        fi
    else
        die "$rel pins $val but $pin_rel pins $old"
    fi
    stage_put "$rel" < "$tmpdir/pin"
done

# ---- pin script: scripts/kit-pin.sh --------------------------------------
script="$app/scripts/kit-pin.sh"
[ -f "$script" ] || die "missing pin script: scripts/kit-pin.sh"
out=$(bash "$script" "$KIT" 2>/dev/null) ||
    out=$(bash "$script" 2>/dev/null) ||
    die "scripts/kit-pin.sh failed"
script_pin=$(printf '%s\n' "$out" | awk -v k="$KIT" '$1 == k {print $2; exit}')
[ -n "$script_pin" ] || die "scripts/kit-pin.sh does not print '$KIT <pin>'"
[ "$script_pin" = "$old" ] ||
    die "pin script reports $KIT $script_pin but pin file has $old"

if grep -qF "$old" "$script"; then
    replace_literal "$script" "$old" "$target" > "$tmpdir/pinscript"
else
    cp "$script" "$tmpdir/pinscript"
fi
stage_put "scripts/kit-pin.sh" < "$tmpdir/pinscript"

# ---- workflow caller refs ------------------------------------------------
wfdir="$app/.github/workflows"
if [ -d "$wfdir" ]; then
    for f in "$wfdir"/*.yml "$wfdir"/*.yaml; do
        [ -f "$f" ] || continue
        rel=${f#"$app"/}
        if grep -qF "Ron-warrior/$KIT/" "$f"; then
            awk -v old="$old" -v new="$target" -v kit="$KIT" '
                function repl(line, o, n,   out, i) {
                    out = ""
                    while ((i = index(line, o)) > 0) {
                        out = out substr(line, 1, i - 1) n
                        line = substr(line, i + length(o))
                    }
                    return out line
                }
                {
                    line = $0
                    if ($0 ~ /^[ \t]*uses:/ &&
                        index($0, "Ron-warrior/" kit "/") > 0 &&
                        index($0, old) > 0) {
                        line = repl(line, old, new)
                    }
                    if ($0 ~ /^[ \t]*kit[_-]ref:[ \t]*/ &&
                        index($0, old) > 0) {
                        line = repl(line, old, new)
                    }
                    print line
                }
            ' "$f" > "$tmpdir/wf"
        else
            cp "$f" "$tmpdir/wf"
        fi
        stage_put "$rel" < "$tmpdir/wf"
    done
fi

# ---- README kit line -----------------------------------------------------
readme="$app/README.md"
[ -f "$readme" ] || die "missing README.md"
awk -v old="$old" -v new="$target" '
    function repl(line, o, n,   out, i) {
        out = ""
        while ((i = index(line, o)) > 0) {
            out = out substr(line, 1, i - 1) n
            line = substr(line, i + length(o))
        }
        return out line
    }
    /^#{1,6}[ \t]/ {
        h = tolower($0)
        in_kit = (index(h, "kit") > 0) ? 1 : 0
        print
        next
    }
    {
        line = $0
        if (in_kit != 0 && index(line, old) > 0) {
            line = repl(line, old, new)
            changed = 1
        }
        if (in_kit != 0 && index(line, new) > 0) {
            seen = 1
        }
        print line
    }
    END {
        if (changed != 0 || seen != 0) {
            exit 0
        }
        exit 3
    }
' "$readme" > "$tmpdir/readme" || readme_status=$?
readme_status=${readme_status:-0}
[ "$readme_status" -eq 0 ] ||
    die "README.md has no kit section pinning $KIT $old or $target"
stage_put "README.md" < "$tmpdir/readme"

if [ "$old" != "$target" ]; then
    staged_pin=$(tr -d '[:space:]' < "$stage/$pin_rel")
    [ "$staged_pin" = "$target" ] || die "failed to rewrite $pin_rel"
fi

# ---- compare, check, diff, apply ----------------------------------------
changed=0
while IFS= read -r rel; do
    [ -n "$rel" ] || continue
    if ! cmp -s "$app/$rel" "$stage/$rel"; then
        changed=$((changed + 1))
    fi
done < "$tmpdir/list"

if [ "$check" -eq 1 ]; then
    if [ "$old" = "$target" ] && [ "$changed" -eq 0 ]; then
        printf 'ok: %s pins %s %s (up to date)\n' "$app" "$KIT" "$target"
        exit 0
    fi
    printf 'behind: %s pins %s %s; target is %s\n' "$app" "$KIT" "$old" "$target"
    while IFS= read -r rel; do
        [ -n "$rel" ] || continue
        if ! cmp -s "$app/$rel" "$stage/$rel"; then
            printf '  %s\n' "$rel"
        fi
    done < "$tmpdir/list"
    exit 1
fi

if [ "$old" = "$target" ] && [ "$changed" -eq 0 ]; then
    printf 'up to date: %s pins %s %s; nothing to change\n' "$app" "$KIT" "$target"
    exit 0
fi

while IFS= read -r rel; do
    [ -n "$rel" ] || continue
    if ! cmp -s "$app/$rel" "$stage/$rel"; then
        printf 'diff --git a/%s b/%s\n' "$rel" "$rel"
        diff -u --label "a/$rel" --label "b/$rel" \
            "$app/$rel" "$stage/$rel" || true
    fi
done < "$tmpdir/list"

while IFS= read -r rel; do
    [ -n "$rel" ] || continue
    if ! cmp -s "$app/$rel" "$stage/$rel"; then
        cat "$stage/$rel" > "$app/$rel"
    fi
done < "$tmpdir/list"

printf 'upgraded: %s %s %s -> %s (%s file(s) changed)\n' \
    "$app" "$KIT" "$old" "$target" "$changed"
