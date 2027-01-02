# Adopting web-kit

web-kit has a reusable GitHub Actions workflow named `Kit check`. An adopter
repository calls it from its own workflow. The adopter does not copy the check
script.

## Pin web-kit

Choose a full 40-character web-kit commit and use it everywhere the app pins
web-kit.

For a study app that installs the npm git dependency, pin the commit in
`engine/app/package.json`:

```json
{
  "dependencies": {
    "web-kit": "github:Ron-warrior/web-kit#<commit>"
  }
}
```

For a vendored copy, write the same commit to `WEB_KIT_REV` or
`engine/app/WEB_KIT_REV`. Keep the app code and the workflow input on the same
commit.

## One-line workflow

Add a workflow file such as `.github/workflows/kit-check.yml`:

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
    uses: Ron-warrior/web-kit/.github/workflows/kit-check.yml@v0.1.0
    with:
      kit_commit: 4430fb061c0fb041f805b390abd116b98fec2e53
      adopter_repo: Ron-warrior/leaving-cert-study
```

The `uses:` line is the one-line adoption. Replace `kit_commit` with the
40-character commit the app pins, and set `adopter_repo` to the adopter's
`owner/repo` path. The `@v0.1.0` ref selects the versioned reusable workflow;
`kit_commit` selects the web-kit code that the workflow checks out and tests.

## What the check runs

The reusable workflow:

1. Checks that `kit_commit` is a non-empty 40-character lowercase hex commit and
   `adopter_repo` is non-empty.
2. Checks out `Ron-warrior/web-kit` at exactly `kit_commit`.
3. Verifies `git rev-parse HEAD` equals `kit_commit` and fails with an
   `::error::` message if it does not.
4. Sets up Node 22.
5. Runs `node --test tests/*.test.mjs` and `bash tests/selftest.sh`.
6. Fails the job if either test command fails.

## Upgrade the pin

1. Choose the new web-kit commit and update the app dependency or `WEB_KIT_REV` / `engine/app/WEB_KIT_REV` to it.
2. Set `kit_commit` in `.github/workflows/kit-check.yml` to the same commit.
3. Push and confirm the `Kit check` workflow is green.

| Adopter | Current pin |
| --- | --- |
| leaving-cert-study | `4430fb061c0fb041f805b390abd116b98fec2e53` |
| leaving-cert-study-rushed | `70584b63fab2c449d8ca80f0f48a9c032cd2cc22` |
| English-Read | `4430fb061c0fb041f805b390abd116b98fec2e53` |

## Release sync guard

`.github/workflows/release-sync.yml` runs every six hours and on manual
`workflow_dispatch`. It calls the shared android-kit release guard in kit mode.
It fails when release tag `v0.1.0` no longer targets the kit-check pin
`4430fb061c0fb041f805b390abd116b98fec2e53`, when the pin is not in `main`
history, or when `main` CI has a red check.

Read the failure from the `::error::release-sync:` lines in the job log or the
job summary. To fix a moved tag, restore `v0.1.0` to the pinned commit. To move
the pin, update the pin commit and the tag together, then update the adopter
`kit_commit` values and docs.
