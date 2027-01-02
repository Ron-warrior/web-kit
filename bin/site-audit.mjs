#!/usr/bin/env node
// Audit a built static site in one command: internal links, page metadata,
// image sizes and sitemap.xml.
//
//   node site-audit.mjs [--dir dist] [--base /] [--max-image-kb 500]
//
// --dir           folder with the built site (default: dist)
// --base          path prefix the site is served under, e.g. /leaving-cert-study/
// --max-image-kb  largest allowed image size in KiB (default: 500)
// --help          show this help
//
// Checks:
//   internal-links  every internal double-quoted href/src points to a real file
//   titles          every HTML page has a non-empty <title>
//   descriptions    every HTML page has a non-empty meta description
//   og-tags         every HTML page has og:title, og:description and og:image
//   images          every image is at or below the size limit
//   sitemap         sitemap.xml exists at the site root and has a urlset
//
// Prints a CHECK/STATUS/DETAILS table. Exit code 1 when any row is an error
// (or the folder is missing or has no HTML files); exit code 2 for bad arguments.

import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { checkSite, walkHtml } from "../lib/link-checker.js";

const IMAGE_EXTENSIONS = new Set([
  ".png",
  ".jpg",
  ".jpeg",
  ".gif",
  ".webp",
  ".avif",
  ".bmp",
  ".ico",
  ".svg",
]);

const USAGE =
  "Usage: site-audit.mjs [--dir DIR] [--base PATH] [--max-image-kb KiB] [--help]\n" +
  "\n" +
  "Audit a built static site and print a CHECK/STATUS/DETAILS table.\n" +
  "Exit code 1 when any check fails; exit code 2 for bad arguments.\n" +
  "\n" +
  "  --dir DIR            built site folder (default: dist)\n" +
  "  --base PATH          path prefix the site is served under (default: /)\n" +
  "  --max-image-kb KiB   largest allowed image size in KiB (default: 500)\n" +
  "  --help, -h           show this help\n";

function decodeEntities(value) {
  return value
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number(dec)));
}

function parseAttrs(tag) {
  const attrs = {};
  const re = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/g;
  for (const match of tag.matchAll(re)) {
    const value = match[2] ?? match[3] ?? match[4] ?? "";
    attrs[match[1].toLowerCase()] = decodeEntities(value.trim());
  }
  return attrs;
}

function pageInfo(html) {
  const clean = html.replace(/<script[\s\S]*?<\/script>/gi, "");
  const titleMatch = clean.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? decodeEntities(titleMatch[1].replace(/<[^>]*>/g, "")).trim() : "";
  const meta = { description: "", "og:title": "", "og:description": "", "og:image": "" };
  for (const tag of clean.matchAll(/<meta\b[^>]*>/gi)) {
    const attrs = parseAttrs(tag[0]);
    const key = (attrs.property ?? attrs.name ?? "").toLowerCase();
    if (key in meta && attrs.content && !meta[key]) meta[key] = attrs.content;
  }
  return { title, meta };
}

function walkImages(directory) {
  const images = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) images.push(...walkImages(full));
    else if (entry.isFile() && IMAGE_EXTENSIONS.has(path.extname(entry.name).toLowerCase())) {
      images.push({ file: full, size: statSync(full).size });
    }
  }
  return images;
}

function formatKb(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  return `${(bytes / 1024).toFixed(1)} KiB`;
}

function parseArgs(argv) {
  const args = { dir: "dist", base: "/", maxImageKb: 500, help: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = () => {
      i += 1;
      if (i >= argv.length) throw new Error(`missing value for ${arg}`);
      return argv[i];
    };
    if (arg === "--dir") args.dir = next();
    else if (arg === "--base") args.base = next();
    else if (arg === "--max-image-kb") {
      const raw = next();
      const value = Number(raw);
      if (!Number.isFinite(value) || value <= 0) {
        throw new Error(`--max-image-kb must be a positive number, got: ${raw}`);
      }
      args.maxImageKb = value;
    } else if (arg === "--help" || arg === "-h") args.help = true;
    else throw new Error(`unknown argument: ${arg}`);
  }
  return args;
}

function renderTable(rows) {
  const headers = ["CHECK", "STATUS", "DETAILS"];
  const widths = [0, 1, 2].map((i) =>
    Math.max(headers[i].length, ...rows.map((row) => String(row[i]).length)),
  );
  const line = (cells) =>
    [0, 1, 2].map((i) => String(cells[i]).padEnd(widths[i])).join("  ").trimEnd();
  return [line(headers), ...rows.map(line)].join("\n");
}

export async function runCli(argv, io = {}) {
  const stdout = io.stdout ?? ((line) => process.stdout.write(`${line}\n`));
  const stderr = io.stderr ?? ((line) => process.stderr.write(`${line}\n`));
  let args;
  try {
    args = parseArgs(argv);
  } catch (error) {
    stderr(`site-audit: ${error.message}`);
    return 2;
  }
  if (args.help) {
    stdout(USAGE.trimEnd());
    return 0;
  }

  const dist = path.resolve(args.dir);
  const rows = [];
  try {
    if (!existsSync(dist) || !statSync(dist).isDirectory()) {
      throw new Error(`${dist} is missing. Build the site first.`);
    }
    const pages = walkHtml(dist);
    if (pages.length === 0) throw new Error(`no HTML files in ${dist}`);

    // 1. Internal links (same rules and base handling as bin/check-links.mjs).
    const links = checkSite({ dir: args.dir, base: args.base });
    rows.push([
      "internal-links",
      links.ok ? "ok" : "error",
      links.ok
        ? `${links.checked} link(s) checked in ${links.files} HTML file(s)`
        : `${links.missing.length} missing: ${links.missing.join("; ")}`,
    ]);

    // 2. Titles, descriptions and Open Graph tags, page by page.
    const missingTitle = [];
    const missingDescription = [];
    const missingOg = [];
    for (const file of pages) {
      const rel = path.relative(dist, file);
      const { title, meta } = pageInfo(readFileSync(file, "utf8"));
      if (!title) missingTitle.push(String(rel));
      if (!meta.description) missingDescription.push(String(rel));
      const absent = ["og:title", "og:description", "og:image"].filter((key) => !meta[key]);
      if (absent.length) missingOg.push(`${rel} (${absent.join(", ")})`);
    }
    rows.push([
      "titles",
      missingTitle.length ? "error" : "ok",
      missingTitle.length
        ? `${missingTitle.length} page(s) missing title: ${missingTitle.join("; ")}`
        : `all ${pages.length} page(s) have a title`,
    ]);
    rows.push([
      "descriptions",
      missingDescription.length ? "error" : "ok",
      missingDescription.length
        ? `${missingDescription.length} page(s) missing meta description: ${missingDescription.join("; ")}`
        : `all ${pages.length} page(s) have a meta description`,
    ]);
    rows.push([
      "og-tags",
      missingOg.length ? "error" : "ok",
      missingOg.length
        ? `${missingOg.length} page(s) missing og tags: ${missingOg.join("; ")}`
        : `all ${pages.length} page(s) have og:title, og:description and og:image`,
    ]);

    // 3. Oversized images.
    const limitBytes = args.maxImageKb * 1024;
    const images = walkImages(dist);
    const oversized = images
      .filter((image) => image.size > limitBytes)
      .sort((a, b) => b.size - a.size)
      .map((image) => `${path.relative(dist, image.file)} (${formatKb(image.size)})`);
    const largest = images.reduce((max, image) => (image.size > max.size ? image : max), {
      file: "",
      size: 0,
    });
    rows.push([
      "images",
      oversized.length ? "error" : "ok",
      oversized.length
        ? `${oversized.length} image(s) over ${args.maxImageKb} KiB: ${oversized.join("; ")}`
        : `${images.length} image(s), largest ${largest.file ? `${path.relative(dist, largest.file)} ` : ""}${formatKb(largest.size)} (limit ${args.maxImageKb} KiB)`,
    ]);

    // 4. Sitemap at the site root.
    const sitemapPath = path.join(dist, "sitemap.xml");
    let sitemapDetail = "sitemap.xml found";
    let sitemapOk = false;
    if (!existsSync(sitemapPath) || !statSync(sitemapPath).isFile()) {
      sitemapDetail = "sitemap.xml is missing";
    } else {
      const sitemap = readFileSync(sitemapPath, "utf8");
      if (!/<(?:urlset|sitemapindex)\b/i.test(sitemap)) {
        sitemapDetail = "sitemap.xml has no <urlset> or <sitemapindex>";
      } else {
        sitemapOk = true;
      }
    }
    rows.push(["sitemap", sitemapOk ? "ok" : "error", sitemapDetail]);
  } catch (error) {
    stderr(`site-audit: ${error instanceof Error ? error.message : String(error)}`);
    return 1;
  }

  stdout(renderTable(rows));
  return rows.some((row) => row[1] === "error") ? 1 : 0;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  process.exitCode = await runCli(process.argv.slice(2));
}
