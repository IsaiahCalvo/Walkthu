// @vitest-environment jsdom

import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { act, cleanup, render, screen } from "@testing-library/react";
import { StrictMode, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DialogScrim } from "./dialog-presence";
import { resetBackLayersForTests } from "@/lib/back-layer";
import { installMenuExits, playExitCopy } from "@/lib/exit-copy";
import { MOTION_MS } from "@/lib/motion";

function setReducedMotion(reduce: boolean) {
  window.matchMedia = vi.fn().mockReturnValue({
    matches: reduce,
    addEventListener: () => {},
    removeEventListener: () => {},
  }) as unknown as typeof window.matchMedia;
}

beforeEach(() => {
  vi.useFakeTimers();
  setReducedMotion(false);
});

afterEach(async () => {
  cleanup();
  // The unmount's exit copy is placed after the commit.
  await Promise.resolve();
  vi.useRealTimers();
  document.body.innerHTML = "";
});

function Host({ initial = true }: { initial?: boolean }) {
  const [open, setOpen] = useState(initial);
  return (
    <>
      <button type="button" onClick={() => setOpen((v) => !v)}>
        toggle
      </button>
      {open ? (
        <DialogScrim className="z-50" data-testid="scrim">
          <div role="dialog" aria-modal="true" aria-label="Rename">
            <input aria-label="Name" defaultValue="" />
          </div>
        </DialogScrim>
      ) : null}
    </>
  );
}

describe("dialogs fade out when they leave the page (M3, Survey DialogCard)", () => {
  it("leaves a lifeless copy marked data-leaving for the dialog exit time", async () => {
    render(<Host />);
    const input = screen.getByLabelText("Name") as HTMLInputElement;
    input.value = "Lobby";
    await act(async () => {
      screen.getByText("toggle").click();
    });
    expect(screen.queryByTestId("scrim")).toBeNull();
    const copy = document.body.querySelector<HTMLElement>("[data-dialog-scrim][data-leaving]");
    expect(copy).not.toBeNull();
    expect(copy!.hasAttribute("inert")).toBe(true);
    expect(copy!.getAttribute("aria-hidden")).toBe("true");
    // Typed text stays in the copy while it fades.
    expect((copy!.querySelector("input") as HTMLInputElement).value).toBe("Lobby");
    act(() => {
      vi.advanceTimersByTime(MOTION_MS.dialogExit);
    });
    expect(document.body.querySelector("[data-leaving]")).toBeNull();
  });

  it("plays nothing when a StrictMode re-run detaches the ref on mount", async () => {
    render(
      <StrictMode>
        <Host />
      </StrictMode>,
    );
    await act(async () => {});
    expect(document.body.querySelector("[data-leaving]")).toBeNull();
    expect(screen.getByTestId("scrim")).toBeTruthy();
  });

  it("goes at once under Reduce motion", async () => {
    setReducedMotion(true);
    render(<Host />);
    await act(async () => {
      screen.getByText("toggle").click();
    });
    expect(document.body.querySelector("[data-leaving]")).toBeNull();
  });

  it("has exit keyframes for the scrim and the card in globals.css", () => {
    const css = readFileSync(path.resolve(__dirname, "../app/globals.css"), "utf8");
    expect(css).toMatch(/\[data-dialog-scrim\]\[data-leaving\] \{\s*animation: wt-scrim-out var\(--motion-dialog-exit\) var\(--ease-in\) forwards;/);
    expect(css).toMatch(/\[data-dialog-scrim\]\[data-leaving\] > \* \{\s*animation: wt-dialog-out var\(--motion-dialog-exit\) var\(--ease-in\) forwards;/);
  });
});

describe("menus leave the same way (M4)", () => {
  it("leaves a menu copy where it stood, so a popover placed on its parent stays put", () => {
    const parent = document.createElement("div");
    document.body.appendChild(parent);
    const menu = document.createElement("div");
    menu.setAttribute("role", "menu");
    menu.setAttribute("data-testid", "menu");
    const after = document.createElement("span");
    parent.append(menu, after);
    const where = { parent: menu.parentNode, next: menu.nextSibling };
    menu.remove();
    const copy = playExitCopy(menu, "menu", where)!;
    expect(copy.parentNode).toBe(parent);
    expect(copy.nextSibling).toBe(after);
    expect(copy.getAttribute("data-exit-copy")).toBe("menu");
    expect(copy.hasAttribute("data-testid")).toBe(false);
    act(() => {
      vi.advanceTimersByTime(MOTION_MS.menuExit);
    });
    expect(copy.isConnected).toBe(false);
  });

  it("plays the exit of a floating menu that is simply dropped, once (Survey's pinned tools menus)", async () => {
    const stop = installMenuExits();
    const add = (style: string, attrs: Record<string, string> = {}) => {
      const menu = document.createElement("div");
      menu.setAttribute("role", "menu");
      menu.setAttribute("style", style);
      for (const [name, value] of Object.entries(attrs)) menu.setAttribute(name, value);
      document.body.appendChild(menu);
      return menu;
    };
    const copies = () => document.querySelectorAll("[data-exit-copy]").length;
    add("position: fixed").remove();
    await Promise.resolve();
    expect(copies()).toBe(1);
    act(() => {
      vi.advanceTimersByTime(MOTION_MS.menuExit);
    });
    expect(copies()).toBe(0);
    // The copy going is not a menu going, one that played its own exit is
    // done, one laid out in the page or told to leaves at once.
    await Promise.resolve();
    expect(copies()).toBe(0);
    const own = add("position: fixed");
    own.remove();
    playExitCopy(own, "menu");
    add("position: static").remove();
    add("position: fixed", { "data-menu-exit": "off" }).remove();
    await Promise.resolve();
    expect(copies()).toBe(1);
    stop();
  });

  it("gives every menu and popover the menu entrance by default", () => {
    const css = readFileSync(path.resolve(__dirname, "../app/globals.css"), "utf8");
    expect(css).toMatch(/:where\(\[role="menu"\]\) \{\s*animation: wt-menu-in var\(--motion-menu\) var\(--ease-out\);/);
    expect(css).toMatch(/:where\(\[data-popover\]\) \{\s*animation: wt-pop-in var\(--motion-menu\) var\(--ease-out\);/);
    expect(css).toMatch(/\[data-exit-copy="menu"\]\[data-leaving\] \{\s*animation: wt-menu-out var\(--motion-menu-exit\) var\(--ease-in\) forwards;/);
  });

  it("gives a page comment's card the same way in and out (KAL-1018)", () => {
    const comments = path.resolve(__dirname, "viewer/comments");
    const css = readFileSync(path.join(comments, "page-pins.css"), "utf8");
    expect(css).toMatch(/\.pin-card \{[^}]*animation: wt-menu-in var\(--motion-menu\) var\(--ease-out\);/);
    const pins = readFileSync(path.join(comments, "page-pins.tsx"), "utf8");
    expect(pins).toContain('useExitCopyRef("menu", cardRef)');
    expect(pins.match(/<div ref=\{setCard\} role="dialog"/g)).toHaveLength(2);
  });
});

/** Every scrim-and-card dialog goes through DialogScrim (Survey's dialogConsistency guard). */
describe("one dialog shell", () => {
  const root = path.resolve(__dirname, "..");
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const full = path.join(dir, name);
      if (statSync(full).isDirectory()) walk(full);
      else if (/\.tsx$/.test(name) && !/\.test\.tsx$/.test(name)) files.push(full);
    }
  };
  walk(root);

  it("no dialog paints the scrim class by hand", () => {
    const offenders = files.filter((file) => {
      const rel = path.relative(root, file).split(path.sep).join("/");
      // Home is another thread's (KAL-945): its dialogs move over when it lands.
      if (rel.startsWith("components/upload/home/")) return false;
      if (rel === "components/dialog-presence.tsx") return false;
      return readFileSync(file, "utf8").includes("DIALOG_SCRIM");
    });
    expect(offenders).toEqual([]);
  });
});

describe("Back closes a dialog on a computer too, as in Survey (KAL-1048)", () => {
  afterEach(() => resetBackLayersForTests());

  function back() {
    act(() => {
      window.history.replaceState({}, "");
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
  }

  it("asks the dialog, and nothing else hears it", () => {
    const heard = vi.fn();
    const close = vi.fn();
    render(<DialogScrim onClose={close} />);
    window.addEventListener("popstate", heard);
    back();
    window.removeEventListener("popstate", heard);
    expect(close).toHaveBeenCalledTimes(1);
    expect(heard).not.toHaveBeenCalled();
  });

  it("leaves a busy one up", () => {
    const close = vi.fn();
    render(<DialogScrim onClose={close} busy />);
    back();
    expect(close).not.toHaveBeenCalled();
  });
});
