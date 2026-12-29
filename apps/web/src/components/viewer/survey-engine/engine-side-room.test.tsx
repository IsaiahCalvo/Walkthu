// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { getViewerSideOccluders } from "@/vendor/survey-viewer/src/utils/viewerSideOverlay.js";
import { setLeftPanelRoom } from "../left-panel-room";
import { EngineSideRoom } from "./engine-side-room";

// jsdom lays nothing out: each box is as wide as the variable its rail writes.
beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockImplementation(function (this: HTMLElement) {
    const scope = this.closest<HTMLElement>("[data-viewer-scope]");
    const px = (name: string, fallback: number) => Number.parseFloat(scope?.style.getPropertyValue(name) || String(fallback));
    if (this.dataset.testid === "engine-left-room") return Number.parseFloat(this.style.getPropertyValue("--left-panel-width") || "0");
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

const setLeft = async (width: string) => {
  await act(async () => setLeftPanelRoom(document.querySelector<HTMLElement>("[data-viewer-scope]")!, width));
};

it("takes the room of a panel that was open before it came", () => {
  render(
    <div data-viewer-scope="" data-left-panel-room="320px">
      <div data-testid="engine">
        <EngineSideRoom />
      </div>
    </div>,
  );
  const left = screen.getByTestId("engine-left-room");
  // The engine's own box runs on under the panel by as much.
  expect(screen.getByTestId("engine").style.getPropertyValue("--left-panel-width")).toBe("320px");
  expect(left.getAttribute("data-viewer-occluder")).toBe("side");
  // It was there from the start: nothing slides.
  expect((left.firstElementChild as HTMLElement).dataset.panelSlide).toBeUndefined();
});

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

  await setLeft("320px");
  expect(left.getAttribute("data-viewer-occluder")).toBe("side");
  expect((left.firstElementChild as HTMLElement).dataset.panelSlide).toBe("left-in");
  expect(right.hasAttribute("data-viewer-occluder")).toBe(false);

  await set("--pin-sidebar-width", "380px");
  expect(right.getAttribute("data-viewer-occluder")).toBe("side");
  expect(right.dataset.panelSlide).toBe("right-in");

  await setLeft("");
  expect(left.hasAttribute("data-viewer-occluder")).toBe(false);
  expect((left.firstElementChild as HTMLElement).dataset.panelSlide).toBe("left-out");

  view.unmount();
  expect(getViewerSideOccluders()).toEqual([]);
});
