# New app template

Copy these four files into a new app repository. Replace `<APP_REPO>` with the
repository in `OWNER/NAME` form (for example `Ron-warrior/MyApp`). Keep the kit
pin at `v0.2.0` everywhere. Push to `main` and confirm `Kit check` and
`Release sync guard` are green.

Use `engine/app/WEB_KIT_REV` instead of `WEB_KIT_REV` when the app lives under
`engine/app`. If the app installs the npm dependency instead of vendoring the
kit, pin `"web-kit": "github:Ron-warrior/web-kit#v0.2.0"` in
`engine/app/package.json` and keep `WEB_KIT_REV` on the same pin.

`Release sync guard` uses android-kit's app-mode guard, so the app must publish
an `.apk` release asset with commit, size and SHA-256 provenance. For static web
apps without releases, keep the kit-check workflow and adapt the guard to your
release process.

## 1. Pin file: `WEB_KIT_REV`

```text
v0.2.0
```

## 2. Pin script: `scripts/kit-pin.sh`

```bash
#!/usr/bin/env bash
# Print the web-kit pin from WEB_KIT_REV or engine/app/WEB_KIT_REV.
set -euo pipefail

root=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
pin=""
for file in "$root/WEB_KIT_REV" "$root/engine/app/WEB_KIT_REV"; do
    if [ -f "$file" ]; then
        candidate=$(tr -d '[:space:]' < "$file")
        if [ -n "$candidate" ]; then
            pin=$candidate
            break
        fi
    fi
done
if [ -z "$pin" ]; then
    echo "kit-pin: WEB_KIT_REV not found at root or engine/app/WEB_KIT_REV" >&2
    exit 1
fi
if [[ ! "$pin" =~ ^v[0-9]+\.[0-9]+\.[0-9]+([.-][0-9A-Za-z]+)*$ && ! "$pin" =~ ^[0-9a-f]{40}$ ]]; then
    echo "kit-pin: bad web-kit pin: $pin" >&2
    exit 1
fi
printf 'web-kit %s\n' "$pin"
```

## 3. Kit-check caller: `.github/workflows/kit-check.yml`

```yaml
name: Kit check

on:
  push:
  pull_request:
  workflow_dispatch:

permissions:
  contents: read

jobs:
  kit-check:
    uses: Ron-warrior/web-kit/.github/workflows/kit-check.yml@v0.2.0
    with:
      kit_ref: v0.2.0
      adopter_repo: <APP_REPO>
```

## 4. Release-sync caller: `.github/workflows/release-sync.yml`

```yaml
name: Release sync guard

on:
  schedule:
    - cron: "17 */6 * * *"
  workflow_dispatch:
    inputs:
      release_tag:
        description: Optional release tag to check instead of the newest release
        required: false
        default: ""

permissions:
  contents: read
  checks: read
  statuses: read

jobs:
  guard:
    uses: Ron-warrior/android-kit/.github/workflows/release-sync.yml@v0.2.0
    with:
      mode: app
      repo: <APP_REPO>
      release_tag: ${{ inputs.release_tag }}
      kit_ref: v0.2.0
```
