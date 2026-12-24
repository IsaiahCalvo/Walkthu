// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { getViewerSideOccluders } from "@/vendor/survey-viewer/src/utils/viewerSideOverlay.js";
import { EngineSideRoom } from "./engine-side-room";

// jsdom lays nothing out: each box is as wide as the variable its rail writes.
beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockImplementation(function (this: HTMLElement) {
    const scope = this.closest<HTMLElement>("[data-viewer-scope]");
    const px = (name: string, fallback: number) => Number.parseFloat(scope?.style.getPropertyValue(name) || String(fallback));
    if (this.dataset.testid === "engine-left-room") return px("--left-panel-width", 0);
    if (this.dataset.testid === "engine-right-room") return px("--notes-rail-width", 48) + px("--pin-sidebar-width", 0) - 48;
    return 0;
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const set = async (name: string, value: string) => {
  const scope = document.querySelector<HTMLElement>("[data-viewer-scope]")!;
  await act(async () => {
    if (value) scope.style.setProperty(name, value);
    else scope.style.removeProperty(name);
  });
};

it("stands where the open panels are, and tells Survey's engine as they open and shut", async () => {
  const view = render(
    <div data-viewer-scope="">
      <EngineSideRoom />
    </div>,
  );
  const left = screen.getByTestId("engine-left-room");
  const right = screen.getByTestId("engine-right-room");
  expect(getViewerSideOccluders()).toEqual(expect.arrayContaining([left, right]));
  // Shut from the start: nothing slides, nothing covers.
  expect(left.hasAttribute("data-viewer-occluder")).toBe(false);
  expect(right.hasAttribute("data-viewer-occluder")).toBe(false);

  await set("--left-panel-width", "320px");
  expect(left.getAttribute("data-viewer-occluder")).toBe("side");
  expect((left.firstElementChild as HTMLElement).dataset.panelSlide).toBe("left-in");
  expect(right.hasAttribute("data-viewer-occluder")).toBe(false);

  await set("--pin-sidebar-width", "380px");
  expect(right.getAttribute("data-viewer-occluder")).toBe("side");
  expect(right.dataset.panelSlide).toBe("right-in");

  await set("--left-panel-width", "");
  expect(left.hasAttribute("data-viewer-occluder")).toBe(false);
  expect((left.firstElementChild as HTMLElement).dataset.panelSlide).toBe("left-out");

  view.unmount();
  expect(getViewerSideOccluders()).toEqual([]);
});
