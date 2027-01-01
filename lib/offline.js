// Shared offline layer for static study sites.
//
// Browser runtime: initOffline() registers a versioned service worker and
// tracks offline-ready / update-available state. initOfflineUI() binds that
// state to the standard data attributes used by the sites.
//
// Pure builders: createWebManifest() and createServiceWorkerSource() are used
// by lib/offline-build.js (Node) and can also be called from tests or tools.
// This file has no Node imports so it can be bundled for the browser.

export const OFFLINE_MESSAGES = Object.freeze({
  offline: "Offline — saved pages and downloads still work.",
  ready: "Offline ready — saved pages work without a network.",
  update: "A new version is ready.",
  updateAction: "Refresh",
});

export const OFFLINE_SELECTORS = Object.freeze({
  status: "[data-offline-status]",
  update: "[data-pwa-update]",
  updateText: "[data-pwa-update-text]",
  refresh: "[data-pwa-update-refresh]",
});

export const DEFAULT_ICONS = Object.freeze([
  { src: "icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
  { src: "icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
  { src: "icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
]);

/** Return "/" or "/prefix/" for a path prefix. */
export function normalizeBasePath(base = "/") {
  if (base === "" || base === "." || base === "./") return "./";
  const text = String(base);
  if (!text.startsWith("/")) return `/${text.replace(/^\/+/, "")}`.replace(/\/?$/, "/");
  return text.endsWith("/") ? text : `${text}/`;
}

/**
 * Pick the Cache Storage prefix for a site.
 *
 * Cache Storage is shared by every path on one origin, so the default
 * includes a slug of the deployed base path. Sites on a shared origin should
 * also set an explicit `cachePrefix` in `offline.config.json`.
 */
export function resolveCachePrefix(options = {}) {
  if (options.cachePrefix !== undefined && options.cachePrefix !== null && options.cachePrefix !== "") {
    const prefix = String(options.cachePrefix);
    if (!/^[A-Za-z0-9._-]+$/.test(prefix)) throw new Error("Invalid cachePrefix");
    return prefix;
  }
  const base = normalizeBasePath(options.base ?? "/");
  const slug =
    base === "./"
      ? "relative"
      : base
          .replace(/^\/+|\/+$/g, "")
          .replace(/[^A-Za-z0-9._-]+/g, "-")
          .slice(0, 32) || "root";
  return `web-kit-${slug}-`;
}

function joinBasePath(base, path) {
  const value = String(path ?? "");
  if (/^[a-z][a-z0-9+.-]*:/i.test(value) || value.startsWith("//")) return value;
  const prefix = normalizeBasePath(base);
  const clean = value.replace(/^\.?\//, "").replace(/^\/+/, "");
  if (!clean) return prefix;
  if (prefix === "./") return clean;
  return `${prefix}${clean}`;
}

function normalizeIcon(icon, base) {
  if (typeof icon === "string") {
    return { src: joinBasePath(base, icon), sizes: "any", type: "image/png", purpose: "any" };
  }
  const src = icon?.src;
  if (!src) throw new Error("Manifest icon needs a src");
  return {
    src: joinBasePath(base, src),
    sizes: icon.sizes ?? "any",
    type: icon.type ?? "image/png",
    purpose: icon.purpose ?? "any",
  };
}

/**
 * Build a small web app manifest.
 *
 * The base is normally the site's deployed base (for example
 * "/leaving-cert-study/"); use "./" for a manifest with relative URLs that
 * works at any mount point.
 */
export function createWebManifest(options = {}) {
  const name = String(options.name ?? "").trim();
  if (!name) throw new Error("createWebManifest needs a name");
  const base = normalizeBasePath(options.base ?? "./");
  const shortName = String(options.shortName ?? options.short_name ?? name).trim() || name;
  const icons = (options.icons ?? DEFAULT_ICONS).map((icon) => normalizeIcon(icon, base));
  if (!icons.length) throw new Error("createWebManifest needs at least one icon");
  const startUrl = joinBasePath(base, options.startUrl ?? options.start_url ?? "");
  const scope = joinBasePath(base, options.scope ?? "");
  const id = options.id === undefined ? startUrl : joinBasePath(base, options.id);
  const categories = Array.isArray(options.categories) ? [...options.categories] : ["education"];
  return {
    id,
    name,
    short_name: shortName,
    description: String(options.description ?? ""),
    start_url: startUrl,
    scope,
    display: options.display ?? "standalone",
    background_color: options.backgroundColor ?? options.background_color ?? "#0b1220",
    theme_color: options.themeColor ?? options.theme_color ?? "#0b1220",
    lang: options.lang ?? "en",
    categories,
    icons,
  };
}

function normalizePrecachePath(path) {
  return String(path)
    .replace(/\\/g, "/")
    .replace(/^\.?\//, "")
    .replace(/^\/+/, "");
}

/**
 * Build the source for a small versioned service worker.
 *
 * Strategy:
 * - install precaches the built files into a cache named after the build hash;
 *   it does not call skipWaiting(), so a new deploy waits for the page prompt;
 * - activate deletes older caches with this site's own prefix and claims open
 *   pages (other sites on the same origin keep their caches);
 * - navigations are network-first, so a new deploy is served fresh online and
 *   saved pages are used only when the network fails;
 * - precached static assets are cache-first; unknown requests pass through;
 * - audio range requests and non-GET/remote requests are left to the network.
 */
export function createServiceWorkerSource(options = {}) {
  const version = String(options.version ?? "").trim();
  if (!version || !/^[A-Za-z0-9._-]+$/.test(version)) {
    throw new Error("createServiceWorkerSource needs a simple version string");
  }
  const cachePrefix = resolveCachePrefix({ cachePrefix: options.cachePrefix, base: options.base });
  const precache = [...new Set((options.precache ?? []).map(normalizePrecachePath).filter(Boolean))].sort();
  const skipWaitingType = String(options.skipWaitingType ?? "SKIP_WAITING");
  return `/* Generated by web-kit offline-assets. Do not edit by hand. */
const VERSION = ${JSON.stringify(version)};
const CACHE_PREFIX = ${JSON.stringify(cachePrefix)};
const CACHE_NAME = CACHE_PREFIX + VERSION;
const SKIP_WAITING = ${JSON.stringify(skipWaitingType)};
const PRECACHE = ${JSON.stringify(precache, null, 2)};
const PRECACHE_SET = new Set(PRECACHE);
const SCOPE = new URL("./", self.location.href).href;
const SCOPE_URL = new URL(SCOPE);

self.addEventListener("install", function (event) {
  event.waitUntil(
    caches.open(CACHE_NAME).then(function (cache) {
      return cache.addAll(
        PRECACHE.map(function (path) {
          return new URL(path, SCOPE).href;
        }),
      );
    }),
  );
});

self.addEventListener("activate", function (event) {
  event.waitUntil(
    (async function () {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter(function (key) {
            return key.indexOf(CACHE_PREFIX) === 0 && key !== CACHE_NAME;
          })
          .map(function (key) {
            return caches.delete(key);
          }),
      );
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("message", function (event) {
  if (event.data && event.data.type === SKIP_WAITING) self.skipWaiting();
});

function scopeRelative(pathname) {
  if (pathname.indexOf(SCOPE_URL.pathname) !== 0) return null;
  return pathname.slice(SCOPE_URL.pathname.length);
}

function navigationCandidates(pathname) {
  const rel = scopeRelative(pathname);
  if (rel === null) return [];
  if (rel === "" || rel.endsWith("/")) return [rel + "index.html"];
  return [rel, rel + "/index.html", rel + ".html"];
}

async function cachedNavigation(request) {
  const cache = await caches.open(CACHE_NAME);
  const url = new URL(request.url);
  const candidates = navigationCandidates(url.pathname);
  for (const candidate of candidates) {
    const hit = await cache.match(new URL(candidate, SCOPE).href, { ignoreSearch: true });
    if (hit) return hit;
  }
  return null;
}

self.addEventListener("fetch", function (event) {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  const rel = scopeRelative(url.pathname);
  if (rel === null) return;
  if (rel.indexOf("audio/") === 0) return;
  if (request.headers.has("range")) return;

  if (request.mode === "navigate") {
    event.respondWith(
      (async function () {
        let fresh = null;
        try {
          fresh = await fetch(request);
          if (fresh && fresh.ok) return fresh;
        } catch (error) {
          /* Offline: fall through to the saved page. */
        }
        const cached = await cachedNavigation(request);
        if (cached) return cached;
        if (fresh) return fresh;
        return new Response("Offline. This page is not saved yet.", {
          status: 503,
          headers: { "Content-Type": "text/plain; charset=utf-8" },
        });
      })(),
    );
    return;
  }

  let key = rel;
  if (key === "" || key.endsWith("/")) key += "index.html";
  if (!PRECACHE_SET.has(key)) return;
  event.respondWith(
    (async function () {
      const cache = await caches.open(CACHE_NAME);
      const cached = await cache.match(new URL(key, SCOPE).href, { ignoreSearch: true });
      if (cached) return cached;
      return fetch(request);
    })(),
  );
});
`;
}

function resolveUrl(value, base, locationHref) {
  const baseHref = new URL(base ?? "./", locationHref).href;
  return new URL(value, baseHref).href;
}

function defaultLocationHref(win) {
  const href = win?.location?.href;
  return href || "https://localhost/";
}

/**
 * Register the service worker and expose small state helpers.
 * The default arguments make this usable in tests without a real browser.
 */
export function initOffline(options = {}) {
  const win = options.window ?? (typeof window !== "undefined" ? window : globalThis);
  const nav = options.navigator ?? win?.navigator ?? {};
  const locationHref = defaultLocationHref(win);
  const base = options.base ?? "./";
  const swUrl = resolveUrl(options.serviceWorkerUrl ?? "sw.js", base, locationHref);
  const scopeUrl = resolveUrl(options.scope ?? base, base, locationHref);
  const reloadDelayMs = options.reloadDelayMs ?? 1500;
  const setTimer = options.setTimeout ?? win?.setTimeout ?? setTimeout;
  const clearTimer = options.clearTimeout ?? win?.clearTimeout ?? clearTimeout;

  const state = {
    supported: !!(nav && nav.serviceWorker && typeof nav.serviceWorker.register === "function"),
    online: nav?.onLine !== false,
    offlineReady: false,
    updateAvailable: false,
  };
  const listeners = new Set();
  let registration = null;
  let reloading = false;
  let reloaded = false;
  let reloadTimer = null;

  function snapshot() {
    return { ...state };
  }

  function notify() {
    const value = snapshot();
    for (const listener of [...listeners]) {
      try {
        listener(value);
      } catch {
        /* A UI listener must not stop registration. */
      }
    }
  }

  function markOfflineReady() {
    if (state.offlineReady) return;
    state.offlineReady = true;
    notify();
  }

  function markUpdate() {
    if (state.updateAvailable) return;
    state.updateAvailable = true;
    notify();
  }

  function reloadPage() {
    if (reloaded) return;
    reloaded = true;
    if (reloadTimer !== null) {
      clearTimer(reloadTimer);
      reloadTimer = null;
    }
    if (typeof options.reload === "function") {
      options.reload();
    } else if (win?.location && typeof win.location.reload === "function") {
      win.location.reload();
    }
  }

  function applyUpdate() {
    if (!state.updateAvailable) return false;
    const waiting = registration?.waiting ?? registration?.installing ?? null;
    if (!waiting) {
      reloadPage();
      return true;
    }
    reloading = true;
    waiting.postMessage({ type: "SKIP_WAITING" });
    if (reloadDelayMs >= 0) {
      reloadTimer = setTimer(() => {
        reloadTimer = null;
        reloadPage();
      }, reloadDelayMs);
    }
    return true;
  }

  async function checkForUpdate() {
    if (!registration || typeof registration.update !== "function") return;
    try {
      await registration.update();
      if (registration.waiting) markUpdate();
    } catch {
      /* Offline or blocked update check: keep using the saved version. */
    }
  }

  function handleOnline() {
    state.online = true;
    notify();
  }

  function handleOffline() {
    state.online = false;
    notify();
  }

  if (typeof win?.addEventListener === "function") {
    win.addEventListener("online", handleOnline);
    win.addEventListener("offline", handleOffline);
  }

  async function register() {
    if (!state.supported) return;
    let reg;
    try {
      reg = await nav.serviceWorker.register(swUrl, { scope: scopeUrl });
    } catch {
      return;
    }
    registration = reg;
    if (reg.waiting) markUpdate();
    if (typeof reg.addEventListener === "function") {
      reg.addEventListener("updatefound", () => {
        const worker = reg.installing;
        if (!worker || typeof worker.addEventListener !== "function") return;
        worker.addEventListener("statechange", () => {
          if (worker.state === "installed" && nav.serviceWorker.controller) {
            markUpdate();
          }
        });
      });
    }
    if (typeof nav.serviceWorker.addEventListener === "function") {
      nav.serviceWorker.addEventListener("controllerchange", () => {
        if (reloading) {
          reloadPage();
          return;
        }
        markOfflineReady();
      });
    }
    try {
      await nav.serviceWorker.ready;
    } catch {
      return;
    }
    // ready resolves only after an active worker has installed its cache.
    markOfflineReady();
  }

  const registrationPromise = register();

  const controller = {
    getState: snapshot,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    applyUpdate,
    checkForUpdate,
    registrationPromise,
    get registration() {
      return registration;
    },
    get serviceWorkerUrl() {
      return swUrl;
    },
    get scopeUrl() {
      return scopeUrl;
    },
  };
  return controller;
}

function defaultSessionStorage(win) {
  try {
    return win?.sessionStorage ?? null;
  } catch {
    return null;
  }
}

/**
 * Register the worker and bind offline-ready / update prompts to DOM nodes.
 * Standard selectors are listed in OFFLINE_SELECTORS.
 */
export function initOfflineUI(options = {}) {
  const win = options.window ?? (typeof window !== "undefined" ? window : globalThis);
  const doc = options.document ?? win?.document ?? null;
  const nav = options.navigator ?? win?.navigator ?? {};
  const setTimer = options.setTimeout ?? win?.setTimeout ?? setTimeout;
  const clearTimer = options.clearTimeout ?? win?.clearTimeout ?? clearTimeout;
  const messages = { ...OFFLINE_MESSAGES, ...(options.messages ?? {}) };
  const selectors = { ...OFFLINE_SELECTORS, ...(options.selectors ?? {}) };
  const readyDisplayMs = options.readyDisplayMs ?? 6000;
  const storageKey = options.announceStorageKey ?? "web-kit-offline-ready-v1";

  const status = doc?.querySelector?.(selectors.status) ?? null;
  const update = doc?.querySelector?.(selectors.update) ?? null;
  const updateText = update?.querySelector?.(selectors.updateText) ?? null;
  const refresh = doc?.querySelector?.(selectors.refresh) ?? null;

  const controller = initOffline({ ...options, window: win, navigator: nav });
  let statusTimer = null;

  function setStatus(message, state) {
    if (!status) return;
    if (message) {
      status.textContent = message;
      status.hidden = false;
      status.setAttribute("data-state", state);
    } else {
      status.hidden = true;
      status.setAttribute("data-state", state);
    }
  }

  function clearStatusTimer() {
    if (statusTimer !== null) {
      clearTimer(statusTimer);
      statusTimer = null;
    }
  }

  function showReadyOnce(state) {
    if (!status) return;
    status.setAttribute("data-offline-ready", "true");
    if (!state.online) return;
    const session = defaultSessionStorage(win);
    let announced = false;
    try {
      announced = session ? session.getItem(storageKey) === "1" : false;
    } catch {
      announced = false;
    }
    if (announced) return;
    try {
      session?.setItem(storageKey, "1");
    } catch {
      /* Blocked storage just means the message may show again. */
    }
    clearStatusTimer();
    setStatus(messages.ready, "offline-ready");
    if (readyDisplayMs >= 0) {
      statusTimer = setTimer(() => {
        statusTimer = null;
        if (controller.getState().online) setStatus("", "online");
      }, readyDisplayMs);
    }
  }

  function render(state, previous) {
    if (!state.online) {
      clearStatusTimer();
      setStatus(messages.offline, "offline");
    } else if (!previous?.online && previous) {
      clearStatusTimer();
      setStatus("", "online");
    } else if (!state.offlineReady) {
      if (!previous) setStatus("", "online");
    }

    if (status) {
      status.setAttribute("data-online", state.online ? "true" : "false");
      status.setAttribute("data-offline-ready", state.offlineReady ? "true" : "false");
    }

    if (state.offlineReady && (!previous || !previous.offlineReady)) {
      showReadyOnce(state);
    } else if (!state.online && status) {
      setStatus(messages.offline, "offline");
    }

    if (update) {
      if (state.updateAvailable) {
        update.hidden = false;
        update.setAttribute("data-state", "update-available");
        if (updateText) updateText.textContent = messages.update;
      } else {
        update.hidden = true;
        update.setAttribute("data-state", "idle");
      }
    }
    if (refresh && !refresh.textContent) refresh.textContent = messages.updateAction;
  }

  let previous = null;
  controller.subscribe((state) => {
    render(state, previous);
    previous = state;
  });
  render(controller.getState(), null);

  if (refresh && typeof refresh.addEventListener === "function") {
    refresh.addEventListener("click", () => controller.applyUpdate());
  }

  if (options.checkIntervalMs && options.checkIntervalMs > 0 && typeof win?.setInterval === "function") {
    win.setInterval(() => void controller.checkForUpdate(), options.checkIntervalMs);
  }
  if (typeof doc?.addEventListener === "function" && options.checkOnVisible !== false) {
    doc.addEventListener("visibilitychange", () => {
      if (doc.visibilityState === "visible") void controller.checkForUpdate();
    });
  }

  return controller;
}
