// @vitest-environment jsdom
import { act, render } from "@testing-library/react";
import { useRef } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const glide = vi.hoisted(() => vi.fn(() => ({ cancel: vi.fn() })));
vi.mock("@/vendor/survey-viewer/src/utils/pageScrollGlide.js", () => ({ startPageGlide: glide }));
vi.mock("@/lib/phone-layout", () => ({ isPhoneLayout: () => phone }));
vi.mock("@/lib/keep-on-screen", async (load) => ({
  ...(await load<object>()),
  occludedViewerBounds: () => ({ left: 36, top: 80, right: 440, bottom: 860 }),
}));

import { bindSelectionToolbar } from "./clear-menu-placement";
import { usePickClearOfBars } from "./use-pick-clear-of-bars";

let phone = true;

function Viewer() {
  const ref = useRef<HTMLDivElement>(null);
  usePickClearOfBars(ref);
  return (
    <div ref={ref} data-testid="host">
      <div data-mobile-pdf-surface="true">
        <div data-page-key="a:0"><i data-testid="ground" /></div>
      </div>
    </div>
  );
}

/** Picks a mark whose frame is at `top`, as the viewer draws one, with its bar. */
function pick(top: number, id = "m1") {
  const page = document.querySelector("[data-page-key]")!;
  page.querySelector("[data-stroke-selection]")?.remove();
  const group = document.createElement("div");
  group.setAttribute("data-stroke-selection", id);
  const frame = document.createElement("b");
  frame.getBoundingClientRect = () => new DOMRect(200, top, 80, 60);
  group.append(frame);
  page.append(group);
  const bar = document.createElement("div");
  bar.setAttribute("data-selection-quick-bar", "");
  Object.defineProperty(bar, "offsetHeight", { value: 44 });
  document.body.append(bar);
  bindSelectionToolbar(bar, frame);
}
const press = (type: string) => document.querySelector("[data-testid=ground]")!.dispatchEvent(new PointerEvent(type, { bubbles: true, isPrimary: true }));

describe("a mark picked on a phone glides out from under the bars (KAL-1065)", () => {
  beforeEach(() => { vi.useFakeTimers(); phone = true; glide.mockClear(); render(<Viewer />); });
  afterEach(() => { vi.useRealTimers(); document.querySelectorAll("[data-selection-quick-bar]").forEach((bar) => bar.remove()); });
  const tapThatPicks = (top: number, id?: string) => {
    press("pointerdown");
    pick(top, id);
    press("pointerup");
    act(() => { vi.advanceTimersByTime(400); });
  };

  it("scrolls by just what it takes", () => {
    tapThatPicks(790);
    // The bar's top is 860 - 10 - 44 = 806; the mark's foot is 850, and 6 clear of the bar.
    expect(glide).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ to: 50 }));
  });
  it("stays put when the mark is clear already, and on a computer", () => {
    tapThatPicks(400);
    phone = false;
    tapThatPicks(790, "m2");
    expect(glide).not.toHaveBeenCalled();
  });
  it("moves once per pick: a drag of the picked mark leaves the page alone", () => {
    tapThatPicks(400);
    tapThatPicks(790);
    expect(glide).not.toHaveBeenCalled();
  });
  it("a second press calls it off", () => {
    press("pointerdown");
    pick(790);
    press("pointerup");
    act(() => { vi.advanceTimersByTime(200); });
    press("pointerdown");
    act(() => { vi.advanceTimersByTime(400); });
    expect(glide).not.toHaveBeenCalled();
  });
});
