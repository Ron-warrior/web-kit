// Safe localStorage/sessionStorage helpers shared by the study apps and
// English-Read. Every function accepts a Storage-like object (or null) so the
// same code runs in the browser and in Node tests. Nothing here throws when
// storage is blocked, full or missing; callers keep working in memory.

/**
 * Return a Storage-like object from a global root (default `globalThis`), or
 * null when it is unavailable or blocked (for example private browsing).
 *
 * @param {"localStorage"|"sessionStorage"} [kind]
 * @param {object} [root]
 * @returns {Storage|null}
 */
export function getStorage(kind = "localStorage", root = globalThis) {
  try {
    const storage = root ? root[kind] : null;
    return storage && typeof storage.getItem === "function" ? storage : null;
  } catch {
    return null;
  }
}

/**
 * Read a raw string value.
 *
 * @param {Storage|null} storage
 * @param {string} key
 * @param {string|null} [fallback]
 * @returns {string|null}
 */
export function readRaw(storage, key, fallback = null) {
  if (!storage) return fallback;
  try {
    const value = storage.getItem(key);
    return value == null ? fallback : value;
  } catch {
    return fallback;
  }
}

/**
 * Write a raw string value. Returns false when storage is missing or throws
 * (for example a quota error).
 *
 * @param {Storage|null} storage
 * @param {string} key
 * @param {string} value
 * @returns {boolean}
 */
export function writeRaw(storage, key, value) {
  if (!storage) return false;
  try {
    storage.setItem(key, String(value));
    return true;
  } catch {
    return false;
  }
}

/**
 * Remove one key. Returns true when the remove call did not throw.
 *
 * @param {Storage|null} storage
 * @param {string} key
 * @returns {boolean}
 */
export function removeRaw(storage, key) {
  if (!storage) return false;
  try {
    storage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}

/**
 * Read and parse JSON. Bad JSON, missing values and values rejected by
 * `validate` all return `fallback`.
 *
 * @template T
 * @param {Storage|null} storage
 * @param {string} key
 * @param {T} [fallback]
 * @param {{validate?: (value: unknown) => boolean}} [options]
 * @returns {T}
 */
export function readJson(storage, key, fallback = null, { validate } = {}) {
  const raw = readRaw(storage, key, null);
  if (raw == null) return fallback;
  try {
    const parsed = JSON.parse(raw);
    if (validate && !validate(parsed)) return fallback;
    return parsed;
  } catch {
    return fallback;
  }
}

/**
 * Stringify and save a value. Returns false when storage throws or the value
 * cannot be serialised.
 *
 * @param {Storage|null} storage
 * @param {string} key
 * @param {unknown} value
 * @returns {boolean}
 */
export function writeJson(storage, key, value) {
  try {
    return writeRaw(storage, key, JSON.stringify(value));
  } catch {
    return false;
  }
}

/**
 * Save JSON, or remove the key when the value is empty (null, "", [], or an
 * object with no keys). The study apps use this for notes and history maps.
 *
 * @param {Storage|null} storage
 * @param {string} key
 * @param {unknown} value
 * @returns {boolean}
 */
export function writeJsonIfNotEmpty(storage, key, value) {
  const empty =
    value == null ||
    value === "" ||
    (Array.isArray(value) && value.length === 0) ||
    (typeof value === "object" &&
      !(value instanceof Date) &&
      !Array.isArray(value) &&
      Object.keys(value).length === 0);
  return empty ? removeRaw(storage, key) : writeJson(storage, key, value);
}

/**
 * List storage keys that start with `prefix`, sorted.
 *
 * @param {Storage|null} storage
 * @param {string} [prefix]
 * @returns {string[]}
 */
export function storageKeys(storage, prefix = "") {
  if (!storage) return [];
  let keys = [];
  try {
    if (typeof storage.length === "number" && typeof storage.key === "function") {
      for (let i = 0; i < storage.length; i += 1) {
        const key = storage.key(i);
        if (typeof key === "string") keys.push(key);
      }
    } else {
      keys = Object.keys(storage);
    }
  } catch {
    return [];
  }
  return keys.filter((key) => typeof key === "string" && key.startsWith(prefix)).sort();
}

/**
 * Build a key from a namespace and one or more parts.
 *
 * @param {string} prefix
 * @param {...(string|number)} parts
 * @returns {string}
 */
export function namespaced(prefix, ...parts) {
  return [prefix, ...parts]
    .filter((part) => part !== "" && part != null)
    .join("-");
}

/**
 * Read a saved settings object merged over defaults. Non-object JSON is
 * ignored, so a corrupted value never breaks the page.
 *
 * @param {Storage|null} storage
 * @param {string} key
 * @param {Record<string, unknown>} [defaults]
 * @returns {Record<string, unknown>}
 */
export function readSettings(storage, key, defaults = {}) {
  const saved = readJson(storage, key, null, {
    validate: (value) => !!value && typeof value === "object" && !Array.isArray(value),
  });
  return saved ? { ...defaults, ...saved } : { ...defaults };
}

/**
 * Save a settings object.
 *
 * @param {Storage|null} storage
 * @param {string} key
 * @param {object} settings
 * @returns {boolean}
 */
export function writeSettings(storage, key, settings) {
  return writeJson(storage, key, settings);
}

/**
 * Delay calls until `ms` milliseconds pass without another call. `cancel()`
 * drops a pending call and `flush()` runs it now.
 *
 * @template {(...args: any[]) => void} F
 * @param {F} fn
 * @param {number} [ms]
 * @returns {F & {cancel: () => void, flush: (...args: Parameters<F>) => void}}
 */
export function debounce(fn, ms = 300) {
  let timer = null;
  const wrapped = (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      fn(...args);
    }, ms);
  };
  wrapped.cancel = () => {
    clearTimeout(timer);
    timer = null;
  };
  wrapped.flush = (...args) => {
    clearTimeout(timer);
    timer = null;
    fn(...args);
  };
  return wrapped;
}

/**
 * Collect every key under `prefix` into the version 1 progress file shape the
 * study apps export: `{ version, exportedAt, data: { [key]: rawValue } }`.
 * Returns null when there is nothing to export.
 *
 * @param {Storage|null} storage
 * @param {{prefix?: string, version?: number, now?: () => Date}} [options]
 * @returns {{version: number, exportedAt: string, data: Record<string, string>}|null}
 */
export function exportSnapshot(
  storage,
  { prefix = "gk2-", version = 1, now = () => new Date() } = {},
) {
  const keys = storageKeys(storage, prefix);
  if (!keys.length) return null;
  const data = {};
  for (const key of keys) data[key] = readRaw(storage, key, "");
  return { version, exportedAt: now().toISOString(), data };
}

/**
 * Validate an exported progress file (object or JSON text) and return the
 * `[key, value]` pairs that can be restored. Throws an Error with a message
 * suitable for showing to the user.
 *
 * @param {string|object} input
 * @param {{prefix?: string, version?: number}} [options]
 * @returns {[string, string][]}
 */
export function parseSnapshot(input, { prefix = "gk2-", version = 1 } = {}) {
  let parsed = input;
  if (typeof input === "string") {
    try {
      parsed = JSON.parse(input);
    } catch {
      throw new Error(`This is not a version ${version} progress file.`);
    }
  }
  if (
    !parsed ||
    typeof parsed !== "object" ||
    parsed.version !== version ||
    !parsed.data ||
    typeof parsed.data !== "object" ||
    Array.isArray(parsed.data)
  ) {
    throw new Error(`This is not a version ${version} progress file.`);
  }
  const entries = Object.entries(parsed.data).filter(
    ([key, value]) => key.startsWith(prefix) && typeof value === "string",
  );
  if (!entries.length) throw new Error("The file has no usable saved items.");
  return entries;
}

/**
 * Write snapshot entries back into storage. Returns how many keys were saved.
 *
 * @param {Storage|null} storage
 * @param {[string, string][]} entries
 * @returns {number}
 */
export function restoreSnapshot(storage, entries) {
  let saved = 0;
  for (const [key, value] of entries) {
    if (writeRaw(storage, key, value)) saved += 1;
  }
  return saved;
}
