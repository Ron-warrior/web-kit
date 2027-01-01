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
import { runCli } from "../lib/link-checker.js";

process.exitCode = runCli(process.argv.slice(2));
