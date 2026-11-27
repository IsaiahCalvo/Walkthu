// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CanvasContextMenu } from "./canvas-context-menu";

afterEach(() => {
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
});
