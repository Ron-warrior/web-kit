import test from "node:test";
import assert from "node:assert/strict";
import {
  searchTerms,
  scoreDoc,
  snippet,
  matchesFilters,
  searchDocs,
  subjectOptions,
  moveActive,
  clampActive,
  paletteKeyAction,
  isEditableTarget,
  addRecent,
  readRecent,
  rememberRecent,
  loadSearchIndex,
} from "../lib/search.js";
import { FakeStorage } from "./helpers.mjs";

const docs = [
  {
    subject: "cs",
    subjectName: "Computer Science",
    kind: "Notes",
    title: "Binary Search",
    text: "binary search finds a value in sorted data",
    href: "/cs/notes/binary-search/",
  },
  {
    subject: "cs",
    subjectName: "Computer Science",
    kind: "Questions",
    title: "Sorting algorithms",
    text: "Compare bubble sort and merge sort",
    href: "/cs/questions/#q-1",
  },
  {
    subject: "spanish",
    subjectName: "Spanish",
    kind: "Notes",
    title: "La educación",
    text: "El sistema educativo y la educación pública",
    href: "/spanish/notes/educacion/",
  },
  {
    subject: "cs",
    subjectName: "Computer Science",
    kind: "Questions",
    title: "Alpha search",
    text: "term",
    href: "/cs/questions/#q-2",
  },
  {
    subject: "cs",
    subjectName: "Computer Science",
    kind: "Questions",
    title: "Beta search",
    text: "term",
    href: "/cs/questions/#q-3",
  },
];

test("searchTerms lowercases and splits on whitespace", () => {
  assert.deepEqual(searchTerms("  Binary   SEARCH "), ["binary", "search"]);
  assert.deepEqual(searchTerms(""), []);
  assert.deepEqual(searchTerms(null), []);
});

test("scoreDoc matches the study app scoring", () => {
  assert.equal(
    scoreDoc({ title: "Binary Search", text: "binary search is binary search" }, [
      "binary",
      "search",
    ]),
    28,
  );
  // Title hit worth 10, text repeat bonus caps at 4.
  assert.equal(
    scoreDoc({ title: "term", text: "term term term term term term" }, ["term"]),
    10 + 2 + 4,
  );
  assert.equal(scoreDoc({ title: "none", text: "none" }, ["term"]), 0);
});

test("snippet cuts around the earliest term and honours options", () => {
  const doc = { text: "alpha beta gamma delta epsilon" };
  assert.equal(snippet(doc, [], { length: 10 }), "alpha beta");
  assert.equal(snippet(doc, ["missing"], { length: 12 }), "alpha beta g");

  const cut = snippet(doc, ["gamma"], { before: 6, after: 5 });
  assert.ok(cut.startsWith("… "));
  assert.ok(cut.includes("gamma"));
  assert.ok(cut.endsWith(" …"));
  assert.equal(cut, "…  beta gamma …");

  // At the start there is no leading ellipsis; at the end no trailing one.
  assert.equal(snippet({ text: "gamma delta" }, ["gamma"], { before: 5, after: 5 }), "gamma …");
  const start = snippet({ text: "abcdefghij gamma" }, ["gamma"], { before: 2, after: 5 });
  assert.ok(start.startsWith("… "));
  assert.ok(start.endsWith("gamma"));
});

test("matchesFilters applies kind and subject filters", () => {
  assert.equal(matchesFilters(docs[0]), true);
  assert.equal(matchesFilters(docs[0], { kind: "Notes" }), true);
  assert.equal(matchesFilters(docs[0], { kind: "Questions" }), false);
  assert.equal(matchesFilters(docs[0], { subject: "spanish" }), false);
  assert.equal(matchesFilters(docs[2], { subject: "spanish", kind: "Notes" }), true);
});

test("searchDocs filters, requires every term, sorts and limits", () => {
  const results = searchDocs(docs, "binary search", { limit: 8 });
  assert.equal(results.length, 1);
  assert.equal(results[0].href, "/cs/notes/binary-search/");
  assert.equal(results[0].score, 26);
  assert.notEqual(results[0], docs[0]);

  const all = searchDocs(docs, "search");
  // Title hits (10) come before text hits; ties sort by title.
  assert.deepEqual(
    all.map((doc) => doc.title),
    ["Binary Search", "Alpha search", "Beta search"],
  );

  assert.deepEqual(searchDocs(docs, "search", { subject: "spanish" }), []);
  assert.deepEqual(
    searchDocs(docs, "educación", { subject: "spanish" }).map((d) => d.title),
    ["La educación"],
  );
  assert.equal(searchDocs(docs, "search", { kind: "Questions", limit: 1 }).length, 1);
  assert.deepEqual(searchDocs(docs, ""), []);
  assert.deepEqual(searchDocs(docs, "   "), []);
  assert.deepEqual(searchDocs(docs, "binary missing"), []);
});

test("subjectOptions keeps unique subjects in first-seen order", () => {
  assert.deepEqual(subjectOptions(docs), [
    ["cs", "Computer Science"],
    ["spanish", "Spanish"],
  ]);
  assert.deepEqual(subjectOptions([]), []);
});

test("moveActive wraps in both directions and clampActive keeps bounds", () => {
  assert.equal(moveActive(0, 3, 1), 1);
  assert.equal(moveActive(2, 3, 1), 0);
  assert.equal(moveActive(0, 3, -1), 2);
  assert.equal(moveActive(0, 0, 1), 0);
  assert.equal(clampActive(5, 3), 2);
  assert.equal(clampActive(-1, 3), 0);
  assert.equal(clampActive(1, 0), 0);
});

test("paletteKeyAction describes keyboard navigation", () => {
  assert.deepEqual(paletteKeyAction("Escape", { length: 3, index: 1 }), { action: "close" });
  assert.deepEqual(paletteKeyAction("ArrowDown", { length: 3, index: 2 }), {
    action: "move",
    index: 0,
  });
  assert.deepEqual(paletteKeyAction("ArrowUp", { length: 3, index: 0 }), {
    action: "move",
    index: 2,
  });
  assert.deepEqual(paletteKeyAction("Enter", { length: 3, index: 1 }), {
    action: "choose",
    index: 1,
  });
  assert.deepEqual(paletteKeyAction("Tab", { length: 3, index: 1 }), { action: "none" });
  assert.deepEqual(paletteKeyAction("ArrowDown", { length: 0, index: 0 }), {
    action: "move",
    index: 0,
  });
});

test("isEditableTarget spots form fields and contenteditable", () => {
  assert.equal(isEditableTarget(null), false);
  assert.equal(isEditableTarget({ tagName: "DIV" }), false);
  assert.equal(isEditableTarget({ tagName: "INPUT" }), true);
  assert.equal(isEditableTarget({ tagName: "TEXTAREA" }), true);
  assert.equal(isEditableTarget({ tagName: "SELECT" }), true);
  assert.equal(isEditableTarget({ tagName: "DIV", isContentEditable: true }), true);
});

test("recent searches handle min length, duplicates, case and malformed storage", () => {
  assert.deepEqual(addRecent(["one"], "two"), ["two", "one"]);
  assert.deepEqual(addRecent(["one", "two"], "one"), ["one", "two"]);
  assert.deepEqual(addRecent(["React"], "react", { caseInsensitive: true }), ["react"]);
  assert.deepEqual(addRecent(["one"], "x", { minLength: 2 }), ["one"]);
  assert.deepEqual(addRecent(["one"], "  x  ", { minLength: 2 }), ["one"]);
  assert.deepEqual(addRecent(["1", "2", "3"], "4", { max: 3 }), ["4", "1", "2"]);

  const storage = new FakeStorage();
  assert.deepEqual(readRecent(storage, "recent"), []);
  storage.setItem("recent", "{bad");
  assert.deepEqual(readRecent(storage, "recent"), []);
  storage.setItem("recent", JSON.stringify({ not: "array" }));
  assert.deepEqual(readRecent(storage, "recent"), []);
  storage.setItem("recent", JSON.stringify(["ok", 5, null, "  ", "also"]));
  assert.deepEqual(readRecent(storage, "recent"), ["ok", "also"]);
  assert.deepEqual(readRecent(storage, "recent", { max: 1 }), ["ok"]);

  const remembered = rememberRecent(storage, "recent", "new search", { max: 3 });
  assert.deepEqual(remembered, ["new search", "ok", "also"]);
  assert.deepEqual(readRecent(storage, "recent"), ["new search", "ok", "also"]);
  // Storage that throws still returns the in-memory list.
  storage.throwGet = true;
  assert.deepEqual(rememberRecent(storage, "recent", "offline"), ["offline"]);
});

test("loadSearchIndex returns JSON and reports HTTP errors", async () => {
  const fetchOk = async () => ({ ok: true, status: 200, json: async () => docs });
  assert.equal(await loadSearchIndex("/search-index.json", fetchOk), docs);
  const fetchBad = async () => ({ ok: false, status: 404, json: async () => [] });
  await assert.rejects(
    () => loadSearchIndex("/search-index.json", fetchBad),
    /Search index returned 404\./,
  );
});
