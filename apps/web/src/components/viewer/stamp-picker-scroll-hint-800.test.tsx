// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { AnnotationToolDock } from "./annotation-tool-dock";
import { REVIEW_STAMP_PRESETS } from "./stroke-layer/stamp-tool";

// #800: the stamp picker is taller than its popover, and with no painted
// scrollbar the last review stamps (REJECTED ... AS-BUILT) gave no sign of
// being there.
afterEach(cleanup);

function withListSize(sizes: { clientHeight: number; scrollHeight: number }, run: () => void) {
  const proto = HTMLElement.prototype;
  const client = Object.getOwnPropertyDescriptor(proto, "clientHeight");
  const scroll = Object.getOwnPropertyDescriptor(proto, "scrollHeight");
  Object.defineProperty(proto, "clientHeight", { configurable: true, get: () => sizes.clientHeight });
  Object.defineProperty(proto, "scrollHeight", { configurable: true, get: () => sizes.scrollHeight });
  try {
    run();
  } finally {
    if (client) Object.defineProperty(proto, "clientHeight", client);
    if (scroll) Object.defineProperty(proto, "scrollHeight", scroll);
  }
}

describe("the stamp picker shows where more stamps are", () => {
  it("fades the bottom while stamps are below, and the top once scrolled", () => {
    withListSize({ clientHeight: 400, scrollHeight: 900 }, () => {
      render(<AnnotationToolDock activeTool="stamp" />);
      fireEvent.click(screen.getByTestId("stamp-picker-button"));
      const list = screen.getByTestId("stamp-picker-list");
      expect(list.querySelector(`[data-review-stamp-preset="${REVIEW_STAMP_PRESETS.at(-1)}"]`)).toBeTruthy();
      expect(screen.getByTestId("stamp-picker-more-below").dataset.shown).toBe("true");
      expect(screen.getByTestId("stamp-picker-more-above").dataset.shown).toBe("false");
      act(() => {
        list.scrollTop = 500;
        fireEvent.scroll(list);
      });
      expect(screen.getByTestId("stamp-picker-more-below").dataset.shown).toBe("false");
      expect(screen.getByTestId("stamp-picker-more-above").dataset.shown).toBe("true");
    });
  });

  it("shows no fade when every stamp fits", () => {
    withListSize({ clientHeight: 900, scrollHeight: 900 }, () => {
      render(<AnnotationToolDock activeTool="stamp" />);
      fireEvent.click(screen.getByTestId("stamp-picker-button"));
      expect(screen.getByTestId("stamp-picker-more-below").dataset.shown).toBe("false");
      expect(screen.getByTestId("stamp-picker-more-above").dataset.shown).toBe("false");
    });
  });

  it("keeps the list to the screen's height so it scrolls instead of running off", () => {
    render(<AnnotationToolDock activeTool="stamp" />);
    fireEvent.click(screen.getByTestId("stamp-picker-button"));
    expect(screen.getByTestId("stamp-picker-list").className).toContain("max-h-[70vh]");
    expect(screen.getByTestId("stamp-picker-list").className).toContain("overflow-y-auto");
  });
});
