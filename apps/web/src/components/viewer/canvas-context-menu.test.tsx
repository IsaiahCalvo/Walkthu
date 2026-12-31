// @vitest-environment jsdom

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CanvasContextMenu } from "./canvas-context-menu";

let phone = false;
vi.mock("@/lib/phone-layout", async (original) => ({
  ...(await original<typeof import("@/lib/phone-layout")>()),
  usePhoneLayout: () => phone,
}));

afterEach(() => {
  phone = false;
  cleanup();
});

describe("CanvasContextMenu quick action icon row (#440)", () => {
  it("renders Survey's top icon row (Duplicate, Cut, Copy, Paste, Delete) above text rows with no shortcuts", () => {
    const onDuplicate = vi.fn();
    const onDelete = vi.fn();
    const onCopyFormat = vi.fn();
    const onClose = vi.fn();

    render(
      <CanvasContextMenu
        x={120}
        y={140}
        touch={false}
        label="Annotation"
        quickActions={[
          { label: "Duplicate", icon: "plus", onSelect: onDuplicate },
          { label: "Cut", icon: "cut", onSelect: vi.fn() },
          { label: "Copy", icon: "copy", onSelect: vi.fn() },
          { label: "Paste", icon: "paste", disabled: true, onSelect: vi.fn() },
          { label: "Delete", icon: "trash", destructive: true, onSelect: onDelete },
        ]}
        items={[
          { label: "Copy format", icon: "copy", onSelect: onCopyFormat },
          { label: "Paste format", icon: "paste", disabled: true, onSelect: vi.fn() },
          { label: "Lock", icon: "lock", onSelect: vi.fn() },
        ]}
        onClose={onClose}
      />,
    );

    const quickGroup = document.querySelector("[data-canvas-menu-quick]");
    expect(quickGroup).toBeTruthy();
    const quickButtons = Array.from(quickGroup!.querySelectorAll("button"));
    expect(quickButtons.map((btn) => btn.getAttribute("aria-label"))).toEqual([
      "Duplicate",
      "Cut",
      "Copy",
      "Paste",
      "Delete",
    ]);
    expect(quickButtons[3]!.disabled).toBe(true);
    expect(quickButtons[4]!.className).toContain("is-danger");

    // No shortcut hints rendered on desktop mark menu rows.
    expect(document.querySelector(".canvas-menu-key")).toBeNull();

    fireEvent.click(screen.getByRole("menuitem", { name: "Duplicate" }));
    expect(onDuplicate).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("opens a submenu in the same spot under a finger, no narrower than the menu", () => {
    const small = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 240, 300));
    render(
      <CanvasContextMenu
        x={120}
        y={140}
        touch
        label="Annotation"
        items={[
          { label: "Copy format", onSelect: vi.fn() },
          { label: "Flip", submenu: [{ label: "Horizontal", onSelect: vi.fn() }, { label: "Vertical", onSelect: vi.fn() }] },
        ]}
        onClose={vi.fn()}
      />,
    );
    const menu = document.querySelector<HTMLElement>(".canvas-menu")!;
    const at = [menu.style.left, menu.style.top];
    small.mockReturnValue(new DOMRect(0, 0, 150, 100));
    fireEvent.click(screen.getByRole("menuitem", { name: "Flip" }));
    expect(screen.getByRole("menuitem", { name: "Horizontal" })).toBeTruthy();
    expect([menu.style.left, menu.style.top]).toEqual(at);
    expect(menu.style.minWidth).toBe("240px");
    small.mockRestore();
  });

  it("keeps canvas-context-menu.css comments balanced and defines fixed positioning for .canvas-menu (#489)", () => {
    const css = readFileSync(resolve(__dirname, "canvas-context-menu.css"), "utf8");
    const opens = css.match(/\/\*/g)?.length ?? 0;
    const closes = css.match(/\*\//g)?.length ?? 0;
    expect(opens).toBe(closes);
    const withoutComments = css.replace(/\/\*[\s\S]*?\*\//g, "");
    expect(withoutComments).toMatch(/\.canvas-menu\s*\{[^}]*position:\s*fixed/s);
  });

  it("stays visible via pointer fallback when selectionTarget fills the viewport (#489)", () => {
    const hugeFrame = document.createElement("div");
    vi.spyOn(hugeFrame, "getBoundingClientRect").mockReturnValue(
      new DOMRect(0, 0, window.innerWidth, window.innerHeight),
    );
    render(
      <CanvasContextMenu
        x={200}
        y={200}
        touch={false}
        selectionTarget={() => hugeFrame}
        label="Annotation"
        items={[{ label: "Copy format", icon: "copy", onSelect: vi.fn() }]}
        onClose={vi.fn()}
      />,
    );
    const menu = screen.getByRole("menu", { name: "Annotation" });
    expect(menu.style.visibility).toBe("visible");
  });

  it("keeps a mark's menu when the phone is turned, and closes the page's", () => {
    const mark = document.createElement("div");
    const turn = (onPhone: boolean, selectionTarget?: () => Element | null, touch = true) => {
      phone = onPhone;
      const onClose = vi.fn();
      render(
        <CanvasContextMenu
          x={200}
          y={200}
          touch={touch}
          selectionTarget={selectionTarget}
          label="Annotation"
          items={[{ label: "Copy format", icon: "copy", onSelect: vi.fn() }]}
          onClose={onClose}
        />,
      );
      fireEvent(window, new Event("resize"));
      cleanup();
      return onClose.mock.calls.length;
    };
    expect(turn(true, () => mark)).toBe(0);
    expect(turn(true)).toBe(1);
    // An iPad turns too; a computer's window that changes size shuts it.
    expect(turn(false, () => mark)).toBe(0);
    expect(turn(false, () => mark, false)).toBe(1);
  });
});
