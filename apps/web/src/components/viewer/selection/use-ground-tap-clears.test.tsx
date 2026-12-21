// @vitest-environment jsdom

import { cleanup, fireEvent, render } from "@testing-library/react";
import { useRef } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { addWalkthroughEventListener } from "@/lib/walkthrough-events";
import { useGroundTapClears } from "./use-ground-tap-clears";

function Viewer({ enabled = true }: { enabled?: boolean }) {
  const ref = useRef<HTMLDivElement | null>(null);
  useGroundTapClears({ viewportRef: ref, walkthroughId: "w1", enabled });
  return (
    <div ref={ref} data-testid="viewport">
      <div data-testid="ground" />
      <div data-page-key="f:0" data-testid="page" />
    </div>
  );
}

function picks() {
  const seen: string[][] = [];
  const stop = addWalkthroughEventListener("walkthrough.annotations.selection.changed", (event) => {
    seen.push(event.detail?.annotationIds ?? []);
  });
  return { seen, stop };
}

function tapOn(element: Element, { dx = 0, pointerType = "touch" } = {}) {
  fireEvent.pointerDown(element, { pointerId: 1, isPrimary: true, button: 0, pointerType, clientX: 10, clientY: 10 });
  fireEvent.pointerUp(element, { pointerId: 1, isPrimary: true, button: 0, pointerType, clientX: 10 + dx, clientY: 10 });
}

describe("a tap on the ground round the pages drops the pick", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("clears marks on a tap on the ground", () => {
    const { seen, stop } = picks();
    const view = render(<Viewer />);
    tapOn(view.getByTestId("ground"));
    expect(seen).toEqual([[]]);
    stop();
  });

  it("leaves the pick alone for a tap on a page, a drag, or when turned off", () => {
    const { seen, stop } = picks();
    const view = render(<Viewer />);
    tapOn(view.getByTestId("page"));
    tapOn(view.getByTestId("ground"), { dx: 40 });
    cleanup();
    const off = render(<Viewer enabled={false} />);
    tapOn(off.getByTestId("ground"));
    expect(seen).toEqual([]);
    stop();
  });
});
