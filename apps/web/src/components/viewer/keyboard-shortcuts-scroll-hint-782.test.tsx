// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { KeyboardShortcutsSheet } from "./keyboard-shortcuts-sheet";
import { scrollEdges } from "./scroll-more-hint";

// #782: the list is taller than its card and Walkthru paints no scrollbars,
// so the cut-off last row gave no sign that Edit, Selecting and View follow.
describe("scrollEdges", () => {
  it("says more is below at the top of a long list", () => {
    expect(scrollEdges({ scrollTop: 0, clientHeight: 500, scrollHeight: 1850 })).toEqual({ above: false, below: true });
  });

  it("says more is above and below part way down", () => {
    expect(scrollEdges({ scrollTop: 400, clientHeight: 500, scrollHeight: 1850 })).toEqual({ above: true, below: true });
  });

  it("says nothing more below at the end, with a point of rounding slack", () => {
    expect(scrollEdges({ scrollTop: 1349.5, clientHeight: 500, scrollHeight: 1850 })).toEqual({ above: true, below: false });
  });

  it("says nothing when the list fits", () => {
    expect(scrollEdges({ scrollTop: 0, clientHeight: 500, scrollHeight: 500 })).toEqual({ above: false, below: false });
  });
});

function sizeList(list: HTMLElement, sizes: { clientHeight: number; scrollHeight: number }) {
  Object.defineProperty(list, "clientHeight", { configurable: true, value: sizes.clientHeight });
  Object.defineProperty(list, "scrollHeight", { configurable: true, value: sizes.scrollHeight });
}

describe("the keyboard shortcuts list shows where more rows are", () => {
  afterEach(cleanup);

  it("fades the bottom while rows are below, and the top once scrolled", () => {
    const sizes = { clientHeight: 500, scrollHeight: 1850 };
    const proto = HTMLElement.prototype;
    const client = Object.getOwnPropertyDescriptor(proto, "clientHeight");
    const scroll = Object.getOwnPropertyDescriptor(proto, "scrollHeight");
    Object.defineProperty(proto, "clientHeight", { configurable: true, get: () => sizes.clientHeight });
    Object.defineProperty(proto, "scrollHeight", { configurable: true, get: () => sizes.scrollHeight });
    try {
      render(<KeyboardShortcutsSheet />);
      act(() => {
        fireEvent.keyDown(window, { key: "?" });
      });
      const below = screen.getByTestId("keyboard-shortcuts-more-below");
      const above = screen.getByTestId("keyboard-shortcuts-more-above");
      expect(below.dataset.shown).toBe("true");
      expect(above.dataset.shown).toBe("false");

      const list = below.previousElementSibling as HTMLElement;
      act(() => {
        list.scrollTop = 1350;
        fireEvent.scroll(list);
      });
      expect(below.dataset.shown).toBe("false");
      expect(above.dataset.shown).toBe("true");
    } finally {
      if (client) Object.defineProperty(proto, "clientHeight", client);
      if (scroll) Object.defineProperty(proto, "scrollHeight", scroll);
    }
  });

  it("shows no fade when every row fits", () => {
    render(<KeyboardShortcutsSheet />);
    act(() => {
      fireEvent.keyDown(window, { key: "?" });
    });
    const list = screen.getByTestId("keyboard-shortcuts-more-below").previousElementSibling as HTMLElement;
    sizeList(list, { clientHeight: 500, scrollHeight: 500 });
    act(() => {
      fireEvent.scroll(list);
    });
    expect(screen.getByTestId("keyboard-shortcuts-more-below").dataset.shown).toBe("false");
    expect(screen.getByTestId("keyboard-shortcuts-more-above").dataset.shown).toBe("false");
  });
});
