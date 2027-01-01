// Node-only generator for the web-kit offline layer.
//
// Scans a built static site, writes manifest.webmanifest and sw.js, and returns
// the exact precache list and content-hash version used by the service worker.

import { createHash } from "node:crypto";
import { readdir, readFile, stat, writeFile, rename, mkdir, rm } from "node:fs/promises";
import path from "node:path";
import { createServiceWorkerSource, createWebManifest, resolveCachePrefix } from "./offline.js";

export const DEFAULT_PRECACHE_INCLUDE = Object.freeze([
  "**/*.html",
  "**/*.js",
  "**/*.mjs",
  "**/*.css",
  "**/*.json",
  "**/*.svg",
  "**/*.png",
  "**/*.jpg",
  "**/*.jpeg",
  "**/*.webp",
  "**/*.ico",
  "**/*.woff",
  "**/*.woff2",
  "**/*.ttf",
]);

export const DEFAULT_PRECACHE_EXCLUDE = Object.freeze([
  "sw.js",
  "manifest.webmanifest",
  "**/*.map",
  "_headers",
  ".nojekyll",
]);

function globToRegExp(glob) {
  const text = String(glob).replace(/\\/g, "/").replace(/^\/+/, "");
  let out = "^";
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (char === "*") {
      if (text[i + 1] === "*") {
        if (text[i + 2] === "/") {
          out += "(?:.*/)?";
          i += 2;
        } else {
          out += ".*";
          i += 1;
        }
      } else {
        out += "[^/]*";
      }
    } else if (char === "?") {
      out += "[^/]";
    } else {
      out += char.replace(/[.+^${}()|[\]\\]/g, "\\$&");
    }
  }
  return new RegExp(`${out}$`);
}

function matchesAny(rel, patterns) {
  return patterns.some((pattern) => globToRegExp(pattern).test(rel));
}

async function listFiles(root) {
  const out = [];
  async function walk(dir) {
    const entries = await readdir(dir, { withFileTypes: true });
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        await walk(full);
      } else if (entry.isFile()) {
        out.push(path.relative(root, full).split(path.sep).join("/"));
      }
    }
  }
  await walk(root);
  return out;
}

async function writeAtomic(file, content) {
  const tmp = `${file}.tmp-${process.pid}`;
  await writeFile(tmp, content, "utf8");
  await rename(tmp, file);
}

/**
 * Write manifest.webmanifest and sw.js for a built site.
 *
 * @param {object} options
 * @param {string} options.outDir built site folder
 * @param {string} [options.base="./"] deployed base or "./" for relative URLs
 * @param {object} options.manifest options for createWebManifest()
 * @param {object} [options.sw] extra options: {cachePrefix, skipWaitingType}
 * @param {object} [options.precache] {include, exclude, maxFileBytes}
 * @param {string} [options.version] optional fixed version instead of content hash
 * @param {boolean} [options.write=true] write files; false returns content only
 */
export async function generateOfflineAssets(options = {}) {
  const outDir = path.resolve(options.outDir ?? "dist");
  const info = await stat(outDir).catch(() => null);
  if (!info || !info.isDirectory()) throw new Error(`Offline output folder not found: ${outDir}`);

  const base = options.base ?? "./";
  const manifestOptions = options.manifest ?? {};
  const precacheOptions = options.precache ?? {};
  const include = precacheOptions.include ?? DEFAULT_PRECACHE_INCLUDE;
  const exclude = precacheOptions.exclude ?? DEFAULT_PRECACHE_EXCLUDE;
  const maxFileBytes = precacheOptions.maxFileBytes ?? 5 * 1024 * 1024;
  const skip = new Set(["sw.js", "manifest.webmanifest"]);

  const files = await listFiles(outDir);
  const selected = [];
  for (const rel of files) {
    if (skip.has(rel)) continue;
    if (!matchesAny(rel, include)) continue;
    if (matchesAny(rel, exclude)) continue;
    const full = path.join(outDir, rel);
    const fileInfo = await stat(full);
    if (fileInfo.size > maxFileBytes) continue;
    selected.push({ rel, full, data: await readFile(full) });
  }
  selected.sort((a, b) => a.rel.localeCompare(b.rel));

  const manifest = createWebManifest({ ...manifestOptions, base });
  const manifestContent = `${JSON.stringify(manifest, null, 2)}\n`;
  const precache = [...selected.map((entry) => entry.rel), "manifest.webmanifest"].sort();

  const hash = createHash("sha256");
  for (const entry of selected) {
    hash.update(entry.rel);
    hash.update("\0");
    hash.update(entry.data);
    hash.update("\0");
  }
  hash.update("manifest.webmanifest");
  hash.update("\0");
  hash.update(manifestContent);
  const version = options.version ? String(options.version) : hash.digest("hex").slice(0, 16);
  const cachePrefix = resolveCachePrefix({ cachePrefix: options.sw?.cachePrefix, base });
  const swContent = createServiceWorkerSource({
    ...(options.sw ?? {}),
    cachePrefix,
    version,
    precache,
  });

  const manifestPath = path.join(outDir, "manifest.webmanifest");
  const serviceWorkerPath = path.join(outDir, "sw.js");
  if (options.write !== false) {
    await mkdir(outDir, { recursive: true });
    await writeAtomic(manifestPath, manifestContent);
    await writeAtomic(serviceWorkerPath, swContent);
  }
  return {
    outDir,
    base,
    version,
    cacheName: `${cachePrefix}${version}`,
    precache,
    manifest,
    manifestContent,
    serviceWorkerContent: swContent,
    manifestPath,
    serviceWorkerPath,
  };
}

/**
 * Check that the generated files in outDir match the current build.
 * Returns {ok, manifest, serviceWorker, result}.
 */
export async function checkOfflineAssets(options = {}) {
  const result = await generateOfflineAssets({ ...options, write: false });
  const currentManifest = await readFile(result.manifestPath, "utf8").catch(() => null);
  const currentSw = await readFile(result.serviceWorkerPath, "utf8").catch(() => null);
  const manifest = currentManifest === result.manifestContent;
  const serviceWorker = currentSw === result.serviceWorkerContent;
  return { ok: manifest && serviceWorker, manifest, serviceWorker, result };
}

export async function removeOfflineAssets(outDir) {
  const root = path.resolve(outDir);
  await rm(path.join(root, "sw.js"), { force: true });
  await rm(path.join(root, "manifest.webmanifest"), { force: true });
}
