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
  weakest-first review queue and counts.
- `lib/storage.js` - safe storage reads/writes, JSON with validators,
  namespaced keys, settings, debounce, progress export/parse/restore.
- `lib/theme.js` - four study themes, dark/light/system choice, system theme
  watching, focus mode.
- `styles/print.css` - shared `@media print` rules (print only; no screen
  rules).
- `package.json` - ESM exports map, `bin`, zero dependencies, `npm test`.

## Tests

`npm test` runs:

- `tests/link-checker.test.mjs` - module + CLI (good site, missing links,
  base prefix, single-quote notes, missing folder/no HTML, child process).
- `tests/search.test.mjs` - terms, scoring, snippets, filters, sorting,
  movement, keyboard actions, recents, index loading.
- `tests/review.test.mjs` - schedule/mark/clear/due maths, rubric marks, rank,
  queue order, counts.
- `tests/storage.test.mjs` - blocked/quota storage, bad JSON, validators,
  empty cleanup, keys, settings, debounce, snapshots.
- `tests/theme.test.mjs` - study themes, picker/toggle painting, three-state
  choice, system media changes, focus mode.
- `tests/print.test.mjs` - print CSS structure/content and package exports.
- `tests/selftest.sh` - original shell check with a fake site.

All pass on Node 24 locally (Node 22 in CI). No Android/Rust/QEMU needed.

## Adopted by

All three sites pin web-kit at `eb418322bb2e3fd4c580d1f5dca3da49c7bf354c`:

- **leaving-cert-study** (head `681b013`): vendored `lib/*.js` to
  `engine/app/src/lib/web-kit/` with `WEB_KIT_REV` and provenance README;
  palette and search use shared search helpers, Bank/ProgressManager use
  review/storage, Base uses theme/focus, shared `styles/print.css` loaded
  last, `scripts/check-links.mjs` wraps shared `runCli`. Verified with
  `npm run verify`: `astro check` 0 errors, build 49 pages, `check:links`
  1852 links in 49 HTML files; `npm test` here passed 52 tests + selftest.
  No browser visual check was run.
- **leaving-cert-study-rushed** (head `da46320`): vendored `lib/*.js` and
  `print.css` under `engine/app/src/lib/web-kit/` with `WEB_KIT_REV`; shared
  search/review/storage/theme/print/link-checker wired in; kept one local
  print rule (`.demo`) and an inline head storage-key bootstrap for first
  paint. `npm run check` 0 errors, build 96 pages, `npm run check:links`
  passed at base `/` and `/leaving-cert-study-rushed/` (3392 links, 96 HTML
  files), missing-dist failure preserved. No browser visual check.
- **English-Read** (head `471efb0`): inlined pinned storage helpers
  (`getStorage`, `readRaw`, `writeRaw`, `readJson`, `writeJson`,
  `readSettings`, `writeSettings`, `debounce`) into the script with a
  provenance comment; all three `index.html` copies
  (`index.html`, `public/index.html`, `deploy/assets/index.html`) remain
  identical. `node tests/ui-test.mjs` passed; extra VM checks covered saved
  text/settings restore, debounce timing and corrupt settings defaults. No
  browser visual check; print CSS was not added because English-Read had no
  print rules.

## Commits

Pushed to main; final head `eb418322bb2e3fd4c580d1f5dca3da49c7bf354c`. Small
topical commits in this repo (oldest first):

- Add shared storage, search, review and theme modules
- Extract link checker core and add CLI tests
- Add shared print stylesheet and tests
- Document modules, adoption map and CI
- ci: add module and CLI test workflow
