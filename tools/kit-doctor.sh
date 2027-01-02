#!/bin/sh
# Report the web-kit pin of every app checkout in a folder.
#
#   tools/kit-doctor.sh <folder>
#   tools/kit-doctor.sh --check <folder>
#
# The folder is expected to contain one sub-directory per app checkout. Apps
# are discovered by WEB_KIT_REV or engine/app/WEB_KIT_REV and
# scripts/kit-pin.sh. The tool prints an aligned table of the app, its pinned
# tag, the newest kit tag, whether it is behind or current, and whether the pin
# script agrees with the kit-check and release-sync callers.
set -eu

KIT=web-kit
REMOTE=${KIT_DOCTOR_REMOTE:-${KIT_UPGRADE_REMOTE:-https://github.com/Ron-warrior/web-kit.git}}

usage() {
    cat <<'EOF'
usage: tools/kit-doctor.sh [--check] <folder>

Print one row per app checkout in <folder>:
  app, pinned web-kit version, newest web-kit version, behind/current,
  yes/no agreement between scripts/kit-pin.sh and both kit callers
  (.github/workflows/kit-check.yml and .github/workflows/release-sync.yml).

Options:
  --check     exit non-zero when any app is behind or its pin sources disagree
  -h, --help  show this help and exit

Set KIT_DOCTOR_REMOTE (or KIT_UPGRADE_REMOTE) to use another kit remote.
EOF
}

die() { printf 'kit-doctor: %s\n' "$*" >&2; exit 1; }

check=0
folder=""
while [ $# -gt 0 ]; do
    case "$1" in
        -h|--help)
            usage
            exit 0
            ;;
        --check)
            check=1
            ;;
        --)
            shift
            while [ $# -gt 0 ]; do
                if [ -z "$folder" ]; then
                    folder=$1
                else
                    usage >&2
                    exit 2
                fi
                shift
            done
            break
            ;;
        -*)
            printf 'kit-doctor: unknown option: %s (try --help)\n' "$1" >&2
            exit 2
            ;;
        *)
            if [ -z "$folder" ]; then
                folder=$1
            else
                usage >&2
                exit 2
            fi
            ;;
    esac
    shift
done

[ -n "$folder" ] || { usage >&2; exit 2; }
[ -d "$folder" ] || die "folder not found: $folder"

raw_tags=$(git ls-remote --tags --refs "$REMOTE" 'refs/tags/v*' 2>/dev/null) ||
    die "cannot list tags from $REMOTE"
tags=$(printf '%s\n' "$raw_tags" |
    sed -n 's#.*refs/tags/##p' |
    grep -E '^v[0-9]+\.[0-9]+\.[0-9]+([.-][0-9A-Za-z]+)*$' |
    sort -V || true)
[ -n "$tags" ] || die "$KIT has no version tags at $REMOTE"
newest=$(printf '%s\n' "$tags" | tail -n 1)

# Print every ref pinned on a web-kit uses: line in a workflow.
uses_refs() {
    awk '
        /^[ \t]*uses:/ && index($0, "Ron-warrior/web-kit/") > 0 {
            line = $0
            sub(/^[^:]*:[ \t]*/, "", line)
            sub(/[ \t]*#.*$/, "", line)
            gsub(/"/, "", line)
            gsub(/\047/, "", line)
            sub(/[ \t]+$/, "", line)
            i = index(line, "@")
            if (i > 0) {
                print substr(line, i + 1)
            } else {
                print "__MISSING__"
            }
        }
    ' "$1"
}

# Print every kit_ref/kit_commit input value pinned in a workflow.
input_refs() {
    awk '
        /^[ \t]*kit_(ref|commit):[ \t]*/ {
            line = $0
            sub(/^[^:]*:[ \t]*/, "", line)
            sub(/[ \t]*#.*$/, "", line)
            gsub(/"/, "", line)
            gsub(/\047/, "", line)
            sub(/[ \t]+$/, "", line)
            if (line != "") print line; else print "__MISSING__"
        }
    ' "$1"
}

# True when a workflow pins web-kit and every pinned ref equals the pin.
check_workflow_caller() {
    _wf=$1
    _pin=$2
    [ -f "$_wf" ] || return 1
    _uses=$(uses_refs "$_wf")
    _inputs=$(input_refs "$_wf")
    [ -n "$_uses" ] && [ -n "$_inputs" ] || return 1
    for _r in $_uses $_inputs; do
        [ "$_r" = "$_pin" ] || return 1
    done
    return 0
}

# Extract PIN_FILE from an inline release-sync guard.
pin_file_env() {
    awk '
        /^[ \t]*PIN_FILE:[ \t]*/ {
            line = $0
            sub(/^[^:]*:[ \t]*/, "", line)
            sub(/[ \t]*#.*$/, "", line)
            gsub(/"/, "", line)
            gsub(/\047/, "", line)
            sub(/^\.\//, "", line)
            sub(/[ \t]+$/, "", line)
            print line
            exit
        }
    ' "$1"
}

rows=$(mktemp "${TMPDIR:-/tmp}/kit-doctor.XXXXXX")
trap 'rm -f "$rows"' EXIT HUP INT TERM
: > "$rows"
failures=0

for app in "$folder"/*; do
    [ -d "$app" ] || continue
    name=${app##*/}
    case "$name" in
        .*|_*) continue ;;
    esac
    pinfile=""
    for rel in WEB_KIT_REV engine/app/WEB_KIT_REV; do
        if [ -f "$app/$rel" ] && [ -n "$(tr -d '[:space:]' < "$app/$rel")" ]; then
            pinfile=$rel
            break
        fi
    done
    [ -n "$pinfile" ] || continue
    [ -f "$app/scripts/kit-pin.sh" ] || continue

    # Pin reported by the app's pin script.
    script_out=$(bash "$app/scripts/kit-pin.sh" "$KIT" 2>/dev/null) || script_out=""
    pin=$(printf '%s\n' "$script_out" | awk -v k="$KIT" '$1 == k { print $2; exit }')
    if [ -z "$pin" ]; then
        script_out=$(bash "$app/scripts/kit-pin.sh" 2>/dev/null) || script_out=""
        pin=$(printf '%s\n' "$script_out" | awk -v k="$KIT" '$1 == k { print $2; exit }')
    fi

    agree=yes
    [ -n "$pin" ] || agree=no

    # Every WEB_KIT_REV pin file present must agree with the pin script.
    for rel in WEB_KIT_REV engine/app/WEB_KIT_REV; do
        if [ -f "$app/$rel" ]; then
            val=$(tr -d '[:space:]' < "$app/$rel")
            if [ -n "$val" ] && [ "$val" != "$pin" ]; then
                agree=no
            fi
        fi
    done

    # Caller 1: Kit check workflow.
    if ! check_workflow_caller "$app/.github/workflows/kit-check.yml" "$pin"; then
        agree=no
    fi

    # Caller 2: Release sync workflow (shared caller or inline guard).
    relsync="$app/.github/workflows/release-sync.yml"
    if [ ! -f "$relsync" ]; then
        agree=no
    elif [ -n "$(uses_refs "$relsync")$(input_refs "$relsync")" ]; then
        if ! check_workflow_caller "$relsync" "$pin"; then
            agree=no
        fi
    else
        guard_pinfile=$(pin_file_env "$relsync")
        case "$guard_pinfile" in
            WEB_KIT_REV|engine/app/WEB_KIT_REV) ;;
            *) agree=no ;;
        esac
        if [ -n "$guard_pinfile" ]; then
            if [ ! -f "$app/$guard_pinfile" ]; then
                agree=no
            else
                val=$(tr -d '[:space:]' < "$app/$guard_pinfile")
                [ "$val" = "$pin" ] || agree=no
            fi
        else
            agree=no
        fi
    fi

    # Any other workflow calling web-kit must agree as well.
    for wf in "$app/.github/workflows"/*.yml "$app/.github/workflows"/*.yaml; do
        [ -f "$wf" ] || continue
        case "${wf##*/}" in
            kit-check.yml|release-sync.yml) continue ;;
        esac
        if [ -n "$(uses_refs "$wf")$(input_refs "$wf")" ]; then
            if ! check_workflow_caller "$wf" "$pin"; then
                agree=no
            fi
        fi
    done

    if [ -n "$pin" ] && [ "$pin" = "$newest" ]; then
        status=current
    else
        status=behind
    fi

    if [ "$status" != current ] || [ "$agree" != yes ]; then
        failures=$((failures + 1))
    fi
    display_pin=${pin:-?}
    printf '%s\t%s\t%s\t%s\t%s\n' "$name" "$display_pin" "$newest" "$status" "$agree" >> "$rows"
done

if [ ! -s "$rows" ]; then
    die "no app checkouts found in $folder"
fi

awk -F '\t' '
    {
        row[NR] = $0
        for (i = 1; i <= 5; i++) {
            if (length($i) > width[i]) width[i] = length($i)
        }
    }
    END {
        head[1] = "APP"; head[2] = "PINNED"; head[3] = "NEWEST"
        head[4] = "STATUS"; head[5] = "AGREE"
        for (i = 1; i <= 5; i++) {
            if (length(head[i]) > width[i]) width[i] = length(head[i])
        }
        fmt = "%-" width[1] "s  %-" width[2] "s  %-" width[3] "s  %-" width[4] "s  %s\n"
        printf fmt, head[1], head[2], head[3], head[4], head[5]
        for (r = 1; r <= NR; r++) {
            split(row[r], c, "\t")
            printf fmt, c[1], c[2], c[3], c[4], c[5]
        }
    }
' "$rows"

if [ "$check" -eq 1 ] && [ "$failures" -gt 0 ]; then
    exit 1
fi
