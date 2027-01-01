// Core of the static-site link checker. The CLI in bin/check-links.mjs is a
// thin wrapper around checkSite()/runCli(); the study apps can also import
// this module directly in a test or build script.

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, extname, join, relative, resolve } from "node:path";

/** Walk `directory` and return every `.html` file, in directory order. */
export function walkHtml(directory) {
  const files = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const full = join(directory, entry.name);
    if (entry.isDirectory()) files.push(...walkHtml(full));
    else if (entry.isFile() && entry.name.endsWith(".html")) files.push(full);
  }
  return files;
}

/**
 * Resolve an internal `href`/`src` to the file it must point to. Handles
 * query strings and fragments, a site served under a path prefix, relative
 * links, directory indexes and extensionless directory links.
 *
 * @param {string} file absolute path of the HTML file containing the link
 * @param {string} href raw link value
 * @param {string} dist absolute path of the built site
 * @param {string} base normalized base path, always ending in "/"
 * @returns {string|null} absolute target path, or null for an empty link
 */
export function targetFor(file, href, dist, base) {
  let withoutQuery = href.split("?")[0].split("#")[0];
  if (!withoutQuery) return null;
  if (base !== "/" && withoutQuery === base.slice(0, -1)) withoutQuery = "/";
  else if (base !== "/" && withoutQuery.startsWith(base)) {
    withoutQuery = `/${withoutQuery.slice(base.length)}`;
  }
  const clean = withoutQuery.startsWith("/")
    ? join(dist, withoutQuery)
    : resolve(dirname(file), withoutQuery);
  if (clean.endsWith("/")) return join(clean, "index.html");
  if (!extname(clean)) {
    const directoryIndex = join(clean, "index.html");
    if (existsSync(directoryIndex)) return directoryIndex;
  }
  return clean;
}

/**
 * Pull `href`/`src` values out of HTML. Double-quoted values are checked;
 * single-quoted values are reported as skipped notes (matching the original
 * checker's behaviour). `<script>` contents are ignored.
 *
 * @param {string} html
 * @returns {{links: Array<{href: string, quote: '"'|"'"}>}}
 */
export function extractLinks(html) {
  const links = [];
  const clean = html.replace(/<script[\s\S]*?<\/script>/gi, "");
  for (const match of clean.matchAll(/\s(?:href|src)="([^"]+)"/g)) {
    links.push({ href: match[1], quote: '"' });
  }
  for (const match of clean.matchAll(/\s(?:href|src)='([^']+)'/g)) {
    links.push({ href: match[1], quote: "'" });
  }
  return { links };
}

function isExternal(href) {
  return /^(https?:|mailto:|tel:|javascript:|data:)/.test(href);
}

/**
 * Check every internal link in a built static site.
 *
 * @param {{dir: string, base?: string, cwd?: string}} options
 * @returns {{
 *   ok: boolean, dist: string, base: string, files: number, checked: number,
 *   missing: string[], skipped: string[]
 * }}
 */
export function checkSite({ dir, base = "/", cwd = process.cwd() }) {
  const dist = resolve(cwd, dir);
  const normalizedBase = String(base || "/").replace(/\/?$/, "/");
  if (!existsSync(dist) || !statSync(dist).isDirectory()) {
    throw new Error(`${dist} is missing. Build the site first.`);
  }
  const files = walkHtml(dist);
  if (files.length === 0) throw new Error(`no HTML files in ${dist}`);

  const missing = [];
  const skipped = [];
  let checked = 0;

  for (const file of files) {
    const { links } = extractLinks(readFileSync(file, "utf8"));
    for (const { href, quote } of links) {
      if (
        !href ||
        href.startsWith("#") ||
        href.startsWith("//") ||
        isExternal(href)
      ) {
        continue;
      }
      if (quote === "'") {
        skipped.push(`${relative(dist, file)} -> ${href} (single quotes, not checked)`);
        continue;
      }
      const target = targetFor(file, href, dist, normalizedBase);
      if (!target) continue;
      checked += 1;
      if (!existsSync(target) || !statSync(target).isFile()) {
        missing.push(`${relative(dist, file)} -> ${href}`);
      }
    }
  }

  return {
    ok: missing.length === 0,
    dist,
    base: normalizedBase,
    files: files.length,
    checked,
    missing,
    skipped,
  };
}

/**
 * Run the CLI and return the exit code instead of exiting. `stdout`/`stderr`
 * can be replaced for tests.
 *
 * @param {string[]} argv
 * @param {{stdout?: (line: string) => void, stderr?: (line: string) => void, cwd?: string}} [io]
 * @returns {number}
 */
export function runCli(argv = process.argv.slice(2), io = {}) {
  const stdout = io.stdout ?? ((line) => console.log(line));
  const stderr = io.stderr ?? ((line) => console.error(line));
  const cwd = io.cwd ?? process.cwd();

  const arg = (name, fallback) => {
    const i = argv.indexOf(name);
    return i >= 0 && argv[i + 1] ? argv[i + 1] : fallback;
  };
  if (argv.includes("--help") || argv.includes("-h")) {
    stdout("usage: check-links.mjs [--dir dist] [--base /] [--quiet]");
    return 0;
  }
  const dir = arg("--dir", "dist");
  const base = arg("--base", "/");
  const quiet = argv.includes("--quiet");

  let result;
  try {
    result = checkSite({ dir, base, cwd });
  } catch (error) {
    stderr(error instanceof Error ? error.message : String(error));
    return 1;
  }

  if (!quiet) {
    for (const note of result.skipped) stderr(`note: ${note}`);
  }
  if (result.missing.length) {
    for (const item of result.missing) stderr(`missing: ${item}`);
    stderr(
      `${result.missing.length} missing link(s) in ${result.files} HTML file(s), ${result.checked} checked.`,
    );
    return 1;
  }
  stdout(`ok: ${result.checked} links checked in ${result.files} HTML file(s).`);
  return 0;
}
