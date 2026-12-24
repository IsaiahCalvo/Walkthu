/**
 * Where each page's box is in the DOM, for the layers that draw onto pages.
 *
 * Every page of a set has a portal per layer (Nodes, marks, comments). When
 * each of them watched the document itself, any change anywhere in the app
 * searched the whole DOM once per page per layer: on a 600 page set a search
 * hit or a rail opening cost seconds. One watcher now looks once and tells
 * them all.
 */
type FindPage = (key: string) => HTMLElement | null;
type Listener = (find: FindPage) => void;

const listeners = new Set<Listener>();
let observer: MutationObserver | null = null;

function finder(): FindPage {
  let found: Map<string, HTMLElement> | null = null;
  return (key) => {
    if (!found) {
      found = new Map();
      for (const el of document.querySelectorAll<HTMLElement>("[data-page-key]")) {
        const at = el.dataset.pageKey ?? "";
        // The first in the document, as querySelector picks.
        if (!found.has(at)) found.set(at, el);
      }
    }
    return found.get(key) ?? null;
  };
}

// Portals of one render mount together, so they share one look at the DOM.
// It is dropped before anything can change it.
let mounting: FindPage | null = null;
function mountFinder(): FindPage {
  if (!mounting) {
    mounting = finder();
    queueMicrotask(() => {
      mounting = null;
    });
  }
  return mounting;
}

/** Calls `listener` now and after every change to what is on the page. */
export function watchPageWrappers(listener: Listener): () => void {
  listener(mountFinder());
  listeners.add(listener);
  if (!observer && typeof MutationObserver !== "undefined") {
    observer = new MutationObserver(() => {
      const find = finder();
      for (const each of [...listeners]) if (listeners.has(each)) each(find);
    });
    observer.observe(document.body, { childList: true, subtree: true });
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      observer?.disconnect();
      observer = null;
    }
  };
}
