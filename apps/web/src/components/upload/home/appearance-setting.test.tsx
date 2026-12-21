// @vitest-environment jsdom
// KAL-907: the theme choices match across Survey, Walkthru and Plot. Settings
// → General has Appearance (Light, Dark, Match system), saved on the device
// under kalvoe.appearance, set on <html> before the first paint, and Match
// system follows the system live.

import { readFileSync } from "node:fs";
import path from "node:path";
import { runInNewContext } from "node:vm";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_USER_PREFERENCES } from "@/lib/user-preferences";
import { AppearanceSync } from "@/components/appearance-sync";
import { APPEARANCE_STORAGE_KEY, resolveTheme, watchAppearance } from "@/lib/appearance";
import { AccountSection } from "./settings-account-section";
import { AppearanceBlock } from "./settings-appearance-section";
import { readGlobalsCss } from "../../../test/globals-css";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), refresh: vi.fn() }),
}));

vi.mock("@/app/actions/account-actions", () => ({
  updateAccountSettingsAction: vi.fn(),
  updateDisplayNameAction: vi.fn(),
  deleteAccountAction: vi.fn(),
}));

vi.mock("@/app/auth/actions", () => ({ signOutAction: vi.fn() }));

const user = {
  id: "user-1",
  email: "owner@example.com",
  verifiedDeletionEmail: "owner@example.com",
  displayName: "Owner",
  preferences: DEFAULT_USER_PREFERENCES,
  accountPlan: "free" as const,
  billingPlanId: "free" as const,
};

const bootScript = readFileSync(path.resolve(__dirname, "../../../../public/boot-frame.js"), "utf8");
const css = readGlobalsCss();

/** A fake prefers-color-scheme the test can flip, as the system would. */
function fakeSystem(initialDark: boolean) {
  let dark = initialDark;
  const listeners = new Set<() => void>();
  const matchMedia = vi.fn((query: string) => ({
    get matches() {
      if (query.includes("dark")) return dark;
      if (query.includes("light")) return !dark;
      return false;
    },
    media: query,
    addEventListener: (_: string, fn: () => void) => listeners.add(fn),
    removeEventListener: (_: string, fn: () => void) => listeners.delete(fn),
    addListener: () => {},
    removeListener: () => {},
    onchange: null,
    dispatchEvent: () => false,
  }));
  Object.defineProperty(window, "matchMedia", { configurable: true, writable: true, value: matchMedia });
  return {
    set(next: boolean) {
      dark = next;
      for (const fn of [...listeners]) fn();
    },
  };
}

/** Runs the first-paint script with this device's storage and system. */
function boot(stored: string | null, systemDark: boolean) {
  const attrs: Record<string, string> = {};
  runInNewContext(bootScript, {
    location: { pathname: "/login" },
    window: {
      localStorage: { getItem: (key: string) => (key === APPEARANCE_STORAGE_KEY ? stored : null) },
      matchMedia: (query: string) => ({ matches: query.includes("dark") ? systemDark : !systemDark }),
    },
    document: {
      cookie: "",
      documentElement: { setAttribute: (name: string, value: string) => { attrs[name] = value; } },
    },
  });
  return attrs["data-theme"];
}

describe("Appearance (KAL-907)", () => {
  beforeEach(() => {
    window.localStorage.clear();
    delete document.documentElement.dataset.theme;
    fakeSystem(true);
  });
  afterEach(() => {
    cleanup();
    window.localStorage.clear();
  });

  it("sits in Settings → General with Light, Dark and Match system, Dark by default", () => {
    render(<AccountSection user={user} />);
    // Survey's Display section: one Appearance row, the choices at its right.
    const block = screen.getByRole("heading", { name: "Display" }).closest("section") as HTMLElement;
    const group = within(block).getByRole("group", { name: "Appearance" });
    const choices = within(group).getAllByRole("button");
    expect(choices.map((b) => b.textContent)).toEqual(["Light", "Dark", "Match system"]);
    expect(within(block).getByRole("button", { name: "Dark" }).getAttribute("aria-pressed")).toBe("true");
    expect(within(block).getByText("Light, dark, or the same as this device. Saved on this device.")).toBeTruthy();
    // Right under Profile, as Survey's and Plot's General.
    const headings = screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent);
    expect(headings.slice(0, 2)).toEqual(["Profile", "Display"]);
  });

  it("saves the choice on the device under kalvoe.appearance and paints it at once", () => {
    render(<AppearanceBlock />);
    fireEvent.click(screen.getByRole("button", { name: "Light" }));
    expect(window.localStorage.getItem("kalvoe.appearance")).toBe("light");
    expect(document.documentElement.dataset.theme).toBe("light");
    expect(screen.getByRole("button", { name: "Light" }).getAttribute("aria-pressed")).toBe("true");
    // Taking hold at once: no Save changes bar.
    expect(screen.queryByRole("button", { name: "Save changes" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Dark" }));
    expect(window.localStorage.getItem("kalvoe.appearance")).toBe("dark");
    expect(document.documentElement.dataset.theme).toBe("dark");
  });

  it("opens on the saved choice", () => {
    window.localStorage.setItem("kalvoe.appearance", "system");
    render(<AppearanceBlock />);
    expect(screen.getByRole("button", { name: "Match system" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("sets the mode before the first paint, from the same key", () => {
    expect(boot(null, false)).toBe("dark");
    expect(boot("junk", false)).toBe("dark");
    expect(boot("dark", false)).toBe("dark");
    expect(boot("light", true)).toBe("light");
    expect(boot("system", false)).toBe("light");
    expect(boot("system", true)).toBe("dark");
    // The script and the app agree on every case.
    for (const stored of ["light", "dark", "system"] as const) {
      for (const dark of [true, false]) {
        expect(boot(stored, dark)).toBe(resolveTheme(stored, dark));
      }
    }
  });

  it("loads the first-paint script in the head, before the app's code", () => {
    const html = readFileSync(path.resolve(__dirname, "../../../../index.html"), "utf8");
    const tag = html.indexOf('<script src="/boot-frame.js"></script>');
    expect(tag).toBeGreaterThan(-1);
    expect(tag).toBeLessThan(html.indexOf("</head>"));
    expect(tag).toBeLessThan(html.indexOf('src="/src/main.tsx"'));
  });

  it("follows the system live while the choice is Match system", () => {
    const system = fakeSystem(true);
    window.localStorage.setItem("kalvoe.appearance", "system");
    render(<AppearanceSync />);
    expect(document.documentElement.dataset.theme).toBe("dark");
    act(() => system.set(false));
    expect(document.documentElement.dataset.theme).toBe("light");
    act(() => system.set(true));
    expect(document.documentElement.dataset.theme).toBe("dark");
  });

  it("ignores the system while the choice is Light or Dark", () => {
    const system = fakeSystem(true);
    window.localStorage.setItem("kalvoe.appearance", "light");
    const stop = watchAppearance();
    render(<AppearanceSync />);
    expect(document.documentElement.dataset.theme).toBe("light");
    act(() => system.set(false));
    act(() => system.set(true));
    expect(document.documentElement.dataset.theme).toBe("light");
    stop();
  });

  it("follows a choice made in another tab", () => {
    render(<AppearanceSync />);
    render(<AppearanceBlock />);
    window.localStorage.setItem("kalvoe.appearance", "light");
    act(() => {
      window.dispatchEvent(new StorageEvent("storage", { key: "kalvoe.appearance", newValue: "light" }));
    });
    expect(document.documentElement.dataset.theme).toBe("light");
    expect(screen.getByRole("button", { name: "Light" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("has a light value for every grey, text, accent and shadow Home paints with", () => {
    const start = css.indexOf('html[data-theme="light"] {');
    expect(start).toBeGreaterThan(-1);
    const block = css.slice(start, css.indexOf("\n}", start));
    // The suite table's Light column, and Walkthru's light coral.
    for (const [name, value] of [
      ["--bg-canvas-deep", "#f4f4f6"],
      ["--bg-elev-1", "#ffffff"],
      ["--bg-elev-2", "#f5f5f5"],
      ["--bg-elev-3", "#ebebeb"],
      ["--border-1", "#ececec"],
      ["--border-2", "#d4d4d4"],
      ["--edge", "#8a8a8f"],
      ["--text-primary", "#131313"],
      ["--text-secondary", "#4b4b4b"],
      ["--text-muted", "#666666"],
      ["--text-off", "#a3a3a3"],
      ["--accent", "#ba4f2c"],
      ["--on-accent", "#ffffff"],
      ["--pressed-2", "#e0e0e0"],
      ["--hover-ground", "#ebebeb"],
      ["--pressed-ground", "#e0e0e0"],
    ]) {
      expect(block).toMatch(new RegExp(`${name}: ${value};`));
    }
    expect(block).toContain("color-scheme: light;");
    for (const name of ["--shadow-menu", "--shadow-popover", "--shadow-dialog", "--shadow-toast", "--scrim", "--state-hover", "--state-pressed"]) {
      expect(block).toContain(`${name}:`);
    }
  });

  it("paints Home's menus and toasts from the shadow names, not a dark shadow of their own", () => {
    for (const rule of [".home-account-menu {", ".home-section-menu {", ".home-sort-menu {", ".home-details-card {"]) {
      const at = css.indexOf(rule);
      expect(at).toBeGreaterThan(-1);
      expect(css.slice(at, css.indexOf("}", at))).not.toMatch(/box-shadow:[^;]*rgba/);
    }
  });
});
