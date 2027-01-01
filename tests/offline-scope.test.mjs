import test from "node:test";
import assert from "node:assert/strict";
import { createServiceWorkerSource, resolveCachePrefix } from "../lib/offline.js";

test("cache prefixes default per base path and can be set explicitly", () => {
  assert.equal(resolveCachePrefix({ base: "/" }), "web-kit-root-");
  assert.equal(resolveCachePrefix({ base: "/leaving-cert-study/" }), "web-kit-leaving-cert-study-");
  assert.equal(resolveCachePrefix({ base: "./" }), "web-kit-relative-");
  assert.equal(resolveCachePrefix({ cachePrefix: "lc-core-" }), "lc-core-");
  assert.notEqual(resolveCachePrefix({ base: "/site-a/" }), resolveCachePrefix({ base: "/site-b/" }));
  assert.throws(() => resolveCachePrefix({ cachePrefix: "bad prefix" }), /Invalid cachePrefix/);
});

test("activating one worker leaves another site's caches intact", async () => {
  const source = createServiceWorkerSource({
    version: "v2",
    precache: ["index.html"],
    cachePrefix: "site-a-",
  });
  const store = new Map([
    ["site-a-old", { old: true }],
    ["site-a-v2", { current: true }],
    ["site-b-v1", { other: true }],
    ["english-read-v1", { other: true }],
  ]);
  const listeners = {};
  const fakeSelf = {
    location: { href: "https://example.test/site-a/sw.js", origin: "https://example.test" },
    addEventListener(type, fn) {
      listeners[type] = fn;
    },
    clients: { claim: async () => {} },
    skipWaiting: () => {},
  };
  const fakeCaches = {
    async keys() {
      return [...store.keys()];
    },
    async delete(key) {
      return store.delete(key);
    },
    async open() {
      return {
        async addAll() {},
        async match() {
          return null;
        },
      };
    },
  };
  new Function("self", "caches", "fetch", "URL", source)(
    fakeSelf,
    fakeCaches,
    async () => new Response("ok"),
    URL,
  );
  let wait = null;
  listeners.activate({
    waitUntil(promise) {
      wait = promise;
    },
  });
  await wait;
  assert.equal(store.has("site-a-old"), false);
  assert.equal(store.has("site-a-v2"), true);
  assert.equal(store.has("site-b-v1"), true);
  assert.equal(store.has("english-read-v1"), true);
});

test("navigation uses a saved page only after a network failure or bad response", async () => {
  const source = createServiceWorkerSource({
    version: "v1",
    precache: ["index.html"],
    cachePrefix: "site-a-",
  });
  const store = new Map([["site-a-v1", { cached: true }]]);
  const listeners = {};
  const fakeSelf = {
    location: { href: "https://example.test/site-a/sw.js", origin: "https://example.test" },
    addEventListener(type, fn) {
      listeners[type] = fn;
    },
    clients: { claim: async () => {} },
    skipWaiting: () => {},
  };
  const fakeCaches = {
    async keys() {
      return [...store.keys()];
    },
    async open() {
      return {
        async match() {
          return store.has("site-a-v1") ? new Response("saved page", { status: 200 }) : null;
        },
      };
    },
  };
  let networkResponse = null;
  const fakeFetch = async () => {
    if (networkResponse instanceof Error) throw networkResponse;
    return networkResponse;
  };
  new Function("self", "caches", "fetch", "URL", source)(
    fakeSelf,
    fakeCaches,
    fakeFetch,
    URL,
  );

  async function navigate(url, response) {
    networkResponse = response;
    let result = null;
    listeners.fetch({
      request: { method: "GET", mode: "navigate", url, headers: new Headers() },
      respondWith(promise) {
        result = promise;
      },
    });
    return await result;
  }

  const fresh = new Response("fresh deploy", { status: 200 });
  const online = await navigate("https://example.test/site-a/", fresh);
  assert.equal(await online.text(), "fresh deploy");

  const offline = await navigate("https://example.test/site-a/", new Error("offline"));
  assert.equal(await offline.text(), "saved page");

  const serverError = new Response("bad gateway", { status: 502 });
  const fallback = await navigate("https://example.test/site-a/", serverError);
  assert.equal(await fallback.text(), "saved page");

  // Without a cache entry the real server response passes through.
  store.delete("site-a-v1");
  const passthrough = await navigate("https://example.test/site-a/missing", serverError);
  assert.equal(passthrough.status, 502);
});
