# web-kit

Shared tools for the static web apps: leaving-cert-study, leaving-cert-study-rushed
and English-Read.

## What is in it

- `bin/check-links.mjs` - check every internal `href`/`src` in a built static
  site points to a real file. Works with a site served under a path prefix
  (`--base /project/`). Written from the study app's link checker.
- `tests/selftest.sh` - a fake site, a good build and a broken build.

## What does not belong here

- Astro, Svelte or page code.
- Content: subjects, notes, questions, audio.

## Use it

```
# after npm run build
node /path/to/web-kit/bin/check-links.mjs --dir dist

# served under a prefix
node /path/to/web-kit/bin/check-links.mjs --dir deploy --base /leaving-cert-study/
```

Or copy `bin/check-links.mjs` into the app, as the study app does.

## Status

- leaving-cert-study-rushed: has its own copy in `engine/app/scripts/check-links.mjs`.
  It is the source of this tool.
- leaving-cert-study: not adopted. Same engine folder layout, so it can use the same copy.
- English-Read: not adopted. Its built site is the `deploy/` folder.
- `check-links.mjs` is tested here on a fake site and passed.
