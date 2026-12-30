#!/usr/bin/env node
// Check that every internal href/src in a built static site points to a real file.
//
//   node check-links.mjs [--dir dist] [--base /] [--quiet]
//
// --dir   folder with the built site (default: dist)
// --base  path prefix the site is served under, e.g. /leaving-cert-study/ (default: /)
// --quiet print only the summary line
//
// External links (http, https, mailto, tel, data, javascript), fragments and
// protocol-relative links are skipped. Exit code 1 when a link is missing or the
// folder has no HTML files.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, extname, join, relative, resolve } from "node:path";

function arg(name, fallback) {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

const dist = resolve(arg("--dir", "dist"));
const base = arg("--base", "/").replace(/\/?$/, "/");
const quiet = process.argv.includes("--quiet");

if (!existsSync(dist) || !statSync(dist).isDirectory()) {
  console.error(`${dist} is missing. Build the site first.`);
  process.exit(1);
}

function walk(directory) {
  const files = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const full = join(directory, entry.name);
    if (entry.isDirectory()) files.push(...walk(full));
    else if (entry.isFile() && entry.name.endsWith(".html")) files.push(full);
  }
  return files;
}

function targetFor(file, href) {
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

const missing = [];
const skipped = [];
let checked = 0;
const files = walk(dist);

if (files.length === 0) {
  console.error(`no HTML files in ${dist}`);
  process.exit(1);
}

for (const file of files) {
  const html = readFileSync(file, "utf8").replace(/<script[\s\S]*?<\/script>/gi, "");
  for (const match of html.matchAll(/\s(?:href|src)="([^"]+)"/g)) {
    const href = match[1];
    if (
      !href ||
      href.startsWith("#") ||
      href.startsWith("//") ||
      /^(https?:|mailto:|tel:|javascript:|data:)/.test(href)
    ) {
      continue;
    }
    const target = targetFor(file, href);
    if (!target) continue;
    checked += 1;
    if (!existsSync(target) || !statSync(target).isFile()) {
      missing.push(`${relative(dist, file)} -> ${href}`);
    }
  }
  for (const match of html.matchAll(/\s(?:href|src)='([^']+)'/g)) {
    const href = match[1];
    if (!href || href.startsWith("#") || /^(https?:|mailto:|tel:|javascript:|data:)/.test(href)) continue;
    skipped.push(`${relative(dist, file)} -> ${href} (single quotes, not checked)`);
  }
}

if (!quiet) {
  for (const s of skipped) console.warn(`note: ${s}`);
}
if (missing.length) {
  for (const m of missing) console.error(`missing: ${m}`);
  console.error(`${missing.length} missing link(s) in ${files.length} HTML file(s), ${checked} checked.`);
  process.exit(1);
}
console.log(`ok: ${checked} links checked in ${files.length} HTML file(s).`);
