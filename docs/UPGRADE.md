# Upgrade an app to a new web-kit tag

A kit pin is one tag everywhere. `kit-check` fails when the pinned tag is
unknown, or when it is on an older major.minor line than the newest kit tag.

## Three steps

1. Set `WEB_KIT_REV` (or `engine/app/WEB_KIT_REV`) to the new tag. Run
   `bash scripts/kit-pin.sh`; it must print `web-kit <new tag>`. If the app
   installs the npm dependency, set `github:Ron-warrior/web-kit#<new tag>` in
   `package.json`; if it vendors files, copy them from the new tag.
2. Set the same tag in `.github/workflows/kit-check.yml`:
   `uses: Ron-warrior/web-kit/.github/workflows/kit-check.yml@<new tag>`
   and `kit_ref: <new tag>`. Set the same tag in
   `.github/workflows/release-sync.yml` where it pins a kit ref.
3. Commit on a branch, push, and open a pull request. Confirm `Kit check`,
   `Release sync guard`, and the app `Check` workflow are green.

## Check the app still builds after the move

Run the app's own check command on the new commit, or read its `Check` workflow:

```bash
# English-Read
node tests/ui-test.mjs
node scripts/offline.mjs --check

# leaving-cert-study
cd engine/app && npm ci && npm run verify
```

The build log must name the new kit tag (or its commit) and the checked-out app
commit. If `kit-check` says the pin is unknown or far behind the newest kit tag,
fix the pin. Do not bypass the check.
