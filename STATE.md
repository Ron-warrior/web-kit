# web-kit state

Updated: 2027-01-02 (round 16)

## What it does

Reusable, dependency-free static-site modules extracted from the duplicated
code in leaving-cert-study, leaving-cert-study-rushed and English-Read:

- `bin/check-links.mjs` + `lib/link-checker.js` - internal link checker for a
  built site, with `--base` prefix support.
- `lib/search.js` - search scoring, snippets, filters, result lists, palette
  keyboard movement, recent searches, index loading.
- `lib/review.js` - spaced review schedule, due checks, rubric marks,
  weakest-first review queue and counts, plus `pickWeakestTopic(stats)`.
- `lib/storage.js` - safe storage reads/writes, JSON with validators,
  namespaced keys, settings, debounce, progress export/parse/restore.
- `lib/theme.js` - four study themes, dark/light/system choice, system theme
  watching, focus mode, first-paint `applyFirstPaintTheme` and
  `themeBootstrapScript({mode: "study"|"choice"})`, choice theme-color sync.
- `styles/print.css` - shared `@media print` rules for study sites.
- **round 3 offline layer (v0.3.0)**:
  - `lib/offline.js` - service-worker registration, update detection and
    prompt state (`offline ready`, `new version`), safe versioned cache
    management, navigation fallback and offline study.
  - `lib/offline-build.js` + `bin/offline-assets.mjs` - build-time offline
    asset collection, hashing, manifest generation and `--check` verification.
  - Service workers use per-site cache prefixes (`lc-core-`, `lc-rushed-`,
    `english-read-`) and delete only cache entries under their own prefix, so
    one site never removes another site's cache.
- `package.json` - ESM exports map, `bin`, zero runtime dependencies, version
  `0.3.0`.
- `tools/kit-upgrade.sh` - one-command pin upgrade for an app checkout
  (`--check` changes nothing and exits non-zero when behind).
- `tools/kit-doctor.sh` - scans a folder of app checkouts and prints app,
  pinned web-kit version, newest web-kit version, `current`/`behind`, and
  whether the pin script and both callers agree; `--check` exits non-zero when
  any app is behind or out of sync. Covered in `tests/selftest.sh`.

## Tests

Round 3 final local QA (2027-01-01) passes:
- `npm test` in `work/web-kit`: **69 Node tests passed** plus the selftest;
  includes offline config, service worker, manifest and update-flow tests.
- Browser offline/online suite (`work/push/round3/browser/run.sh`, Chromium,
  2027-01-01 14:40 UTC): **70/70 checks passed**, 0 failed.
  - leaving-cert-study: 23/23
  - leaving-cert-study-rushed: 23/23
  - English-Read: 23/23
  - cross-site: distinct cache prefixes `["lc-core-","lc-rushed-","english-read-"]`
  The suite proves online load, service-worker control and cache population,
  manifest link, offline-ready state, offline reload and second-page
  navigation, back-online load, a foreign-site cache surviving an update,
  new-version prompt/application, post-update offline reload, and no page,
  console or same-origin request errors.
- Adopter builds: lcs verify 49 pages / 1,852 links with offline
  `lc-core-c014298eede1fa0c` (84 files); lcsr verify 96 pages / 3,392 links
  with offline `lc-rushed-b8aaf0c6205e76aa` (123 files); English-Read
  `scripts/offline.mjs --check` with `english-read-751982ffd2f11c89` (7 files),
  `tests/ui-test.mjs` 26 checks passed, and all three `index.html` copies
  byte-identical.

## CI and revision

`.github/workflows/ci.yml` runs `npm test` on push and pull request.

Current release: `v0.4.0`, annotated tag object
`531cddf67920b800ffcac398bb7982c6e7853b8e` on tag target
`d47d56a913f796b8b4445723fa482fbcc0c56a57`; tag-head CI run `53264884129` is
green; GitHub release id `507349278`. Adopters and current pins are in
`docs/ADOPT.md`. `RELEASES.md` lists the version history.

Round 3 code rev: `70584b63fab2c449d8ca80f0f48a9c032cd2cc22` (local equivalent
`e991665`). The patch-workflow push did not trigger push CI. No run ID for
that historical Round 3 head is recorded in this file; later heads and their
observed runs are recorded below.

Historical v0.2.3 code rev `a327c58db17cb76c7813123a2311dc6d7efbf4b1` had CI
proved on final heads via STATE/docs pushes (all green).

## Adopted by

All three study sites now pin web-kit at
`70584b63fab2c449d8ca80f0f48a9c032cd2cc22` and use the v0.3.0 offline layer.

- **leaving-cert-study**: local `d7fa4d5ff9a108476c96e259a1460d27f3b6d110`;
  remote applied patch commit
  `bd72efdabff3a1aab60a748bbc291cbe7d318eb9`. Added
  `engine/app/offline.config.json` (prefix `lc-core-`),
  `scripts/build-offline.mjs`, `src/lib/web-kit/offline.js`,
  `offline-build.js`, `offline.css`, updated `astro.config.mjs`,
  `layouts/Base.astro` and `package.json` (`build`, `check:offline`, `verify`).
  Generated `sw.js` and `manifest.webmanifest` land in `dist/` during build.
  Local verify passed: 49 pages, 1,852 links; browser 23/23.
- **leaving-cert-study-rushed**: local
  `99fb9473c0ce4b45c11f29ca5a24ebb20e3c7495`; remote applied patch commit
  `c358bd30af0fcf6492ce1f7003491ba71097fc6f`. Added the offline layer with
  cache prefix `lc-rushed-` and `engine/app/public/_headers`. Local verify
  passed: 96 pages, 3,392 links; browser 23/23.
- **English-Read**: local
  `a17ebdf82a55b0874a19394c82b63d14cdc73002`; remote applied patch commit
  `544b2a7b1c9e3a6f0325d4a817888b7ec6ac032b` (workflow commit `2fce8e3`).
  Committed `sw.js`, `manifest.webmanifest`, `web-kit/offline.js|css|offline-build.js`,
  `scripts/offline.mjs`, `offline.config.json` (prefix `english-read-`), icons,
  and identical generated copies under `public/` and `deploy/assets/`.
  `check.yml` runs `ui-test.mjs` and `scripts/offline.mjs --check`. Browser
  23/23.

## Commits

- Round 2: shared storage/search/review/theme modules, print stylesheet,
  `pickWeakestTopic`, first-paint bootstrap, print contrast fixes
  (`3b1c418` local / `a327c58` remote, package 0.2.3).
- Round 3: offline layer, service worker + manifest generation, update prompt
  and safe versioned caching (`e991665` local / `70584b6` remote, package
  0.3.0).

## Round 4 (2027-01-01)

- Docs commit: `c66b3538e17f3aef834b21d36b2126595f4ba866` (local equivalent
  `5982b5f`). Documentation-only Round 4: adds the short "Use this in 3
  steps" section to `README.md` and `CHANGELOG.md`; package version remains
  `0.3.0` and offline runtime code is unchanged.
- README steps cover: pinned install, manifest `<link>`, all four DOM hooks
  (`[data-offline-status]`, `[data-pwa-update]`, `[data-pwa-update-text]`,
  `[data-pwa-update-refresh]`), `initOfflineUI({ base: "/" })`, offline asset
  generation and `--check`, link check with `--base`, and no-build vendoring of
  both CLIs with sibling `bin/` and `lib/` folders.
- Local checks: `npm test` passed 69 tests plus `web-kit selftest passed`;
  normal npm layout and no-build vendored README commands passed in a
  temporary site; `git diff --check` clean.
- `CHANGELOG.md` covers Rounds 1-4.
- Final Round 4 kit revision before this STATE commit:
  `c66b3538e17f3aef834b21d36b2126595f4ba866` (the README and CHANGELOG
  Round 4 docs commit; runtime code is unchanged). This STATE update is
  pushed through the GitHub integration on top of that revision. No separate
  run ID for that historical Round 4 STATE head is recorded here; Round 5 and
  Round 6 entries below record newer heads and their observed runs.

## Adoption (Round 4)

- No adopter re-pin needed in Round 4; leaving-cert-study,
  leaving-cert-study-rushed and English-Read remain pinned to the Round 3
  offline-layer revision `70584b63fab2c449d8ca80f0f48a9c032cd2cc22`.

## Round 5 (2027-01-01)

- `README.md` Used by line (real repositories):
  `Used by: leaving-cert-study, leaving-cert-study-rushed, English-Read.`
- Documentation-only kit update (`Used by` line and this STATE record);
  web-kit runtime, offline code and package version `0.3.0` are unchanged from
  Round 4. Round 4 history above is kept intact.
- Round 5 actions and evidence:
  - README `Used by` update landed at commit: `a83210c8e89ed223783bda86a5ecc91a6e2e687c`.
  - Kit revision before this STATE commit: `a83210c8e89ed223783bda86a5ecc91a6e2e687c`.
  - Final kit revision recorded here (head before this STATE commit): `a83210c8e89ed223783bda86a5ecc91a6e2e687c`.
  - Real CI run ID observed on the final head: `53189691100`
    (conclusion: `completed/success`).
  - Local checks observed: `node --test tests/*.test.mjs` passed 69 tests (69 pass, 0 fail, 0 skipped); `bash tests/selftest.sh` passed (`web-kit selftest passed`); all exit 0.
  - Round 5 STATE commit: `82465c7daa03fdb6bf958d71e4e9656c11d6acd4`; CI run `53205179687` (conclusion: `completed/success`).

## Round 6 (2027-01-01)

- `README.md` `Used by` line now names the adopters and the commit they pin:
  `Used by: leaving-cert-study, leaving-cert-study-rushed, English-Read, all at 70584b63fab2c449d8ca80f0f48a9c032cd2cc22.`
  README commit: `4e5515f68be047b2c100b32f4101b2af52424142`;
  CI run `53207527954` (conclusion: `completed/success`).
- `ci.yml` commit: `dcc4909dec425791270c70df11f126fdbc32b5b6` adds the `head`
  job, which checks out the repository and reports
  `kit head commit: $(git rev-parse HEAD)`.
- Final head: `dcc4909dec425791270c70df11f126fdbc32b5b6`; CI run
  `53207740020` (conclusion: `completed/success`); jobs `test` and `head` both
  success.
- Package version remains `0.3.0`; runtime code is unchanged.

## Round 13 (2027-01-02)

- `.github/workflows/kit-check.yml` now resolves the pinned ref and the newest
  kit tag (`sort -V`), fails on an unknown pinned tag, and fails when the
  pinned major.minor line differs from the newest tag line. The error names
  both refs (old `v0.1.0` reports `pinned ref v0.1.0 is far behind newest kit
  tag v0.2.0 (pinned line v0.1, newest line v0.2)`; unknown `v9.9.9` reports
  `unknown web-kit pinned ref v9.9.9 is not a known tag; newest kit tag is
  v0.2.0`).
- `docs/UPGRADE.md` added with the exact three upgrade steps and the build
  check command.
- Round 13 code commit: `5c12a84d2d80200dfd2121d219faa64dfb3722a7`.
- Green runs on that commit: CI `53249761699` success; `kit-check.yml` on
  `main` `53249819009` success.
- Failure proof runs on the deleted test branch `test/kit-version-guard`:
  old pin `v0.1.0` run `53249834631` failure; unknown pin `v9.9.9` run
  `53249834680` failure.
- Round 13 closed with adopters still on `v0.2.0`; Round 14 cut `v0.3.0` and
  moved both web adopters onto it.

## Round 14 (2027-01-02)

- Cut annotated tag `v0.3.0` (tag object
  `94ecc2303d7eef77e3cfc1648eb7bc52c8ff3ce4`) on commit
  `8d7ad4ebe20096e29ae5a86f34897be5160745bf`, which holds the kit-check
  version guard, `docs/UPGRADE.md` and `TEMPLATE.md`. GitHub release `v0.3.0`
  (id `507263053`) has no assets. Tag-head CI run `53251365776` is green.
- Release notes list changes since `v0.2.0`, the exact three-line caller
  snippet, the head commit, the green CI run, and the note that the guard now
  fails an app stuck on an old tag line.
- Adopters moved to `v0.3.0`: English-Read
  `b6ecda6b95adee6cc1d863138fe2f35d927934fa`, leaving-cert-study
  `2c6b5d40f5d91f50573f355851f3918d429c85f1`.
  - English-Read: Kit check `53254609677` green; check `53254609222` green;
    release-sync guard `53255172305` green (`web_kit_pin=v0.3.0
    newest_kit_tag=v0.3.0`).
  - leaving-cert-study: Kit check `53254608569` green; check `53254608237`
    green; release-sync guard `53255172351` green (`web_kit_pin=v0.3.0
    newest_kit_tag=v0.3.0`).
  - Kit-check logs show `Uses:
    Ron-warrior/web-kit/.github/workflows/kit-check.yml@refs/tags/v0.3.0`,
    `pinned web-kit tag: v0.3.0`, and checked-out commit
    `8d7ad4ebe20096e29ae5a86f34897be5160745bf`.
- Guard bite proof: temporary branch `r14-guard-bite` in glint (android-kit
  adopter, commit `6cc9a76218a721301d46ff2894c63a7a4b3f7348`) set the pin back
  to `v0.2.0`; Kit check run `53254996644` failed with the version error
  (`pinned ref v0.2.0 is far behind newest kit tag v0.3.0 (pinned line v0.2,
  newest line v0.3); upgrade with docs/UPGRADE.md`). Branch deleted.
- Updated `docs/ADOPT.md`, `RELEASES.md` and this `STATE.md` for `v0.3.0`
  (numeric kit tag; package version remains `0.3.0`).

## Round 15 (2027-01-02)

- Added `tools/kit-upgrade.sh` (POSIX shell, no new dependencies): takes an
  app repo folder and target kit ref (newest tag by default), finds the pin
  in the pin file and pin script, rewrites the pin file, pin script default,
  kit-check caller ref, release-sync caller ref and README Kits line, prints
  a short diff, lists existing tags and refuses unknown targets, and supports
  `--check` (changes nothing, exits non-zero when behind) and `--help`.
  Covered in `tests/selftest.sh`.
- Added identical `docs/KITS-INDEX.md` (blob
  `2c064bc1f0616cdb10d166c9979c362f4ae86208`) and the README
  "One-command upgrade" section.
- Pass 1 commit `bbd406180986fec1ae17db6d7273894176712e59`; CI run
  `53263192073` green.
- Proof on temporary branch `r15-upgrade-proof` in English-Read (app main
  `b6ecda6b95adee6cc1d863138fe2f35d927934fa` unchanged; rollback commit
  `863ac21fab1ad4452496d38b5d40fdbd2d5a8f46`, upgraded commit
  `fbbc093941e007a8d9d2564367ab5d6e040c327c` whose tree equals app main):
  `--check` exited 1 with `behind: .../English-Read pins web-kit v0.2.0;
  target is v0.3.0`; upgrade exited 0 and diffed `WEB_KIT_REV`,
  `scripts/kit-pin.sh`, `.github/workflows/kit-check.yml` and `README.md`;
  `scripts/kit-pin.sh` printed `web-kit v0.3.0`; Kit check run `53264067519`
  green (app Check run `53264067384` green). Branch deleted. No new tag cut;
  newest tag remains `v0.3.0`.
- Updated `RELEASES.md` and this `STATE.md` for Round 15.

## Round 16 (2027-01-02)

- Cut annotated tag `v0.4.0` (tag object
  `531cddf67920b800ffcac398bb7982c6e7853b8e`) on commit
  `d47d56a913f796b8b4445723fa482fbcc0c56a57`, which holds `tools/kit-upgrade.sh`,
  `docs/KITS-INDEX.md`, the README "One-command upgrade" section,
  `docs/UPGRADE.md` and the kit-check version guard. GitHub release `v0.4.0`
  (id `507349278`) has no assets. Tag-head CI run `53264884129` is green.
- Release notes list what changed since `v0.3.0`, the three-line caller
  snippet, the tag head, the green CI run, and the one-line upgrade command.
- Added `tools/kit-doctor.sh` and selftest coverage (`kit-doctor ok`); local
  `bash tests/selftest.sh` passes.
- Moved both adopters with `tools/kit-upgrade.sh` from the exact `v0.4.0`
  checkout; no tool bug found:
  - leaving-cert-study main commit
    `17b8bf009fb3af592c42cb42dc2fb35707fd9849`; tool diffed
    `engine/app/WEB_KIT_REV`, `.github/workflows/kit-check.yml` and
    `README.md`; Kit check `53267020028` green; Check `53267019652` green;
    release-sync guard `53267901493` green.
  - English-Read main commit
    `45ed0b97121e97fd4a6c45c8962eb937b66ea53b`; tool diffed `WEB_KIT_REV`,
    `scripts/kit-pin.sh`, `.github/workflows/kit-check.yml` and `README.md`;
    Kit check `53267019341` green; Check `53267018991` green; release-sync
    guard `53267901492` green.
  - Both kit-check logs show `Uses:
    Ron-warrior/web-kit/.github/workflows/kit-check.yml@refs/tags/v0.4.0
    (531cddf67920b800ffcac398bb7982c6e7853b8e)`, `pinned web-kit tag:
    v0.4.0`, and `checked-out web-kit commit:
    d47d56a913f796b8b4445723fa482fbcc0c56a57`.
- Doctor proof on real multi-app copies in `work/r16/doctor-proof/apps`:
  - All current: English-Read and leaving-cert-study both
    `v0.4.0 v0.4.0 current yes`, exit 0; `--check` exit 0.
  - Rolled leaving-cert-study back to `v0.3.0` with the upgrade tool: table
    showed `leaving-cert-study v0.3.0 v0.4.0 behind yes` (English-Read still
    current); `--check` exited 1. Reverted with the tool: both current,
    `--check` exit 0.
- Updated `docs/ADOPT.md`, `RELEASES.md`, `docs/KITS-INDEX.md` and this
  `STATE.md` for `v0.4.0`.
