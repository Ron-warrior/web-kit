import test from "node:test";
import assert from "node:assert/strict";
import {
  getStorage,
  readRaw,
  writeRaw,
  removeRaw,
  readJson,
  writeJson,
  writeJsonIfNotEmpty,
  storageKeys,
  namespaced,
  readSettings,
  writeSettings,
  debounce,
  exportSnapshot,
  parseSnapshot,
  restoreSnapshot,
} from "../lib/storage.js";
import { FakeStorage } from "./helpers.mjs";

test("getStorage reads a working storage and ignores blocked globals", () => {
  const storage = new FakeStorage();
  assert.equal(getStorage("localStorage", { localStorage: storage }), storage);
  assert.equal(getStorage("localStorage", {}), null);
  const blocked = {
    get localStorage() {
      throw new Error("blocked");
    },
  };
  assert.equal(getStorage("localStorage", blocked), null);
});

test("raw helpers return fallbacks and survive storage that throws", () => {
  const storage = new FakeStorage({ a: "1" });
  assert.equal(readRaw(storage, "a"), "1");
  assert.equal(readRaw(storage, "missing"), null);
  assert.equal(readRaw(storage, "missing", "fallback"), "fallback");
  assert.equal(readRaw(null, "a", "fallback"), "fallback");
  assert.equal(writeRaw(storage, "b", "2"), true);
  assert.equal(readRaw(storage, "b"), "2");
  assert.equal(removeRaw(storage, "b"), true);
  assert.equal(readRaw(storage, "b"), null);
  assert.equal(removeRaw(null, "b"), false);

  storage.throwGet = true;
  assert.equal(readRaw(storage, "a", "fallback"), "fallback");
  storage.throwGet = false;
  storage.throwSet = true;
  assert.equal(writeRaw(storage, "c", "3"), false);
  storage.throwSet = false;
  storage.throwRemove = true;
  assert.equal(removeRaw(storage, "a"), false);
});

test("JSON helpers handle bad JSON, validators and save failures", () => {
  const storage = new FakeStorage();
  assert.deepEqual(readJson(storage, "missing", { ok: true }), { ok: true });
  storage.setItem("bad", "{nope");
  assert.equal(readJson(storage, "bad", "fallback"), "fallback");
  storage.setItem("array", "[1,2]");
  assert.deepEqual(
    readJson(storage, "array", [], { validate: (v) => Array.isArray(v) }),
    [1, 2],
  );
  assert.equal(
    readJson(storage, "array", null, { validate: (v) => v && !Array.isArray(v) }),
    null,
  );
  assert.equal(writeJson(storage, "obj", { a: 1 }), true);
  assert.deepEqual(readJson(storage, "obj", null), { a: 1 });
  storage.throwSet = true;
  assert.equal(writeJson(storage, "obj", { a: 2 }), false);
  // A value JSON cannot serialise (BigInt) returns false instead of throwing.
  storage.throwSet = false;
  assert.equal(writeJson(storage, "big", 1n), false);
});

test("writeJsonIfNotEmpty writes values and removes empty ones", () => {
  const storage = new FakeStorage({ notes: "{}" });
  assert.equal(writeJsonIfNotEmpty(storage, "notes", { a: "x" }), true);
  assert.equal(readRaw(storage, "notes"), '{"a":"x"}');
  assert.equal(writeJsonIfNotEmpty(storage, "notes", {}), true);
  assert.equal(readRaw(storage, "notes"), null);

  storage.setItem("list", "[]");
  writeJsonIfNotEmpty(storage, "list", []);
  assert.equal(readRaw(storage, "list"), null);
  storage.setItem("text", "x");
  writeJsonIfNotEmpty(storage, "text", "");
  assert.equal(readRaw(storage, "text"), null);

  // Falsy non-empty values are still saved.
  writeJsonIfNotEmpty(storage, "zero", 0);
  assert.equal(readRaw(storage, "zero"), "0");
  writeJsonIfNotEmpty(storage, "no", false);
  assert.equal(readRaw(storage, "no"), "false");
});

test("storageKeys lists matching keys in sorted order", () => {
  const storage = new FakeStorage({ "gk2-b": "2", "gk2-a": "1", other: "x" });
  assert.deepEqual(storageKeys(storage, "gk2-"), ["gk2-a", "gk2-b"]);
  assert.deepEqual(storageKeys(storage), ["gk2-a", "gk2-b", "other"]);
  assert.deepEqual(storageKeys(null, "gk2-"), []);
});

test("namespaced joins parts with dashes", () => {
  assert.equal(namespaced("gk2-bank-notes", "cs"), "gk2-bank-notes-cs");
  assert.equal(namespaced("gk2", "plan", 0), "gk2-plan-0");
  assert.equal(namespaced("gk2", "", null, "x"), "gk2-x");
});

test("settings helpers merge over defaults and ignore bad saved values", () => {
  const storage = new FakeStorage();
  const defaults = { engine: "browser", rate: "0.75", volume: "1" };
  assert.deepEqual(readSettings(storage, "settings", defaults), defaults);
  assert.notEqual(readSettings(storage, "settings", defaults), defaults);

  storage.setItem("settings", "{bad");
  assert.deepEqual(readSettings(storage, "settings", defaults), defaults);
  storage.setItem("settings", "[1,2]");
  assert.deepEqual(readSettings(storage, "settings", defaults), defaults);
  storage.setItem("settings", JSON.stringify({ rate: "1.2", extra: true }));
  assert.deepEqual(readSettings(storage, "settings", defaults), {
    engine: "browser",
    rate: "1.2",
    volume: "1",
    extra: true,
  });

  assert.equal(writeSettings(storage, "settings", { engine: "ai" }), true);
  assert.deepEqual(readJson(storage, "settings", null), { engine: "ai" });
});

test("debounce waits, cancels and flushes", async () => {
  const calls = [];
  const save = debounce((value) => calls.push(value), 15);
  save("a");
  save("b");
  await new Promise((resolve) => setTimeout(resolve, 40));
  assert.deepEqual(calls, ["b"]);

  save("c");
  save.cancel();
  await new Promise((resolve) => setTimeout(resolve, 40));
  assert.deepEqual(calls, ["b"]);

  save("d");
  save.flush("e");
  assert.deepEqual(calls, ["b", "e"]);
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.deepEqual(calls, ["b", "e"]);
});

test("export/parse/restore progress snapshot round trip", () => {
  const storage = new FakeStorage({
    "gk2-bank-cs": '{"version":1}',
    "gk2-activity-cs": '["2027-01-01"]',
    "other-key": "ignored",
  });
  const now = () => new Date("2027-01-01T00:00:00Z");
  const payload = exportSnapshot(storage, { now });
  assert.equal(payload.version, 1);
  assert.equal(payload.exportedAt, "2027-01-01T00:00:00.000Z");
  assert.deepEqual(Object.keys(payload.data), ["gk2-activity-cs", "gk2-bank-cs"]);

  const entries = parseSnapshot(JSON.stringify(payload));
  assert.equal(entries.length, 2);
  const target = new FakeStorage();
  assert.equal(restoreSnapshot(target, entries), 2);
  assert.equal(readRaw(target, "gk2-bank-cs"), '{"version":1}');
  assert.equal(readRaw(target, "other-key"), null);

  assert.equal(exportSnapshot(new FakeStorage({ other: "1" })), null);
  assert.equal(restoreSnapshot(null, entries), 0);
});

test("parseSnapshot rejects wrong versions, bad JSON and empty files", () => {
  assert.throws(() => parseSnapshot("{bad"), /This is not a version 1 progress file\./);
  assert.throws(() => parseSnapshot({ version: 2, data: { "gk2-a": "1" } }), /version 1/);
  assert.throws(() => parseSnapshot({ version: 1, data: [] }), /version 1/);
  assert.throws(
    () => parseSnapshot({ version: 1, data: { other: "1" } }),
    /The file has no usable saved items\./,
  );
  assert.throws(
    () => parseSnapshot({ version: 1, data: { "gk2-a": 5 } }),
    /The file has no usable saved items\./,
  );
  assert.deepEqual(parseSnapshot({ version: 1, data: { "gk2-a": "ok", x: "no" } }), [
    ["gk2-a", "ok"],
  ]);
});
