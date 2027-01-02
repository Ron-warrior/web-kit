# Adopting web-kit

web-kit has a reusable GitHub Actions workflow named `Kit check`. An adopter
repository calls it from its own workflow. The adopter does not copy the check
script.

## Pin web-kit

Tag `v0.4.0` targets commit `d47d56a913f796b8b4445723fa482fbcc0c56a57`.
Choose the tag or a full 40-character web-kit commit and use it everywhere the
app pins web-kit.

For a study app that installs the npm git dependency, pin the tag or commit in
`engine/app/package.json`:

```json
{
  "dependencies": {
    "web-kit": "github:Ron-warrior/web-kit#v0.4.0"
  }
}
```

For a vendored copy, write the same tag or commit to `WEB_KIT_REV` or
`engine/app/WEB_KIT_REV`. Keep the app code and the workflow input on the same
pin.

Pin files: `WEB_KIT_REV` or `engine/app/WEB_KIT_REV`, `engine/app/package.json`
and `.github/workflows/kit-check.yml`. Pin script: `scripts/kit-pin.sh`.

## New app template

Copy the four files from [TEMPLATE.md](TEMPLATE.md) and replace the named
placeholders.

## One-line workflow

Call the reusable workflow at `v0.4.0` with a tag pin:

```yaml
uses: Ron-warrior/web-kit/.github/workflows/kit-check.yml@v0.4.0
with:
  kit_ref: v0.4.0
```

`adopter_repo` is optional; the workflow uses the caller repository when it is
omitted. Commit pins still work with `kit_commit: <40-character web-kit commit>`.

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
    uses: Ron-warrior/web-kit/.github/workflows/kit-check.yml@v0.4.0
    with:
      kit_ref: v0.4.0
      adopter_repo: Ron-warrior/leaving-cert-study
```

Inputs:

- `kit_ref`: version tag to check out and test, for example `v0.4.0`.
- `kit_commit`: full 40-character lowercase hex commit (alternative to `kit_ref`).
- `adopter_repo`: adopter repository path (optional; defaults to the caller repo).

Set exactly one of `kit_ref` or `kit_commit`.

## What the check runs

The reusable workflow:

1. Checks that exactly one pin is set, that `kit_ref` is a version tag or
   `kit_commit` is a 40-character lowercase hex commit, and uses the caller
   repository if `adopter_repo` is empty.
2. Checks out `Ron-warrior/web-kit` at the tag or pinned commit.
3. Verifies `git rev-parse HEAD` equals the tag target or `kit_commit` and
   fails with an `::error::` message if it does not. It also fails when the
   pinned tag is on an older major.minor line than the newest kit tag or is
   unknown.
4. Sets up Node 22.
5. Runs `node --test tests/*.test.mjs` and `bash tests/selftest.sh`.
6. Fails the job if either test command fails.

## Upgrade the pin

1. Choose the new tag or commit and update the app dependency or `WEB_KIT_REV` / `engine/app/WEB_KIT_REV`, and the kit-check workflow, to it.
2. Set `kit_ref` (or `kit_commit`) in `.github/workflows/kit-check.yml` to the same pin.
3. Push and confirm the `Kit check` workflow is green.

| Kit | Version | Tag | Head commit |
| --- | --- | --- | --- |
| web-kit | 0.4.0 | `v0.4.0` | `d47d56a913f796b8b4445723fa482fbcc0c56a57` |

| Adopter | Current pin | Kind |
| --- | --- | --- |
| leaving-cert-study | `v0.4.0` | tag |
| leaving-cert-study-rushed | `70584b63fab2c449d8ca80f0f48a9c032cd2cc22` | commit |
| English-Read | `v0.4.0` | tag |

leaving-cert-study and English-Read pin web-kit at `v0.4.0` in `WEB_KIT_REV` and
their kit-check workflow. leaving-cert-study-rushed stays on its commit pin and
is out of scope.

Round 16 (2027-01-02) proof after the move to `v0.4.0`:

| Adopter | Main commit | Kit check | Check | Release sync guard |
| --- | --- | --- | --- | --- |
| leaving-cert-study | `17b8bf009fb3af592c42cb42dc2fb35707fd9849` | `53267020028` | `53267019652` | `53267901493` |
| English-Read | `45ed0b97121e97fd4a6c45c8962eb937b66ea53b` | `53267019341` | `53267018991` | `53267901492` |

All runs are green. Both kit-check logs name
`Ron-warrior/web-kit/.github/workflows/kit-check.yml@refs/tags/v0.4.0`
(`531cddf67920b800ffcac398bb7982c6e7853b8e`), `pinned web-kit tag: v0.4.0`,
and `checked-out web-kit commit: d47d56a913f796b8b4445723fa482fbcc0c56a57`.

## Doctor for a folder of apps

`tools/kit-doctor.sh <apps-folder>` scans a folder of app checkouts and prints
the app, pinned web-kit version, newest web-kit version, `current` or
`behind`, and whether the pin script and both callers agree. Add `--check` to
exit non-zero when any app is behind or out of sync; it changes nothing.

```sh
tools/kit-doctor.sh /path/to/apps
tools/kit-doctor.sh --check /path/to/apps
```

## Release sync guard

`.github/workflows/release-sync.yml` runs every six hours and on manual
`workflow_dispatch`. It calls the shared android-kit release guard in kit mode.
It fails when release tag `v0.4.0` no longer targets
`d47d56a913f796b8b4445723fa482fbcc0c56a57`, when the tag target is not in
`main` history, or when `main` CI has a red check.

Read the failure from the `::error::release-sync:` lines in the job log or the
job summary. To fix a moved tag, restore `v0.4.0` to
`d47d56a913f796b8b4445723fa482fbcc0c56a57`. To move the pin, update the pin
commit and the tag together, then update the adopter pins and docs.
