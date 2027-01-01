#!/usr/bin/env node
// Generate (or check) manifest.webmanifest and sw.js for a built static site.
//
//   node offline-assets.mjs --dir dist --config offline.config.json
//   node offline-assets.mjs --dir dist --config offline.config.json --check
//   node offline-assets.mjs --dir dist --name "My Study App" --base /
//
// Config JSON may contain: base, manifest, sw, precache, version.
// Exit code 1 when --check finds stale generated files or arguments are bad.

import { readFile } from "node:fs/promises";
import path from "node:path";
import { generateOfflineAssets, checkOfflineAssets } from "../lib/offline-build.js";

function parseArgs(argv) {
  const args = { dir: "dist", config: null, base: null, check: false, manifest: {}, sw: {}, precache: {} };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = () => {
      i += 1;
      if (i >= argv.length) throw new Error(`Missing value for ${arg}`);
      return argv[i];
    };
    if (arg === "--dir") args.dir = next();
    else if (arg === "--config") args.config = next();
    else if (arg === "--base") args.base = next();
    else if (arg === "--name") args.manifest.name = next();
    else if (arg === "--short-name") args.manifest.shortName = next();
    else if (arg === "--description") args.manifest.description = next();
    else if (arg === "--theme-color") args.manifest.themeColor = next();
    else if (arg === "--background-color") args.manifest.backgroundColor = next();
    else if (arg === "--lang") args.manifest.lang = next();
    else if (arg === "--icon") {
      const value = next();
      args.manifest.icons ??= [];
      args.manifest.icons.push(value);
    } else if (arg === "--cache-prefix") args.sw.cachePrefix = next();
    else if (arg === "--version") args.version = next();
    else if (arg === "--check") args.check = true;
    else if (arg === "--help" || arg === "-h") args.help = true;
    else throw new Error(`Unknown argument: ${arg}`);
  }
  return args;
}

export async function runCli(argv = process.argv.slice(2), io = { stdout: process.stdout, stderr: process.stderr }) {
  let args;
  try {
    args = parseArgs(argv);
  } catch (error) {
    io.stderr.write(`offline-assets: ${error.message}\n`);
    return 2;
  }
  if (args.help) {
    io.stdout.write(
      "Usage: offline-assets --dir DIR [--config FILE | --name NAME [--short-name NAME]] [--base PATH] [--check]\n",
    );
    return 0;
  }
  try {
    let config = {};
    if (args.config) {
      const file = path.resolve(args.config);
      config = JSON.parse(await readFile(file, "utf8"));
    }
    const options = {
      outDir: args.dir,
      base: args.base ?? config.base ?? "./",
      manifest: { ...(config.manifest ?? {}), ...args.manifest },
      sw: { ...(config.sw ?? {}), ...args.sw },
      precache: { ...(config.precache ?? {}), ...args.precache },
      version: args.version ?? config.version,
    };
    if (args.check) {
      const check = await checkOfflineAssets(options);
      if (!check.ok) {
        io.stderr.write(
          `offline-assets: out of date (manifest=${check.manifest ? "ok" : "stale"}, sw=${check.serviceWorker ? "ok" : "stale"})\n`,
        );
        return 1;
      }
      io.stdout.write(`offline assets ok: ${check.result.cacheName} (${check.result.precache.length} files)\n`);
      return 0;
    }
    const result = await generateOfflineAssets(options);
    io.stdout.write(`offline assets written: ${result.cacheName} (${result.precache.length} files)\n`);
    return 0;
  } catch (error) {
    io.stderr.write(`offline-assets: ${error.message}\n`);
    return 1;
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  process.exitCode = await runCli();
}
