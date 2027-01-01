import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import {
  walkHtml,
  targetFor,
  extractLinks,
  checkSite,
  runCli,
} from "../lib/link-checker.js";

const HERE = fileURLToPath(new URL(".", import.meta.url));
const BIN = resolve(HERE, "..", "bin", "check-links.mjs");

function tempDir() {
  return mkdtempSync(join(tmpdir(), "web-kit-links-"));
}

function site(files) {
  const root = tempDir();
  for (const [path, content] of Object.entries(files)) {
    const full = join(root, path);
    mkdirSync(resolve(full, ".."), { recursive: true });
    writeFileSync(full, content);
  }
  return root;
}

const GOOD = {
  "index.html": [
    "<!doctype html>",
    '<a href="/sub/">s</a>',
    '<a href="proj/">p</a>',
    '<img src="/assets/a.png">',
    '<a href="https://example.com">x</a>',
    '<a href="mailto:a@example.com">m</a>',
    '<a href="#top">t</a>',
    '<a href="//cdn.example.com/x.js">p</a>',
    "<script>const x = '<a href=\"/ignored\">';</script>",
  ].join(""),
  "sub/index.html": "<!doctype html><p>sub</p>",
  "proj/index.html": '<!doctype html><img src="/assets/a.png">',
  "assets/a.png": "png",
};

test("walkHtml finds every HTML file recursively", () => {
  const dir = site(GOOD);
  try {
    const files = walkHtml(dir).map((f) => f.slice(dir.length + 1)).sort();
    assert.deepEqual(files, ["index.html", "proj/index.html", "sub/index.html"]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("extractLinks returns double-quoted links to check and single-quoted notes", () => {
  const { links } = extractLinks(
    '<a href="/a.html">a</a><img src="/b.png"><a href=\'/c.html\'>c</a><script>"<a href=\'/no\'>"</script>',
  );
  assert.deepEqual(links, [
    { href: "/a.html", quote: '"' },
    { href: "/b.png", quote: '"' },
    { href: "/c.html", quote: "'" },
  ]);
});

test("targetFor handles base prefixes, queries, hashes and directory indexes", () => {
  const dir = site(GOOD);
  try {
    const index = join(dir, "index.html");
    assert.equal(targetFor(index, "/sub/", dir, "/"), join(dir, "sub", "index.html"));
    assert.equal(targetFor(index, "/sub/?q=1#x", dir, "/"), join(dir, "sub", "index.html"));
    assert.equal(targetFor(index, "proj/", dir, "/"), join(dir, "proj", "index.html"));
    assert.equal(targetFor(index, "/assets/a.png", dir, "/"), join(dir, "assets", "a.png"));
    assert.equal(targetFor(index, "/sub/", dir, "/proj/"), join(dir, "sub", "index.html"));
    assert.equal(targetFor(index, "/proj/", dir, "/proj/"), join(dir, "index.html"));
    assert.equal(targetFor(index, "/proj/proj/", dir, "/proj/"), join(dir, "proj", "index.html"));
    assert.equal(targetFor(index, "#only", dir, "/"), null);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("checkSite passes a good site and skips external links", () => {
  const dir = site(GOOD);
  try {
    const result = checkSite({ dir, quiet: true });
    assert.equal(result.ok, true);
    assert.equal(result.files, 3);
    assert.equal(result.checked, 4);
    assert.deepEqual(result.missing, []);
    assert.deepEqual(result.skipped, []);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("checkSite reports missing internal links", () => {
  const dir = site({
    "index.html": '<!doctype html><a href="/nope.html">n</a><img src="missing.png">',
  });
  try {
    const result = checkSite({ dir });
    assert.equal(result.ok, false);
    assert.equal(result.checked, 2);
    assert.deepEqual(result.missing, [
      "index.html -> /nope.html",
      "index.html -> missing.png",
    ]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("checkSite handles a site served under a path prefix", () => {
  const dir = site({
    "index.html": '<!doctype html><a href="/proj/">p</a><img src="/proj/assets/a.png">',
    "proj/index.html": "<!doctype html><p>p</p>",
    "assets/a.png": "png",
  });
  try {
    const ok = checkSite({ dir, base: "/proj/" });
    assert.equal(ok.ok, true);
    assert.equal(ok.checked, 2);
    // Without the prefix the asset link does not resolve (the directory link
    // still matches proj/index.html on disk).
    const bad = checkSite({ dir, base: "/" });
    assert.equal(bad.ok, false);
    assert.deepEqual(bad.missing, ["index.html -> /proj/assets/a.png"]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("checkSite notes single-quoted links instead of failing on them", () => {
  const dir = site({ "index.html": "<!doctype html><a href='/missing.html'>m</a>" });
  try {
    const result = checkSite({ dir });
    assert.equal(result.ok, true);
    assert.equal(result.checked, 0);
    assert.deepEqual(result.skipped, [
      "index.html -> /missing.html (single quotes, not checked)",
    ]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("checkSite throws for a missing folder or a folder with no HTML", () => {
  const dir = tempDir();
  try {
    assert.throws(
      () => checkSite({ dir: join(dir, "nope") }),
      /is missing\. Build the site first\./,
    );
    writeFileSync(join(dir, "readme.txt"), "no html here");
    assert.throws(() => checkSite({ dir }), /no HTML files in/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("runCli writes the expected output and exit codes", () => {
  const dir = site(GOOD);
  try {
    const out = [];
    const err = [];
    const code = runCli(["--dir", dir, "--quiet"], {
      cwd: tmpdir(),
      stdout: (line) => out.push(line),
      stderr: (line) => err.push(line),
    });
    assert.equal(code, 0);
    assert.deepEqual(err, []);
    assert.deepEqual(out, ["ok: 4 links checked in 3 HTML file(s)."]);

    const badDir = site({ "index.html": '<!doctype html><a href="/gone.html">g</a>' });
    const badOut = [];
    const badErr = [];
    const badCode = runCli(["--dir", badDir], {
      stdout: (line) => badOut.push(line),
      stderr: (line) => badErr.push(line),
    });
    assert.equal(badCode, 1);
    assert.deepEqual(badOut, []);
    assert.deepEqual(badErr, [
      "missing: index.html -> /gone.html",
      "1 missing link(s) in 1 HTML file(s), 1 checked.",
    ]);
    rmSync(badDir, { recursive: true, force: true });

    const missingOut = [];
    const missingErr = [];
    assert.equal(
      runCli(["--dir", join(dir, "nope")], {
        stdout: (line) => missingOut.push(line),
        stderr: (line) => missingErr.push(line),
      }),
      1,
    );
    assert.match(missingErr[0], /is missing\. Build the site first\./);

    const help = [];
    assert.equal(runCli(["--help"], { stdout: (line) => help.push(line) }), 0);
    assert.match(help[0], /^usage:/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("check-links.mjs CLI works as a child process", () => {
  const dir = site({
    "index.html": [
      "<!doctype html>",
      '<a href="/ok.html">ok</a>',
      "<a href='/note.html'>note</a>",
    ].join(""),
    "ok.html": "<!doctype html>ok",
  });
  try {
    const good = spawnSync(process.execPath, [BIN, "--dir", dir], { encoding: "utf8" });
    assert.equal(good.status, 0);
    assert.match(good.stdout, /^ok: 1 links checked in 2 HTML file\(s\)\./m);
    assert.match(good.stderr, /^note: index\.html -> \/note\.html \(single quotes, not checked\)/m);

    const quiet = spawnSync(process.execPath, [BIN, "--dir", dir, "--quiet"], {
      encoding: "utf8",
    });
    assert.equal(quiet.status, 0);
    assert.equal(quiet.stderr, "");

    writeFileSync(join(dir, "ok.html"), '<!doctype html><a href="/missing.html">x</a>');
    const bad = spawnSync(process.execPath, [BIN, "--dir", dir, "--quiet"], {
      encoding: "utf8",
    });
    assert.equal(bad.status, 1);
    assert.match(bad.stderr, /missing: ok\.html -> \/missing\.html/);
    assert.match(bad.stderr, /1 missing link\(s\)/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
