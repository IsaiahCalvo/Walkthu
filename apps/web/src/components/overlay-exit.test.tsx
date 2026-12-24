// @vitest-environment jsdom

import { readFileSync } from "node:fs";
import path from "node:path";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useRef } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useNativeDialogPresence } from "./use-dialog-exit";
import { ViewerShareMenu } from "./viewer/viewer-share-menu";
import { MENU_EXIT_MS } from "./viewer/use-exit-presence";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/app/auth/actions", () => ({ signOutAction: vi.fn() }));
vi.mock("./viewer/pdf-print-item", () => ({ PdfPrintItem: () => <button type="button" role="menuitem"><svg aria-hidden="true" />Print…</button> }));
vi.mock("./viewer/share-modal", () => ({ ShareModal: () => null }));

import { AccountMenu } from "./account-menu";

const globals = readFileSync(path.resolve(__dirname, "../app/globals.css"), "utf8");
const chromeCss = readFileSync(path.resolve(__dirname, "viewer/markup-chrome.css"), "utf8");

function setReducedMotion(reduce: boolean) {
  window.matchMedia = vi.fn().mockReturnValue({ matches: reduce }) as unknown as typeof window.matchMedia;
}

beforeEach(() => {
  vi.useFakeTimers();
  setReducedMotion(false);
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    this.removeAttribute("open");
  };
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function Dialog({ open }: { open: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useNativeDialogPresence(ref, open);
  return <dialog ref={ref} data-testid="dialog" />;
}

describe("dialogs fade out before they close (KAL-865)", () => {
  it("keeps a closing dialog up, marked as leaving, for the dialog exit time", () => {
    const { rerender } = render(<Dialog open />);
    const dialog = screen.getByTestId("dialog") as HTMLDialogElement;
    expect(dialog.open).toBe(true);

    rerender(<Dialog open={false} />);
    expect(dialog.open).toBe(true);
    expect(dialog.hasAttribute("data-leaving")).toBe(true);

    act(() => {
      vi.advanceTimersByTime(120);
    });
    expect(dialog.open).toBe(false);
    expect(dialog.hasAttribute("data-leaving")).toBe(false);
  });

  it("stays open when it is opened again mid-exit", () => {
    const { rerender } = render(<Dialog open />);
    const dialog = screen.getByTestId("dialog") as HTMLDialogElement;
    rerender(<Dialog open={false} />);
    rerender(<Dialog open />);
    act(() => {
      vi.advanceTimersByTime(200);
    });
    expect(dialog.open).toBe(true);
    expect(dialog.hasAttribute("data-leaving")).toBe(false);
  });

  it("closes at once under Reduce motion", () => {
    setReducedMotion(true);
    const { rerender } = render(<Dialog open />);
    const dialog = screen.getByTestId("dialog") as HTMLDialogElement;
    rerender(<Dialog open={false} />);
    expect(dialog.open).toBe(false);
  });

  it("fades the card back to 0.98 over its fading scrim, on the exit time", () => {
    expect(globals).toContain(
      "dialog[data-leaving] {\n  animation: wt-dialog-out var(--motion-dialog-exit) var(--ease-in) forwards;\n  pointer-events: none;\n}",
    );
    expect(globals).toContain(
      "dialog[data-leaving]::backdrop {\n  animation: wt-scrim-out var(--motion-dialog-exit) var(--ease-in) forwards;\n}",
    );
    expect(globals).toMatch(/@keyframes wt-dialog-out \{\s*to \{\s*opacity: 0;\s*scale: 0\.98;\s*\}\s*\}/);
  });
});

describe("menus slide back and fade when they close (KAL-865)", () => {
  it("keeps the closed share menu drawn, hidden from everything but the eye, for the menu exit time", () => {
    render(<ViewerShareMenu walkthroughId="w" title="Plan" floors={[]} activeFloorId={null} />);
    fireEvent.click(screen.getByRole("button", { name: "Share or export" }));
    const menu = screen.getByRole("menu", { name: "Share or export" });
    expect(menu.hasAttribute("data-menu-motion")).toBe(true);

    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("menu", { name: "Share or export" })).toBeNull();
    expect(menu.isConnected).toBe(true);
    expect(menu.hasAttribute("data-leaving")).toBe(true);
    expect(menu.getAttribute("aria-hidden")).toBe("true");
    expect(menu.hasAttribute("inert")).toBe(true);

    act(() => {
      vi.advanceTimersByTime(MENU_EXIT_MS);
    });
    expect(menu.isConnected).toBe(false);
  });

  it("gives the account menu the same entrance and exit", () => {
    render(
      <AccountMenu
        user={{ id: "u", email: "a@example.com", displayName: "Pat" }}
        beside="rail"
        onSettings={vi.fn()}
        onShortcuts={vi.fn()}
        renderFace={({ ref, onClick }) => <button ref={ref} type="button" onClick={onClick}>P</button>}
      />,
    );
    const button = screen.getByRole("button", { name: "P" });
    fireEvent.click(button);
    const panel = screen.getByTestId("account-menu");
    expect(panel.hasAttribute("data-menu-motion")).toBe(true);
    fireEvent.click(button);
    expect(screen.queryByTestId("account-menu")).toBeNull();
    expect(panel.hasAttribute("data-leaving")).toBe(true);
    act(() => {
      vi.advanceTimersByTime(MENU_EXIT_MS);
    });
    expect(panel.isConnected).toBe(false);
  });

  it("plays menu exits on the menu exit time and ease-in curve, transform and opacity only", () => {
    expect(globals).toContain(
      "[data-menu-motion][data-leaving] {\n  animation: wt-menu-out var(--motion-menu-exit) var(--ease-in) forwards;\n  pointer-events: none;\n}",
    );
    expect(globals).toContain("[data-menu-motion] {\n  animation: wt-menu-in var(--motion-menu) var(--ease-out);\n}");
    expect(chromeCss).toContain(
      ".chrome-menu[data-leaving] {\n  animation: chrome-menu-out var(--motion-menu-exit) var(--ease-in) forwards;\n  pointer-events: none;\n}",
    );
    for (const name of ["wt-menu-in", "wt-menu-out", "wt-menu-in-up", "wt-menu-out-up", "wt-scrim-out", "wt-dialog-out"]) {
      const frames = globals.match(new RegExp(`@keyframes ${name} \\{[\\s\\S]*?\\n\\}`))?.[0] ?? "";
      expect(frames, name).not.toBe("");
      expect(frames, name).not.toMatch(/\b(left|right|top|bottom|width|height):/);
    }
  });
});
