// Small in-memory fakes shared by the Node tests. No dependencies.

export class FakeStorage {
  constructor(initial = {}) {
    this.map = new Map(Object.entries(initial));
    this.throwGet = false;
    this.throwSet = false;
    this.throwRemove = false;
    this.removed = [];
  }
  getItem(key) {
    if (this.throwGet) throw new Error("storage blocked");
    return this.map.has(key) ? this.map.get(key) : null;
  }
  setItem(key, value) {
    if (this.throwSet) throw new Error("quota exceeded");
    this.map.set(String(key), String(value));
  }
  removeItem(key) {
    if (this.throwRemove) throw new Error("storage blocked");
    this.removed.push(key);
    this.map.delete(key);
  }
  clear() {
    this.map.clear();
  }
  key(index) {
    return [...this.map.keys()][index] ?? null;
  }
  get length() {
    return this.map.size;
  }
}

export class FakeElement {
  constructor(attrs = {}) {
    this.attrs = { ...attrs };
    this.hidden = false;
    this.textContent = "";
    this.children = {};
    this.classList = {
      values: new Set(),
      toggle: (name, force) => {
        const on = force === undefined ? !this.classList.values.has(name) : !!force;
        if (on) this.classList.values.add(name);
        else this.classList.values.delete(name);
        return on;
      },
      contains: (name) => this.classList.values.has(name),
    };
  }
  getAttribute(name) {
    return Object.prototype.hasOwnProperty.call(this.attrs, name) ? this.attrs[name] : null;
  }
  setAttribute(name, value) {
    this.attrs[name] = String(value);
  }
  querySelector(selector) {
    return this.children[selector] ?? null;
  }
}

export function fakeDocument({ sets = [], toggles = [], focus = [], meta = new FakeElement() } = {}) {
  const root = {
    dataset: {},
    classList: {
      values: new Set(),
      toggle(name, force) {
        const on = force === undefined ? !this.values.has(name) : !!force;
        if (on) this.values.add(name);
        else this.values.delete(name);
        return on;
      },
      contains(name) {
        return this.values.has(name);
      },
    },
  };
  const doc = {
    documentElement: root,
    querySelector(selector) {
      return selector === 'meta[name="theme-color"]' ? meta : null;
    },
    querySelectorAll(selector) {
      if (selector === "[data-theme-set]") return sets;
      if (selector === "[data-theme-toggle]") return toggles;
      if (selector === "[data-focus-toggle]") return focus;
      return [];
    },
  };
  return { doc, root, meta };
}
