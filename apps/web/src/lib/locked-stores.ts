/**
 * A browser set to keep no site data can throw the moment `indexedDB`,
 * `localStorage` or the like is read, not only when it is used, and one such
 * read stopped a walk from opening. A store that may not be read is no store: every reader already
 * copes with a browser that has none. Once, before anything reads one.
 */
export function takeLockedStoresAway(win: Window = window) {
  for (const name of ["indexedDB", "caches", "localStorage", "sessionStorage"] as const) {
    try {
      void win[name];
    } catch {
      Object.defineProperty(win, name, { configurable: true, value: undefined });
    }
  }
}
