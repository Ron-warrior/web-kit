import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  createWebManifest,
  createServiceWorkerSource,
  initOffline,
  initOfflineUI,
  normalizeBasePath,
  resolveCachePrefix,
} from "../lib/offline.js";
import { generateOfflineAssets, checkOfflineAssets } from "../lib/offline-build.js";
import { runCli } from "../bin/offline-assets.mjs";

const flush = () => new Promise((resolve) => setTimeout(resolve, 5));

class FakeTarget {
  constructor() {
    this.listeners = new Map();
  }
  addEventListener(type, fn) {
    if (!this.listeners.has(type)) this.listeners.set(type, []);
    this.listeners.get(type).push(fn);
  }
  dispatch(type, event = {}) {
    for (const fn of this.listeners.get(type) ?? []) fn({ type, ...event });
  }
}

class FakeWorker extends FakeTarget {
  constructor() {
    super();
    this.state = "installing";
    this.messages = [];
  }
  postMessage(message) {
    this.messages.push(message);
  }
}

class FakeRegistration extends FakeTarget {
  constructor() {
    super();
    this.waiting = null;
    this.installing = null;
    this.active = null;
    this.updateCalls = 0;
  }
  async update() {
    this.updateCalls += 1;
  }
}

class FakeContainer extends FakeTarget {
  constructor() {
    super();
    this.controller = null;
    this.ready = Promise.resolve();
    this.calls = [];
  }
  async register(url, options) {
    this.calls.push({ url, options });
    return this.registration;
  }
}

class FakeNode {
  constructor() {
    this.hidden = true;
    this.textContent = "";
    this.attrs = {};
    this.children = {};
    this.listeners = {};
  }
  setAttribute(name, value) {
    this.attrs[name] = String(value);
  }
  getAttribute(name) {
    return Object.prototype.hasOwnProperty.call(this.attrs, name) ? this.attrs[name] : null;
  }
  querySelector(selector) {
    return this.children[selector] ?? null;
  }
  addEventListener(type, fn) {
    (this.listeners[type] ??= []).push(fn);
  }
  click() {
    for (const fn of this.listeners.click ?? []) fn({ type: "click" });
  }
}

function fakeBrowser({ online = true, controller = null, waiting = null } = {}) {
  const win = new FakeTarget();
  const container = new FakeContainer();
  const registration = new FakeRegistration();
  container.registration = registration;
  container.controller = controller;
  registration.waiting = waiting;
  win.navigator = { onLine: online, serviceWorker: container };
  win.location = {
    href: "https://study.test/study/index.html",
    reloadCalls: 0,
    reload() {
      this.reloadCalls += 1;
    },
  };
  const session = new Map();
  win.sessionStorage = {
    getItem: (key) => (session.has(key) ? session.get(key) : null),
    setItem: (key, value) => session.set(key, String(value)),
  };
  const doc = new FakeTarget();
  doc.visibilityState = "visible";
  const status = new FakeNode();
  status.hidden = true;
  const update = new FakeNode();
  const updateText = new FakeNode();
  updateText.textContent = "A new version is ready.";
  const refresh = new FakeNode();
  refresh.textContent = "Refresh";
  update.children["[data-pwa-update-text]"] = updateText;
  update.children["[data-pwa-update-refresh]"] = refresh;
  const elements = new Map([
    ["[data-offline-status]", status],
    ["[data-pwa-update]", update],
    ["[data-pwa-update-refresh]", refresh],
  ]);
  doc.querySelector = (selector) => elements.get(selector) ?? null;
  win.document = doc;
  return { win, doc, container, registration, status, update, updateText, refresh, session };
}

test("normalizeBasePath and createWebManifest handle base paths and relative mounts", () => {
  assert.equal(normalizeBasePath("/"), "/");
  assert.equal(normalizeBasePath("/study"), "/study/");
  assert.equal(normalizeBasePath("study"), "/study/");
  assert.equal(normalizeBasePath("./"), "./");

  const relative = createWebManifest({
    name: "Study App",
    description: "Notes and practice",
    base: "./",
    themeColor: "#112233",
  });
  assert.equal(relative.name, "Study App");
  assert.equal(relative.short_name, "Study App");
  assert.equal(relative.start_url, "./");
  assert.equal(relative.scope, "./");
  assert.equal(relative.id, "./");
  assert.equal(relative.theme_color, "#112233");
  assert.equal(relative.icons[0].src, "icons/icon-192.png");

  const prefixed = createWebManifest({
    name: "Study App",
    shortName: "Study",
    base: "/leaving-cert-study",
    icons: [{ src: "icons/icon-192.png", sizes: "192x192", type: "image/png" }],
    categories: ["education", "study"],
  });
  assert.equal(prefixed.short_name, "Study");
  assert.equal(prefixed.start_url, "/leaving-cert-study/");
  assert.equal(prefixed.scope, "/leaving-cert-study/");
  assert.equal(prefixed.id, "/leaving-cert-study/");
  assert.equal(prefixed.icons[0].src, "/leaving-cert-study/icons/icon-192.png");
  assert.deepEqual(prefixed.categories, ["education", "study"]);

  assert.throws(() => createWebManifest({}), /needs a name/);
  assert.throws(() => createWebManifest({ name: "X", icons: [] }), /at least one icon/);
});

test("createServiceWorkerSource builds a safe versioned worker", () => {
  const source = createServiceWorkerSource({
    version: "abc123",
    precache: ["b/index.html", "a.js", "a.js", "/index.html"],
  });
  assert.equal(typeof source, "string");
  assert.doesNotThrow(() => new Function(source));
  assert.match(source, /const VERSION = "abc123"/);
  assert.match(source, /cache\.addAll/);
  assert.match(source, /caches\.delete/);
  assert.match(source, /self\.clients\.claim\(\)/);
  assert.match(source, /request\.mode === "navigate"/);
  assert.match(source, /ignoreSearch: true/);
  assert.match(source, /SKIP_WAITING/);
  assert.match(source, /fresh\.ok/);
  assert.equal((source.match(/self\.skipWaiting\(\)/g) ?? []).length, 1);
  assert.match(source, /const PRECACHE = \[\n  "a\.js",\n  "b\/index\.html",\n  "index\.html"\n\]/);
  assert.doesNotMatch(source, /self\.skipWaiting\(\);\s*self\.clients\.claim/);

  assert.throws(() => createServiceWorkerSource({ version: "bad version!" }), /simple version/);
  assert.throws(() => createServiceWorkerSource({ version: "ok", cachePrefix: "bad prefix" }), /cachePrefix/);
});

test("generateOfflineAssets scans built files, excludes media/404, and hashes content", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "web-kit-offline-"));
  try {
    await mkdir(path.join(dir, "search"), { recursive: true });
    await mkdir(path.join(dir, "_astro"), { recursive: true });
    await mkdir(path.join(dir, "icons"), { recursive: true });
    await mkdir(path.join(dir, "audio"), { recursive: true });
    await writeFile(path.join(dir, "index.html"), "<!doctype html><h1>Home</h1>");
    await writeFile(path.join(dir, "search", "index.html"), "<!doctype html><h1>Search</h1>");
    await writeFile(path.join(dir, "_astro", "app-abc.js"), "console.log('app');");
    await writeFile(path.join(dir, "icons", "icon-192.png"), "png");
    await writeFile(path.join(dir, "icons", "icon-512.png"), "png");
    await writeFile(path.join(dir, "search-index.json"), "[]");
    await writeFile(path.join(dir, "404.html"), "<!doctype html><h1>404</h1>");
    await writeFile(path.join(dir, "audio", "2024.mp3"), "mp3");
    await writeFile(path.join(dir, "slow-reader.mp3"), "mp3");
    await writeFile(path.join(dir, "_headers"), "/*\n  X-Test: 1\n");
    await writeFile(path.join(dir, "sw.js"), "/* stale */");
    await writeFile(path.join(dir, "manifest.webmanifest"), "{}");

    const options = {
      outDir: dir,
      base: "/study/",
      manifest: {
        name: "Study Offline",
        description: "Works offline",
        themeColor: "#123456",
      },
      precache: {
        exclude: ["404.html", "audio/**", "**/*.mp3"],
      },
    };
    const first = await generateOfflineAssets(options);
    assert.match(first.version, /^[0-9a-f]{16}$/);
    assert.equal(first.manifest.start_url, "/study/");
    assert.equal(first.manifest.scope, "/study/");
    assert.deepEqual(first.precache, [
      "_astro/app-abc.js",
      "icons/icon-192.png",
      "icons/icon-512.png",
      "index.html",
      "manifest.webmanifest",
      "search-index.json",
      "search/index.html",
    ]);
    const manifestText = await readFile(path.join(dir, "manifest.webmanifest"), "utf8");
    assert.deepEqual(JSON.parse(manifestText), first.manifest);
    const swText = await readFile(path.join(dir, "sw.js"), "utf8");
    assert.match(swText, new RegExp(first.version));
    assert.match(swText, /manifest\.webmanifest/);
    assert.match(swText, /index\.html/);

    const second = await generateOfflineAssets(options);
    assert.equal(second.version, first.version);
    await writeFile(path.join(dir, "index.html"), "<!doctype html><h1>Home v2</h1>");
    const third = await generateOfflineAssets(options);
    assert.notEqual(third.version, first.version);
    assert.notEqual(third.serviceWorkerContent, first.serviceWorkerContent);

    const checkOk = await checkOfflineAssets(options);
    assert.equal(checkOk.ok, true);
    await writeFile(path.join(dir, "sw.js"), "/* tampered */");
    const checkBad = await checkOfflineAssets(options);
    assert.equal(checkBad.ok, false);
    assert.equal(checkBad.serviceWorker, false);

    await generateOfflineAssets(options);
    // Keep the config outside the output folder so it is not scanned as a site file.
    const cliConfig = `${dir}-offline.config.json`;
    await writeFile(
      cliConfig,
      JSON.stringify({
        base: "/study/",
        manifest: { name: "Study Offline", description: "Works offline", themeColor: "#123456" },
        precache: { exclude: ["404.html", "audio/**", "**/*.mp3"] },
      }),
    );
    let out = "";
    let err = "";
    const io = { stdout: { write: (s) => (out += s) }, stderr: { write: (s) => (err += s) } };
    assert.equal(await runCli(["--dir", dir, "--config", cliConfig, "--check"], io), 0);
    assert.match(out, /offline assets ok/);
    await rm(path.join(dir, "sw.js"));
    err = "";
    assert.equal(await runCli(["--dir", dir, "--config", cliConfig, "--check"], io), 1);
    assert.match(err, /out of date/);
    assert.equal(await runCli(["--dir", dir, "--config", cliConfig], io), 0);
    await rm(cliConfig, { force: true });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("generateOfflineAssets supports relative mounts and rejects missing folders", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "web-kit-offline-rel-"));
  try {
    await writeFile(path.join(dir, "index.html"), "<!doctype html><h1>Relative</h1>");
    const result = await generateOfflineAssets({
      outDir: dir,
      base: "./",
      manifest: {
        name: "Relative App",
        icons: ["icons/icon-192.png"],
      },
      precache: { include: ["**/*.html"] },
    });
    assert.equal(result.manifest.start_url, "./");
    assert.equal(result.manifest.scope, "./");
    assert.equal(result.manifest.icons[0].src, "icons/icon-192.png");
    const manifest = JSON.parse(await readFile(path.join(dir, "manifest.webmanifest"), "utf8"));
    assert.equal(manifest.start_url, "./");
    assert.deepEqual(result.precache, ["index.html", "manifest.webmanifest"]);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
  await assert.rejects(() => generateOfflineAssets({ outDir: path.join(dir, "missing"), manifest: { name: "X" } }), /not found/);
});

test("initOfflineUI registers, shows offline-ready and offline banners, and handles updates", async () => {
  const browser = fakeBrowser();
  const controller = initOfflineUI({
    window: browser.win,
    document: browser.doc,
    navigator: browser.win.navigator,
    base: "/study/",
    readyDisplayMs: -1,
    reloadDelayMs: -1,
    checkOnVisible: false,
  });
  assert.equal(browser.container.calls.length, 1);
  assert.equal(browser.container.calls[0].url, "https://study.test/study/sw.js");
  assert.deepEqual(browser.container.calls[0].options, { scope: "https://study.test/study/" });
  await flush();
  assert.equal(controller.getState().offlineReady, true);
  assert.equal(browser.status.hidden, false);
  assert.match(browser.status.textContent, /Offline ready/);
  assert.equal(browser.status.getAttribute("data-state"), "offline-ready");
  assert.equal(browser.update.hidden, true);
  assert.equal(browser.session.get("web-kit-offline-ready-v1"), "1");

  browser.win.navigator.onLine = false;
  browser.win.dispatch("offline");
  assert.equal(browser.status.hidden, false);
  assert.match(browser.status.textContent, /Offline/);
  assert.equal(browser.status.getAttribute("data-state"), "offline");
  assert.equal(controller.getState().online, false);

  browser.win.navigator.onLine = true;
  browser.win.dispatch("online");
  assert.equal(browser.status.hidden, true);
  assert.equal(browser.status.getAttribute("data-state"), "online");
  assert.equal(controller.getState().online, true);

  // A second page load in the same session still tracks offline-ready state
  // but does not repeat the ready toast.
  const second = fakeBrowser();
  second.session.set("web-kit-offline-ready-v1", "1");
  initOfflineUI({
    window: second.win,
    document: second.doc,
    navigator: second.win.navigator,
    base: "/study/",
    readyDisplayMs: -1,
    reloadDelayMs: -1,
    checkOnVisible: false,
  });
  await flush();
  assert.equal(second.status.getAttribute("data-offline-ready"), "true");
  assert.equal(second.status.hidden, true);
});

test("update prompt waits for the user, posts SKIP_WAITING and reloads", async () => {
  const worker = new FakeWorker();
  const browser = fakeBrowser({ controller: {}, waiting: worker });
  const controller = initOfflineUI({
    window: browser.win,
    document: browser.doc,
    navigator: browser.win.navigator,
    base: "/study/",
    readyDisplayMs: -1,
    reloadDelayMs: -1,
    checkOnVisible: false,
  });
  await flush();
  assert.equal(controller.getState().updateAvailable, true);
  assert.equal(browser.update.hidden, false);
  assert.equal(browser.update.getAttribute("data-state"), "update-available");
  assert.equal(browser.updateText.textContent, "A new version is ready.");
  assert.deepEqual(worker.messages, []);

  browser.refresh.click();
  assert.deepEqual(worker.messages, [{ type: "SKIP_WAITING" }]);
  assert.equal(browser.win.location.reloadCalls, 0);
  browser.container.dispatch("controllerchange");
  assert.equal(browser.win.location.reloadCalls, 1);

  // A worker that installs later triggers the same prompt through updatefound.
  const worker2 = new FakeWorker();
  const browser2 = fakeBrowser({ controller: {} });
  initOfflineUI({
    window: browser2.win,
    document: browser2.doc,
    navigator: browser2.win.navigator,
    base: "/study/",
    readyDisplayMs: -1,
    reloadDelayMs: -1,
    checkOnVisible: false,
  });
  await flush();
  assert.equal(browser2.update.hidden, true);
  browser2.registration.installing = worker2;
  browser2.registration.dispatch("updatefound");
  worker2.state = "installed";
  worker2.dispatch("statechange");
  assert.equal(browser2.update.hidden, false);
  assert.equal(browser2.update.getAttribute("data-state"), "update-available");
});

test("initOffline works without service workers and still reports online state", async () => {
  const win = new FakeTarget();
  win.navigator = { onLine: false };
  win.location = { href: "https://study.test/" };
  const doc = new FakeTarget();
  doc.querySelector = () => null;
  const controller = initOffline({
    window: win,
    navigator: win.navigator,
    base: "./",
    reloadDelayMs: -1,
  });
  await controller.registrationPromise;
  assert.equal(controller.getState().supported, false);
  assert.equal(controller.getState().online, false);
  win.navigator.onLine = true;
  win.dispatch("online");
  assert.equal(controller.getState().online, true);
  assert.equal(controller.applyUpdate(), false);
});
