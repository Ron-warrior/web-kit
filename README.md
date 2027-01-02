# web-kit

Shared tools for the static web apps: leaving-cert-study,
leaving-cert-study-rushed and English-Read.

The study apps share one engine folder and had the same search scoring,
review controls, storage wrappers, print rules, theme scripts and offline
shell copied into their components. English-Read had its own storage and
settings code. This repo holds those pieces once, as small dependency-free ES
modules, so a fix lands in every site at once.

Used by: leaving-cert-study, leaving-cert-study-rushed, English-Read, all at 70584b63fab2c449d8ca80f0f48a9c032cd2cc22.

## Kits

This is one of four shared kits. The others are [ai-wire](https://github.com/Ron-warrior/ai-wire), [os-kit](https://github.com/Ron-warrior/os-kit) and [android-kit](https://github.com/Ron-warrior/android-kit). See [docs/KITS-INDEX.md](docs/KITS-INDEX.md) for the full index.

For pinning details, the reusable check workflow and upgrade steps, see [docs/ADOPT.md](docs/ADOPT.md).

## One-command upgrade

From a web-kit checkout, run:

```sh
tools/kit-upgrade.sh /path/to/app            # upgrade to the newest tag
tools/kit-upgrade.sh --check /path/to/app    # report behind, change nothing
tools/kit-upgrade.sh /path/to/app v0.3.0     # upgrade to a named tag
```

It rewrites `WEB_KIT_REV` (root or `engine/app/WEB_KIT_REV`), any pin default
in `scripts/kit-pin.sh`, the web-kit caller refs in `.github/workflows/`
(Kit check, release sync and any other caller), and the README kit line. It
prints a unified diff and does not commit or push. An unknown target tag fails
and lists the tags that exist.

## Use this in 3 steps

1. Pin the kit in your project:

   ```sh
   npm install github:Ron-warrior/web-kit#70584b63fab2c449d8ca80f0f48a9c032cd2cc22
   ```

2. Add `offline.config.json` with your `base`, `manifest`, a unique
   `sw.cachePrefix` and `precache` rules, then generate the offline files
   after your site build:

   ```json
   {
     "base": "/",
     "manifest": { "name": "My App", "shortName": "My App" },
     "sw": { "cachePrefix": "my-app-" },
     "precache": { "exclude": ["404.html"] }
   }
   ```

   ```sh
   node node_modules/web-kit/bin/offline-assets.mjs \
     --dir dist --config offline.config.json
   ```

3. Import `initOfflineUI` from `web-kit/offline` and call
   `initOfflineUI({ base: "/" })`. Load `web-kit/offline.css`, add
   `<link rel="manifest" href="/manifest.webmanifest">` to every page, and
   add the `[data-offline-status]`, `[data-pwa-update]`,
   `[data-pwa-update-text]` and `[data-pwa-update-refresh]` DOM hooks. Check
   the offline files and links in CI:

   ```sh
   node node_modules/web-kit/bin/offline-assets.mjs \
     --dir dist --config offline.config.json --check
   node node_modules/web-kit/bin/check-links.mjs --dir dist --base /
   ```

   For a no-build site, vendor `lib/*.js`, `styles/offline.css`,
   `bin/offline-assets.mjs` and `bin/check-links.mjs` from the same pinned
   commit. Keep `bin/` and `lib/` as sibling folders (both CLIs import
   `../lib/...`), for example under `deploy/assets/web-kit/`. Then run them
   against your site folder:

   ```sh
   node deploy/assets/web-kit/bin/offline-assets.mjs \
     --dir deploy/assets --config offline.config.json
   node deploy/assets/web-kit/bin/offline-assets.mjs \
     --dir deploy/assets --config offline.config.json --check
   node deploy/assets/web-kit/bin/check-links.mjs \
     --dir deploy/assets --base /
   ```

## What is in it

| Path | What it does |
| --- | --- |
| `bin/check-links.mjs` | CLI: check every internal `href`/`src` in a built static site points to a real file. Works under a path prefix (`--base /project/`). |
| `bin/site-audit.mjs` | CLI: audit a built site in one command (internal links, titles, meta descriptions, `og:` tags, oversized images, `sitemap.xml`) and print a table. |
| `lib/link-checker.js` | The same checker as an importable module (`checkSite`, `targetFor`, `extractLinks`, `runCli`). |
| `lib/search.js` | Search palette logic: terms, scoring, snippets, filters, result list, keyboard movement, recent searches, index loading. |
| `lib/review.js` | Question bank review controls: spaced review schedule, due checks, rubric marks, weakest-first review queue and counts. |
| `lib/storage.js` | Safe localStorage/sessionStorage reads and writes, JSON with validators, namespaced keys, settings, debounce, progress export/restore snapshots. |
| `lib/theme.js` | Theme handling: four named study themes, dark/light/system choice, system-change watching, focus mode. |
| `lib/offline.js` | Browser offline runtime: versioned service worker registration, offline-ready and new-version state, update prompt binding, plus manifest and service-worker source builders. |
| `lib/offline-build.js` | Node helper that scans a built site, hashes its files, and writes or checks `manifest.webmanifest` and `sw.js`. |
| `bin/offline-assets.mjs` | CLI for generating or checking the manifest and service worker from a config file. |
| `styles/offline.css` | Shared offline-ready and new-version banner styles (screen only). |
| `styles/print.css` | Shared `@media print` rules (hide controls, white paper, workbook page breaks, printable headers/footers, clean bank printout). |
| `lib/index.js` | Re-exports every module for `import { ... } from "web-kit"`. |
| `tests/` | `node --test` suites for every module and the link checker CLI, plus the original shell selftest. |

No dependencies, no build step. Browser modules use only standard JS; the link
checker uses Node built-ins.

## Install

### As a pinned npm git dependency (study apps)

Add to `engine/app/package.json`:

```json
{
  "dependencies": {
    "web-kit": "github:Ron-warrior/web-kit#<commit>"
  }
}
```

Then import from the package:

```js
import { searchDocs, searchTerms, snippet, moveActive } from "web-kit/search";
import { reviewQueue, reviewCounts, setRubricMark } from "web-kit/review";
import { readJson, writeJson, storageKeys, exportSnapshot } from "web-kit/storage";
import { applyStudyTheme, readStudyTheme, setStudyTheme } from "web-kit/theme";
import { initOfflineUI } from "web-kit/offline";
import { generateOfflineAssets, checkOfflineAssets } from "web-kit/offline-build";
```

CSS can be loaded in `Base.astro` or a layout: `import "web-kit/print.css";`
and `import "web-kit/offline.css";`.

### As a vendored copy (no npm install, or English-Read)

Copy `lib/*.js` (and `styles/print.css` if needed) from the kit at a pinned
commit into the site, for example `engine/app/src/lib/web-kit/` or
`deploy/assets/web-kit/`, and keep a `WEB_KIT_REV` file with the commit id.
Import with relative paths. English-Read has no build step, so a vendored copy
under `deploy/assets/web-kit/` keeps the app fully offline; keep the copies of
`index.html` identical as its CI requires.

### Link checker

```
node bin/check-links.mjs --dir dist
node bin/check-links.mjs --dir deploy --base /leaving-cert-study/
node bin/check-links.mjs --dir dist --quiet
```

Without a vendored copy, run it straight from a clone of this repo in CI.

### Site audit

`bin/site-audit.mjs` audits a built static site in one command: every
internal link, missing page titles and meta descriptions, missing Open Graph
tags (`og:title`, `og:description`, `og:image`), oversized images (default
limit 500 KiB, change with `--max-image-kb`) and the root `sitemap.xml`. It
prints a `CHECK / STATUS / DETAILS` table and exits non-zero on any error.

```
node bin/site-audit.mjs --dir dist
node bin/site-audit.mjs --dir deploy --base /leaving-cert-study/
node bin/site-audit.mjs --dir dist --max-image-kb 250
```

## Modules

### `web-kit/search`

- `searchTerms(query)` - lowercase whitespace terms.
- `scoreDoc(doc, terms)` - title hit 10, text hit 2 plus up to 4 repeat
  points. This is the exact score both study apps use.
- `snippet(doc, terms, {before, after, length})` - text window around the
  first match. Defaults match the study CommandPalette (45/120/130);
  `Search.svelte` used 55/150/160 and rushed the palette 40/110/120.
- `searchDocs(docs, query, {limit, kind, subject, terms})` - filter by
  kind/subject, require every term in title or text, score, sort by score then
  title, limit. Empty query returns `[]`.
- `matchesFilters(doc, {kind, subject})`, `subjectOptions(docs)`.
- `moveActive(index, length, delta)` - wrapping keyboard movement.
- `clampActive(index, length)`, `paletteKeyAction(key, {length, index})` -
  Escape/ArrowUp/ArrowDown/Enter actions.
- `isEditableTarget(target)` - keeps `/` from firing inside inputs.
- `readRecent(storage, key, {max, minLength})`,
  `addRecent(recent, value, {max, minLength, caseInsensitive})`,
  `rememberRecent(storage, key, value, options)` - recent searches.
  leaving-cert-study used `lc-cmdk-recent` with `minLength: 2`; rushed used
  `gk-web-recent-searches` with `caseInsensitive: true`.
- `loadSearchIndex(url, fetchImpl?)` - fetch and parse `search-index.json`,
  throwing `Search index returned <status>.`.

### `web-kit/review`

- `questionId(question)` - `<year>-<section>-<number>`.
- Spaced review (leaving-cert-study):
  `scheduleReviewState(reviews, id, now?)` (first tick, next in 1 day),
  `addDueReviewState(reviews, id, now?)` (quick recall, due now),
  `markReviewedState(reviews, id, now?)` (double interval, max 60 days),
  `clearReviewState(reviews, id)`, `isReviewDue(review, now?)`,
  `isReviewDueWithin(review, now?, days = 7)`.
- Marks and queue (both apps, rushed queue):
  `markedTotal(question, marks, id?)`,
  `setRubricMark(marks, question, index, checked, id?)` returning
  `{marks, complete}`,
  `reviewRank(question, marks, id?)` (0 below full, 1 fresh, 2 full),
  `reviewQueue(questions, marks, qid?)`, `reviewCounts(questions, marks, qid?)`,
  `pickWeakestTopic(stats)` (lowest ratio, larger marks pool on ties, `null`
  until at least one topic has a positive score).
- All state functions are pure and return a new object (or the same object
  when nothing changes), so Svelte assignments behave the same as before.

### `web-kit/storage`

Every function accepts a Storage-like object (or `null`) and never throws when
storage is missing, full or blocked.

- `getStorage(kind?, root?)`, `readRaw`, `writeRaw`, `removeRaw`.
- `readJson(storage, key, fallback, {validate})` - bad JSON and rejected
  values return the fallback; `writeJson`,
  `writeJsonIfNotEmpty` (removes empty maps/lists/strings).
- `storageKeys(storage, prefix?)` - sorted matching keys (works with the real
  localStorage and with plain fakes).
- `namespaced(prefix, ...parts)` - key builder.
- `readSettings(storage, key, defaults)` / `writeSettings(...)` - merge a
  saved object over defaults, ignoring non-objects.
- `debounce(fn, ms)` - with `cancel()` and `flush()`.
- `exportSnapshot(storage, {prefix, version, now})` - version 1 progress file
  `{version, exportedAt, data}` or `null` when empty.
- `parseSnapshot(input, {prefix, version})` - validates a file and returns
  `[key, value]` string pairs; throws the same user-facing messages as the
  ProgressManager import.
- `restoreSnapshot(storage, entries)` - writes entries, returns the count.

### `web-kit/theme`

- Four study themes: `STUDY_THEMES`, `normalizeStudyTheme(id)` (`grey` ->
  `grey-dark`, unknown -> `dark`), `readStudyTheme(storage, key?)`,
  `applyStudyTheme(doc, id, {storage, key, persist})` (root `data-theme`,
  `data-study-theme`, `data-palette`, `theme-color` meta, picker buttons and
  toggle label), `setStudyTheme(...)`.
- Dark/light/system choice:
  `readThemeChoice(storage, key?)`, `resolveTheme(choice, prefersLight)`,
  `nextThemeChoice(choice)` (dark -> light -> system -> dark),
  `applyThemeChoice(doc, choice, prefersLight, {storage, key, persist})`,
  `paintThemeChoiceToggle(button, {choice, resolvedTheme})`,
  `toggleThemeChoice(doc, {storage, key, prefersLight})`,
  `systemPrefersLight(win)`, `watchSystemTheme(win, onChange)`.
  Choice mode also updates the `theme-color` meta tag to the resolved theme
  colour (`#0b1220` dark, `#f7f6f2` light).
- Focus mode: `readFocus(storage, key?)`,
  `applyFocus(doc, on, {storage, key, persist})`,
  `toggleFocus(doc, {storage, key})`.
- First paint (no wrong-theme flash):
  `applyFirstPaintTheme(doc, {mode, storage, prefersLight, themeKey, focusKey})`
  sets the root theme/focus attributes and `focus-reading` class synchronously
  without needing picker buttons. `mode: "study"` is the four named themes;
  `mode: "choice"` is dark/light/system.
- `themeBootstrapScript({mode, themeKey, focusKey})` returns a small classic
  (non-module) script string to inline in `<head>` before the first paint. It
  reads the same `gk-web-theme` and `gk-web-focus` keys, handles blocked
  storage, and sets `data-theme`, `data-study-theme` or `data-theme-choice`,
  `data-palette`, `data-focus`, `focus-reading` and `theme-color`. In Astro:

  ```astro
  ---
  import { themeBootstrapScript } from "../lib/web-kit/theme.js";
  ---
  <script is:inline set:html={themeBootstrapScript({ mode: "study" })}></script>
  ```

  Use `mode: "choice"` for leaving-cert-study-rushed. Put it in `<head>`
  before the stylesheet links or main content so the saved theme and focus
  state are already on `<html>` when the first frame paints.

### `web-kit/offline`, `web-kit/offline-build` and `offline.css`

- `createWebManifest({name, shortName, description, themeColor, base, icons})`
  builds a small web app manifest. `base` defaults to `./` so relative sites
  (English-Read) work at any mount point; path prefixes like
  `/leaving-cert-study/` produce absolute icon and scope URLs.
- `createServiceWorkerSource({version, precache, cachePrefix, base})` builds
  a versioned service worker. Install precaches every built page/asset into
  `<cachePrefix><version>` and does **not** call `skipWaiting()`, so a new
  deploy waits for the page prompt. The default prefix is derived from `base`
  (for example `web-kit-study-`); set an explicit `sw.cachePrefix` for each
  site on a shared origin (`lc-core-`, `lc-rushed-`, `english-read-`) and make
  sure no prefix is the start of another.
  Activate deletes only older caches with this site's own prefix and claims
  open pages, so one site's worker never removes another site's offline files.
  Navigations are network-first (fresh deploy online, saved page when the
  network fails); precached static files are cache-first; audio, range
  requests, non-GET and cross-origin requests pass through.
- `generateOfflineAssets({outDir, base, manifest, precache, sw, version})`
  scans the built folder, skips files over 5 MiB, excludes `.map`/`404.html`/
  media through `precache` patterns, hashes the selected content and writes
  `manifest.webmanifest` and `sw.js` atomically. `checkOfflineAssets(...)`
  returns `{ok, manifest, serviceWorker}` when `--check` detects stale files.
- CLI: `web-kit-offline --dir dist --config offline.config.json` (add
  `--check` in CI). Config keys: `base`, `manifest`, `sw`, `precache`,
  `version`. Relative base `./` is for no-build sites; study apps use the
  deployed base path.
- `initOfflineUI({base, checkIntervalMs})` registers `sw.js`, listens for
  `online`/`offline`, shows the shared **offline ready** message once per
  session and the **offline** banner when the connection drops, and shows the
  **new version** prompt with a Refresh button when a waiting worker is
  found. `initOffline(...)` returns the state controller (`getState`,
  `subscribe`, `applyUpdate`, `checkForUpdate`) for custom UI or tests.
- Standard DOM hooks: `[data-offline-status]`, `[data-pwa-update]`,
  `[data-pwa-update-text]`, `[data-pwa-update-refresh]`. `styles/offline.css`
  styles those elements and is hidden in print.
- Safety rules: `sw.js` and `manifest.webmanifest` are not precached as
  assets (the manifest is added explicitly), `404.html` and audio stay online,
  a new worker waits for the user, old caches are removed only after the new
  worker activates, and cache cleanup is limited to the site's own prefix.

### `web-kit/link-checker` and `styles/print.css`

- `checkSite({dir, base, cwd})` returns
  `{ok, dist, base, files, checked, missing, skipped}`; throws for a missing
  folder or a folder with no HTML.
- `runCli(argv, {stdout, stderr, cwd})` returns an exit code.
- Double-quoted links are checked; single-quoted links are reported as notes
  (same as the original study checker). External links, fragments and
  protocol-relative links are skipped.
- `styles/print.css` collects the print rules from `base.css`, `app.css` and
  `features.css`. Load it last; it only contains `@media print` rules, so
  screen rendering does not change. It hides `.demo` blocks when printing,
  matching the original study stylesheets, so adopters do not need a local
  `.demo` print override. It also hides overlays and dialogs (`.palette-backdrop`,
  `.palette`, `.nav-drawer`, `[role="dialog"]`, `[aria-modal="true"]`),
  status and install elements (`.toast`, `.offline-status`, `.pwa-update`,
  `.install-dock`), saved bank sets (`.bank-sets`) and interactive review
  controls (`.keys-panel`, `.review-note`, `.recall-panel`, `.qjump`, `.qnote`,
  `.qclear`, `.qbox`, `.qbar`, `.mock-review`, and all `button`, `input`,
  `select` and `textarea` elements). Question-bank cards, rubric checks, tags
  and code blocks are flattened to dark text on white paper in every theme.

## Adoption map (what is duplicated where)

| Site | Duplicated code | Use from web-kit |
| --- | --- | --- |
| leaving-cert-study | `engine/app/scripts/check-links.mjs` | `bin/check-links.mjs` / `lib/link-checker.js` |
| leaving-cert-study | `components/CommandPalette.svelte` scoring, snippet, recent key, keyboard wrap; `components/Search.svelte` scoring, snippet, filters | `web-kit/search` |
| leaving-cert-study | `components/Bank.svelte` `scheduleReview`, `markReviewed`, `clearReview`, `addRecallToReview`, `dueReviews`, `weekReviews`, `markedTotal`, `setMark` | `web-kit/review` |
| leaving-cert-study | `components/ProgressManager.svelte` `try/catch` storage reads/writes, `exportProgress`, `importProgress`, `readEntries` prefix scan | `web-kit/storage` |
| leaving-cert-study | `layouts/Base.astro` theme/focus inline script; `components/CommandPalette.svelte` `toggleFocus` | `web-kit/theme` |
| leaving-cert-study | `astro.config.mjs` PWA plugin, `Base.astro` update toast/offline banner, `features.css` banner rules | `web-kit/offline`, `web-kit/offline-build`, `offline.css`, `scripts/build-offline.mjs` |
| leaving-cert-study | `styles/{base,app,features}.css` `@media print` blocks | `styles/print.css` |
| leaving-cert-study-rushed | `engine/app/scripts/check-links.mjs` | `bin/check-links.mjs` |
| leaving-cert-study-rushed | `components/CommandPalette.svelte` scoring, snippet, `RECENT_KEY` recents, keyboard wrap; `components/Search.svelte` scoring, snippet, filters | `web-kit/search` |
| leaving-cert-study-rushed | `components/Bank.svelte` `reviewRank`, `reviewQueue`, `reviewCounts`, `markedTotal`, `setMark` | `web-kit/review` |
| leaving-cert-study-rushed | `components/ProgressManager.svelte` storage wrappers, `readEntries`, export/import snapshot | `web-kit/storage` |
| leaving-cert-study-rushed | `layouts/Base.astro` dark/light/system script and cycle toggle | `web-kit/theme` |
| leaving-cert-study-rushed | `astro.config.mjs` PWA plugin and `Base.astro` update registration | `web-kit/offline`, `web-kit/offline-build`, `offline.css`, `scripts/build-offline.mjs` |
| leaving-cert-study-rushed | `styles/{base,app}.css` `@media print` blocks | `styles/print.css` |
| English-Read | `index.html` `slowreader_text` / `slowreader_settings_v1` reads and writes, debounce of the saved text, settings JSON validation | `web-kit/storage` |
| English-Read | (optional) print rules for the reader page | `styles/print.css` |
| English-Read | no-build page shell, manifest/icons, update banner and service worker | `web-kit/offline`, `web-kit/offline-build`, `offline.css`, `scripts/offline.mjs` |

## Test

```
npm test            # node --test tests/*.test.mjs + tests/selftest.sh
bash tests/selftest.sh
```

Needs Node 20 or newer. Tests use only `node:test`, `node:assert/strict` and
temporary folders.

## What does not belong here

- Astro, Svelte or page markup.
- Content: subjects, notes, questions, audio, generated sites.
- Build tooling or npm dependencies.
