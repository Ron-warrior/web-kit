// Shared search palette and full-search logic for the study apps. Extracted
// from CommandPalette.svelte and Search.svelte: scoring, snippets, filters,
// keyboard movement, recent searches and index loading. No framework code.

import { readJson, writeJson } from "./storage.js";

/**
 * Split a query into lowercase search terms.
 *
 * @param {string} query
 * @returns {string[]}
 */
export function searchTerms(query) {
  return String(query ?? "")
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
}

/**
 * Score one document for the given terms. A term in the title is worth 10;
 * a term in the text is worth 2 plus up to 4 for repeats. This is the exact
 * scoring used by both CommandPalette.svelte and Search.svelte.
 *
 * @param {{title: string, text: string}} doc
 * @param {string[]} terms
 * @returns {number}
 */
export function scoreDoc(doc, terms) {
  const title = String(doc.title ?? "").toLowerCase();
  const text = String(doc.text ?? "").toLowerCase();
  let score = 0;
  for (const term of terms) {
    if (title.includes(term)) score += 10;
    const first = text.indexOf(term);
    if (first >= 0) {
      score += 2;
      score += Math.min(4, text.split(term).length - 1);
    }
  }
  return score;
}

/**
 * Cut a short text around the first matching term.
 *
 * @param {{text: string}} doc
 * @param {string[]} terms
 * @param {{before?: number, after?: number, length?: number}} [options]
 * @returns {string}
 */
export function snippet(doc, terms, { before = 45, after = 120, length = 130 } = {}) {
  const text = String(doc.text ?? "");
  if (!terms || !terms.length) return text.slice(0, length);
  const lower = text.toLowerCase();
  let at = -1;
  for (const term of terms) {
    const found = lower.indexOf(term);
    if (found >= 0 && (at < 0 || found < at)) at = found;
  }
  if (at < 0) return text.slice(0, length);
  const start = Math.max(0, at - before);
  const end = Math.min(text.length, at + after);
  return `${start ? "… " : ""}${text.slice(start, end)}${end < text.length ? " …" : ""}`;
}

/**
 * True when a document passes the kind and subject filters.
 *
 * @param {{kind?: string, subject?: string}} doc
 * @param {{kind?: string, subject?: string}} [filters]
 * @returns {boolean}
 */
export function matchesFilters(doc, { kind = "all", subject = "all" } = {}) {
  return (
    (kind === "all" || doc.kind === kind) &&
    (subject === "all" || doc.subject === subject)
  );
}

/**
 * Filter, score, sort and limit search results. Every term must appear in the
 * document title or text. Returns empty for an empty query.
 *
 * @template {{title: string, text: string, kind?: string, subject?: string}} D
 * @param {D[]} docs
 * @param {string} query
 * @param {{limit?: number, kind?: string, subject?: string, terms?: string[]}} [options]
 * @returns {(D & {score: number})[]}
 */
export function searchDocs(
  docs,
  query,
  { limit = Infinity, kind = "all", subject = "all", terms = searchTerms(query) } = {},
) {
  if (!terms.length) return [];
  return docs
    .filter((doc) => matchesFilters(doc, { kind, subject }))
    .filter((doc) =>
      terms.every((term) => `${doc.title} ${doc.text}`.toLowerCase().includes(term)),
    )
    .map((doc) => ({ ...doc, score: scoreDoc(doc, terms) }))
    .filter((doc) => doc.score > 0)
    .sort((a, b) => b.score - a.score || a.title.localeCompare(b.title))
    .slice(0, limit);
}

/**
 * Unique `[slug, name]` subject pairs in document order.
 *
 * @param {{subject: string, subjectName: string}[]} docs
 * @returns {[string, string][]}
 */
export function subjectOptions(docs) {
  return [...new Map(docs.map((doc) => [doc.subject, doc.subjectName])).entries()];
}

/**
 * Move the active palette item by `delta`, wrapping at both ends.
 *
 * @param {number} index
 * @param {number} length
 * @param {number} delta
 * @returns {number}
 */
export function moveActive(index, length, delta) {
  if (!length) return 0;
  return (index + delta + length) % length;
}

/**
 * Keep the active index inside the current item list.
 *
 * @param {number} index
 * @param {number} length
 * @returns {number}
 */
export function clampActive(index, length) {
  return length ? Math.max(0, Math.min(index, length - 1)) : 0;
}

/**
 * What a key press should do in the palette. `ArrowDown`/`ArrowUp` return the
 * new wrapped index; `Enter` returns the active index to choose.
 *
 * @param {string} key
 * @param {{length: number, index: number}} state
 * @returns {{action: "close"|"move"|"choose"|"none", index?: number}}
 */
export function paletteKeyAction(key, { length = 0, index = 0 } = {}) {
  if (key === "Escape") return { action: "close" };
  if (key === "ArrowDown") return { action: "move", index: moveActive(index, length, 1) };
  if (key === "ArrowUp") return { action: "move", index: moveActive(index, length, -1) };
  if (key === "Enter") return { action: "choose", index: clampActive(index, length) };
  return { action: "none" };
}

/**
 * True when a keyboard target is a form field that should keep typing its own
 * keys (the "/" shortcut must not open the palette from inside one).
 *
 * @param {EventTarget|null|undefined} target
 * @returns {boolean}
 */
export function isEditableTarget(target) {
  if (!target) return false;
  const tag = target.tagName;
  return (
    tag === "INPUT" ||
    tag === "TEXTAREA" ||
    tag === "SELECT" ||
    target.isContentEditable === true
  );
}

/**
 * Add a trimmed search to the front of a recent list, removing duplicates and
 * capping the length. Values shorter than `minLength` are ignored.
 *
 * @param {string[]} recent
 * @param {string} value
 * @param {{max?: number, minLength?: number, caseInsensitive?: boolean}} [options]
 * @returns {string[]}
 */
export function addRecent(recent, value, { max = 5, minLength = 0, caseInsensitive = false } = {}) {
  const next = String(value ?? "").trim();
  if (!next || next.length < Math.max(1, minLength)) return [...recent];
  const same = (item) =>
    caseInsensitive ? item.toLowerCase() === next.toLowerCase() : item === next;
  return [next, ...recent.filter((item) => !same(item))].slice(0, max);
}

/**
 * Read recent searches from storage. Malformed JSON, non-arrays and non-string
 * entries are ignored.
 *
 * @param {Storage|null} storage
 * @param {string} key
 * @param {{max?: number, minLength?: number}} [options]
 * @returns {string[]}
 */
export function readRecent(storage, key, { max = 5, minLength = 0 } = {}) {
  const saved = readJson(storage, key, [], { validate: Array.isArray });
  return saved
    .filter(
      (item) =>
        typeof item === "string" &&
        item.trim() !== "" &&
        item.trim().length >= Math.max(1, minLength),
    )
    .slice(0, max);
}

/**
 * Add a search to the recent list in storage and return the new list.
 *
 * @param {Storage|null} storage
 * @param {string} key
 * @param {string} value
 * @param {{max?: number, minLength?: number, caseInsensitive?: boolean}} [options]
 * @returns {string[]}
 */
export function rememberRecent(storage, key, value, options = {}) {
  const recent = addRecent(readRecent(storage, key, options), value, options);
  writeJson(storage, key, recent);
  return recent;
}

/**
 * Fetch and parse `search-index.json`. Throws the same message the components
 * show in their error line.
 *
 * @param {string} url
 * @param {typeof fetch} [fetchImpl]
 * @returns {Promise<any[]>}
 */
export async function loadSearchIndex(url, fetchImpl = globalThis.fetch) {
  const response = await fetchImpl(url);
  if (!response.ok) throw new Error(`Search index returned ${response.status}.`);
  return await response.json();
}
