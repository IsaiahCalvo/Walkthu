function createStorage(): Storage {
  const values = new Map<string, string>();
  return {
    get length() {
      return values.size;
    },
    clear() {
      values.clear();
    },
    getItem(key: string) {
      return values.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(values.keys())[index] ?? null;
    },
    removeItem(key: string) {
      values.delete(key);
    },
    setItem(key: string, value: string) {
      values.set(key, String(value));
    },
  };
}

function ensureStorage(name: "localStorage" | "sessionStorage") {
  if (typeof window === "undefined") return;
  try {
    if (window[name]) return;
  } catch {
    // Opaque-origin jsdom windows can throw while reading storage.
  }
  Object.defineProperty(window, name, {
    configurable: true,
    value: createStorage(),
  });
}

ensureStorage("localStorage");
ensureStorage("sessionStorage");
