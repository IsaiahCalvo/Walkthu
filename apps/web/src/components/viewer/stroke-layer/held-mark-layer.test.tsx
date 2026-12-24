// @vitest-environment jsdom

import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { armLibraryItem } from "@/vendor/survey-viewer/src/markLibrary/markLibraryPlacement.js";
import { dropHeldMark } from "./held-mark";
import { HeldMarkLayer } from "./held-mark-layer";

const saved = {
  id: "item-1",
  library: "personal",
  payload: { version: 1, items: [], pageWidth: 612, pageHeight: 792, extent: { left: 0, top: 0, width: 90, height: 30 } },
};

afterEach(() => {
  dropHeldMark();
  cleanup();
});

it("sets a saved item down with one press, and that press's click never reaches the page", () => {
  const place = vi.fn();
  const pageClick = vi.fn();
  const pageLift = vi.fn();
  const { getByTestId } = render(
    <div data-page-key="p" data-testid="page" onClick={pageClick} onPointerUp={pageLift}>
      <HeldMarkLayer sizeAt={() => ({ width: 90, height: 30, angle: 0 })} place={place} onLetGo={vi.fn()} />
    </div>,
  );
  const page = getByTestId("page");
  armLibraryItem(saved);
  // The layer hears of the item on its next render.
  return vi.waitFor(() => {
    fireEvent.pointerMove(page, { clientX: 40, clientY: 40 });
    expect(document.querySelector("[data-held-mark]")).not.toBeNull();
  }).then(() => {
    fireEvent.pointerDown(page, { button: 0, clientX: 40, clientY: 40 });
    expect(place).toHaveBeenCalledWith({ kind: "library", item: saved }, 40, 40);
    fireEvent.pointerUp(page, { button: 0, clientX: 40, clientY: 40 });
    fireEvent.click(page, { clientX: 40, clientY: 40 });
    expect(pageLift).not.toHaveBeenCalled();
    expect(pageClick).not.toHaveBeenCalled();
    // One press, one item; the next press is the page's own.
    fireEvent.pointerDown(page, { button: 0, clientX: 60, clientY: 60 });
    fireEvent.pointerUp(page, { button: 0, clientX: 60, clientY: 60 });
    fireEvent.click(page, { clientX: 60, clientY: 60 });
    expect(place).toHaveBeenCalledTimes(1);
    expect(pageLift).toHaveBeenCalledTimes(1);
    expect(pageClick).toHaveBeenCalledTimes(1);
  });
});
