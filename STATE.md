# web-kit state

Date: 2027-01-01

## What it does

Reusable, dependency-free static-site modules extracted from the duplicated
code in leaving-cert-study, leaving-cert-study-rushed and English-Read:

- `bin/check-links.mjs` + `lib/link-checker.js` - internal link checker for a
  built site, with `--base` prefix support.
- `lib/search.js` - search scoring, snippets, filters, result lists, palette
  keyboard movement, recent searches, index loading.
- `lib/review.js` - spaced review schedule, due checks, rubric marks,
  weakest-first review queue and counts, plus `pickWeakestTopic(stats)` for
  the shared weakest-topic calculation (lowest score/marks ratio; ties go to
  the larger marks pool, then input order; `null` until at least one topic has
  a positive score).
- `lib/storage.js` - safe storage reads/writes, JSON with validators,
  namespaced keys, settings, debounce, progress export/parse/restore.
- `lib/theme.js` - four study themes, dark/light/system choice, system theme
  watching, focus mode, plus first-paint helpers `applyFirstPaintTheme` and
  `themeBootstrapScript({mode: "study"|"choice"})` (classic inline head script
  that sets theme/focus attributes before the first stylesheet paints).
  Choice mode also updates `meta[name="theme-color"]` (`#0b1220` dark,
  `#f7f6f2` light).
- `styles/print.css` - shared `@media print` rules (print only; no screen
  rules). Hides `.demo` blocks, overlays/palettes/dialogs, toasts/install
  elements and interactive review controls, and flattens question-bank and
  review surfaces to readable dark-on-light print output, including `.qcard`,
  `.qanswer`, `.topic-panel`, `.qcode`, `.qbox` and `.qbar`.
- `package.json` - ESM exports map, `bin`, zero dependencies, `npm test`
  (version `0.2.3`).

## Tests

`npm test` runs:

- `tests/link-checker.test.mjs` - module + CLI (good site, missing links,
  base prefix, single-quote notes, missing folder/no HTML, child process).
- `tests/search.test.mjs` - terms, scoring, snippets, filters, sorting,
  movement, keyboard actions, recents, index loading.
- `tests/review.test.mjs` - schedule/mark/clear/due maths, rubric marks, rank,
  queue order, counts, and `pickWeakestTopic` (normal ratio, tie-breaks,
  untouched topic, all-zero/no-attempt, empty/undefined input).
- `tests/storage.test.mjs` - blocked/quota storage, bad JSON, validators,
  empty cleanup, keys, settings, debounce, snapshots.
- `tests/theme.test.mjs` - study themes, picker/toggle painting, three-state
  choice, system media changes, focus mode, first-paint helpers, choice-mode
  theme-color sync.
- `tests/print.test.mjs` - print CSS structure/content (including `.demo`,
  palette/dialog, review-control and question-bank print rules) and package
  exports.
- `tests/selftest.sh` - original shell check with a fake site.

All **59 Node tests + selftest pass** on Node 24 locally (Node 22 in CI). No
Android/Rust/QEMU needed.

Round 2 local Playwright/Chromium browser checks against the built sites
passed 105/105: leaving-cert-study 49/49, leaving-cert-study-rushed 30/30,
English-Read 26/26 (first-paint meta theme-color -> inline bootstrap ->
stylesheet, first rAF/DOMContentLoaded/load light and stable, four themes and
focus toggle, palette, review controls, print hiding and question-bank print
contrast, choice-mode theme-color). The lcs run caught a missing
`.bank-sets-label` print contrast rule after the print CSS cleanup; lcs commit
`b20ae52` restored it and the full suite was rerun to 105/105.

## CI

`.github/workflows/ci.yml` runs `npm test` on push and pull request.

Code/fix head: `a327c58db17cb76c7813123a2311dc6d7efbf4b1` (local equivalent
`3b1c418`, package `0.2.3`) adds `pickWeakestTopic` and its tests on top of the
v0.2.2 first-paint, print and theme-color fixes (previous v0.2.2 code head
`961d0e27c337386c7e353ad492a1ddf416044673`). The a327c58 code was landed by the
patch workflow, whose token push does not trigger push CI, so CI is proved on
the STATE-updated final head pushed through the GitHub integration. Final run
ID/conclusion to be recorded after that run completes. Historical v0.2.2 CI
evidence: run `53117917784` was green on main commit
`052702fc673a9ddb0c2401ac94d8f7126c3ea77c`.

## Adopted by

- **leaving-cert-study**: re-pinned to
  `a327c58db17cb76c7813123a2311dc6d7efbf4b1` in local HEAD `12382bf`
  (commits `8634c46` replace local rubric/history/storage code with web-kit
  review/storage helpers and remove duplicated/dead print CSS, `c629a01` use
  shared `pickWeakestTopic`, `12382bf` re-pin). Remote head after the patch
  push: `ec7089c5a543767f7497e762fd45d9a39efbc3e0`; the print-contrast fix
  commit `b20ae52` ("Restore bank-sets label print contrast") was applied as
  remote `2dd8039` and a docs trigger followed as remote
  `3d60d0e18535e35c7d296d4eca20b740d2fb5d96`, where `Check` CI run
  `53125288547` passed. Vendored `lib/*.js` and `styles/print.css` match the
  kit at the pin. Local verify passed: 49 pages, 1,852 links. Local browser
  recheck: 49/49 passed.
- **leaving-cert-study-rushed**: re-pinned to
  `a327c58db17cb76c7813123a2311dc6d7efbf4b1` in local HEAD `00330cc`
  (commits `9a9ce35` adopt web-kit Mock rubric helpers and storage helpers and
  remove the duplicate `.install-dock` print rule, `de63aae` use shared
  `pickWeakestTopic`, `00330cc` re-pin). Remote head after the patch push:
  `a988549fa388661873bb843ba95d3e586ba785e8`; a docs-only CI trigger
  followed as remote `b11dd8b2ce449537877ab94feb1e776ac11f66cf`, where `Check`
  CI run `53123583678` passed. Uses `themeBootstrapScript({mode: "choice"})`;
  shared print rules stay imported last. Local check/build passed: 96 pages,
  3,392 links. Local browser recheck: 30/30 passed.
- **English-Read**: storage helpers adopted earlier; reader Clear persists
  across reload and a readable print-only layout was added. Re-pinned to
  `a327c58db17cb76c7813123a2311dc6d7efbf4b1` in local HEAD `7d4f3f7` (commit
  `ae9a667` adds `docs/CI-VERIFICATION.md` to trigger CI, `7d4f3f7` re-pin).
  Remote head after the patch push:
  `aa11d261da14c3b37e94591aea893df1ff3b35b2`; a docs-only CI trigger
  followed as remote `47a583ecf9d287b7cda836b581dae9ddbaae7af9`, where `Check`
  CI run `53123583089` passed. The three `index.html` copies are byte-identical
  with SHA-256
  `40ebe44f192ed2619a2254649eaf13b6397a0621a4c7a3c2e679f345dc0960fa`; local
  UI test passed (26 checks). Local browser recheck: 26/26 passed.

## Commits

Small topical commits in this repo (oldest first):

- Add shared storage, search, review and theme modules
- Extract link checker core and add CLI tests
- Add shared print stylesheet and tests
- Document modules, adoption map and CI
- Add first-paint theme bootstrap and restore `.demo` print hiding (local
  `8c2064d`; remote equivalent `6fdc3df`)
- Hide palettes, dialogs and review controls when printing (local `6571f11`)
- Update print contrast, hide markers and sync choice theme-color (local
  `76e87aa`, package `0.2.2`; code/fix remote head
  `961d0e27c337386c7e353ad492a1ddf416044673`)
- Correct STATE.md CI evidence wording (local `7bee2da`; remote
  `5279ad0b3bc69d181e3a48278ee8b928a7c4ef8d`)
- Add `pickWeakestTopic` review helper and tests (local `3b1c418`, package
  `0.2.3`; remote code head
  `a327c58db17cb76c7813123a2311dc6d7efbf4b1`)
