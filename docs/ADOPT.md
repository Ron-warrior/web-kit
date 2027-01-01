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
      kit_commit: 70584b63fab2c449d8ca80f0f48a9c032cd2cc22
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

1. Pick the new web-kit commit (for example the head of `main` or a release
   commit).
2. Update the app dependency or `WEB_KIT_REV` to that commit.
3. Update `kit_commit` in the app workflow to the same commit.
4. If the kit publishes a newer reusable workflow tag, also update the `uses:`
   ref (for example from `@v0.1.0` to the newer tag).
5. Commit and push. The `Kit check` workflow then checks out and tests the new
   commit.
