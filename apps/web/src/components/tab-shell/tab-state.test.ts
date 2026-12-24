import { describe, expect, it, beforeEach, afterEach, vi } from "vitest";
import { loadTabsFromStorage, renameTabs, STORAGE_KEY, STORAGE_OWNER_KEY, type TabId } from "./tab-state";

// ---------------------------------------------------------------------------
// SSR-contract tests for tab-state.
//
// The interesting failure mode this guards against is the original
// `useState(() => loadTabsFromStorage())` initializer, which on the server
// returned `[home]` and on the client returned the saved value — producing a
// hydration mismatch. The fix moves the localStorage read into a post-mount
// `applyHydratedTabs(...)` call, so the initial render is ALWAYS home-only.
//
// We don't have @testing-library/react or jsdom in this workspace, so we
// don't render the hook through React. Instead we verify the lower-level
// contract:
//
//   1. `loadTabsFromStorage()` returns home-only when `window` is undefined
//      (i.e. on the server). This is the SSR-safe path the new hook uses.
//   2. `loadTabsFromStorage()` correctly reads a populated localStorage when
//      `window.localStorage` is mocked — confirming the post-mount path
//      will produce the right candidate to feed `applyHydratedTabs`.
// ---------------------------------------------------------------------------

describe("loadTabsFromStorage — SSR contract", () => {
  // Snapshot any pre-existing global so we can restore it.
  const originalWindow = (
    globalThis as { window?: unknown }
  ).window;

  afterEach(() => {
    if (originalWindow === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      (globalThis as { window?: unknown }).window = originalWindow;
    }
  });

  it("returns [home] when window is undefined (server-side render path)", () => {
    delete (globalThis as { window?: unknown }).window;
    const out = loadTabsFromStorage();
    expect(out).toEqual([{ kind: "home" }]);
  });

  it("returns saved tabs when window.localStorage has a populated entry (post-mount path)", () => {
    const stored = JSON.stringify([
      { kind: "home" },
      { kind: "walkthrough", walkthroughId: "wt-abc", name: "Test Walk" },
    ]);
    const getItem = vi.fn((key: string) =>
      key === STORAGE_KEY ? stored : null,
    );
    (globalThis as { window?: unknown }).window = {
      localStorage: { getItem, setItem: vi.fn() },
    };

    const out = loadTabsFromStorage();
    expect(out).toEqual([
      { kind: "home" },
      { kind: "walkthrough", walkthroughId: "wt-abc", name: "Test Walk" },
    ]);
    expect(getItem).toHaveBeenCalledWith(STORAGE_KEY);
  });

  it("returns [home] when window.localStorage is empty (fresh user, post-mount)", () => {
    (globalThis as { window?: unknown }).window = {
      localStorage: { getItem: () => null, setItem: vi.fn() },
    };
    const out = loadTabsFromStorage();
    expect(out).toEqual([{ kind: "home" }]);
  });

  it("falls back to [home] on corrupted JSON (Pitfall 9 recovery boundary)", () => {
    (globalThis as { window?: unknown }).window = {
      localStorage: { getItem: () => "{not json", setItem: vi.fn() },
    };
    const out = loadTabsFromStorage();
    expect(out).toEqual([{ kind: "home" }]);
  });
});

describe("useTabState — module-load SSR safety", () => {
  beforeEach(() => {
    delete (globalThis as { window?: unknown }).window;
  });

  it("imports cleanly with no window — no top-level localStorage access", async () => {
    // Re-import the module with `window` undefined and confirm no error.
    // (`vi.resetModules()` is the documented way to force re-evaluation.)
    vi.resetModules();
    await expect(import("./tab-state")).resolves.toBeDefined();
  });
});

describe("renameTabs", () => {
  const tabs: TabId[] = [
    { kind: "home" },
    { kind: "walkthrough", walkthroughId: "w1", name: "Walkthrough" },
    { kind: "walkthrough", walkthroughId: "w2", name: "Lobby" },
  ];

  it("gives a tab opened from a link its loaded name", () => {
    const next = renameTabs(tabs, new Map([["w1", "Collier NYC"]]));
    expect(next[1]).toEqual({ kind: "walkthrough", walkthroughId: "w1", name: "Collier NYC" });
    expect(next[2]).toBe(tabs[2]);
  });

  it("returns the same tabs when no name changes", () => {
    expect(renameTabs(tabs, new Map([["w2", "Lobby"], ["w3", "Not open"]]))).toBe(tabs);
    expect(renameTabs(tabs, new Map([["w1", "   "]]))).toBe(tabs);
  });
});

describe("loadTabsFromStorage — owner", () => {
  const originalWindow = (globalThis as { window?: unknown }).window;
  afterEach(() => {
    if (originalWindow === undefined) delete (globalThis as { window?: unknown }).window;
    else (globalThis as { window?: unknown }).window = originalWindow;
  });

  const saved: TabId[] = [
    { kind: "home" },
    { kind: "walkthrough", walkthroughId: "wt-a", name: "A's walk" },
  ];
  const withStorage = (owner: string | null) => {
    const values: Record<string, string | null> = {
      [STORAGE_KEY]: JSON.stringify(saved),
      [STORAGE_OWNER_KEY]: owner,
    };
    (globalThis as { window?: unknown }).window = {
      localStorage: { getItem: (key: string) => values[key] ?? null, setItem: vi.fn() },
    };
  };

  it("hides another account's saved tabs", () => {
    withStorage("user-a");
    expect(loadTabsFromStorage("user-b")).toEqual([{ kind: "home" }]);
  });

  it("keeps the same account's saved tabs", () => {
    withStorage("user-a");
    expect(loadTabsFromStorage("user-a")).toEqual(saved);
  });

  it("keeps tabs saved before the owner was stamped", () => {
    withStorage(null);
    expect(loadTabsFromStorage("user-b")).toEqual(saved);
  });
});

it("a window reads its own tabs back, not the ones another window saved last (#1074)", () => {
  const store = (id: string) => ({
    getItem: (key: string) => key === STORAGE_KEY
      ? JSON.stringify([{ kind: "walkthrough", walkthroughId: id, name: id }]) : null,
  });
  vi.stubGlobal("window", { sessionStorage: store("mine"), localStorage: store("theirs") });
  try {
    expect(loadTabsFromStorage()[1]).toMatchObject({ walkthroughId: "mine" });
    vi.stubGlobal("window", { sessionStorage: { getItem: () => null }, localStorage: store("theirs") });
    expect(loadTabsFromStorage()[1]).toMatchObject({ walkthroughId: "theirs" });
  } finally {
    vi.unstubAllGlobals();
  }
});
