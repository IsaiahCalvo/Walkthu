// @vitest-environment jsdom

import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { createViewerScrollSurface } from "../use-viewer-scroll-surface";
import { SurveyViewportScrollbars } from "./survey-viewport-scrollbars";

afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });

it("releases a shuttle when its viewer becomes inactive and does not resume the old drag", () => {
  vi.useFakeTimers();
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  const viewport = document.createElement("div"), content = document.createElement("div");
  Object.defineProperties(viewport, { clientWidth: { value: 800 }, clientHeight: { value: 600 } });
  const viewportRef = { current: viewport }, contentRef = { current: content };
  const transformRef = { current: { tx: 0, ty: 0, scale: 1 } };
  const apply = vi.fn();
  const scrollerRef = { current: createViewerScrollSurface({
    viewportRef, transformRef, layerNaturalRef: { current: { w: 1000, h: 3000 } },
    applyLiveTransform: apply, notifyViewerInteraction: vi.fn(),
  }) };
  const props = { viewportRef, contentRef, scrollerRef };
  const { container, rerender } = render(<SurveyViewportScrollbars {...props} />);
  act(() => scrollerRef.current.notify());
  const thumb = container.querySelector('[aria-label="Scrollbar shuttle"]')!;
  fireEvent(thumb, new MouseEvent("pointerdown", { bubbles: true, clientY: 40 }));
  expect(document.documentElement.style.cursor).toBe("grabbing");
  rerender(<SurveyViewportScrollbars {...props} disabled />);
  expect(document.documentElement.style.cursor).toBe("");
  fireEvent(window, new MouseEvent("pointermove", { clientY: 250 }));
  expect(apply).not.toHaveBeenCalled();
  rerender(<SurveyViewportScrollbars {...props} />);
  expect((container.querySelector('[aria-label="Scrollbar shuttle"]') as HTMLElement).style.cursor).toBe("grab");
  expect((container.querySelector('[aria-label="Scrollbar shuttle"]') as HTMLElement).style.pointerEvents).toBe("none");
  act(() => {
    transformRef.current = { tx: 0, ty: -300, scale: 1 };
    scrollerRef.current.notify();
    vi.advanceTimersByTime(20);
  });
  expect(parseFloat((container.querySelector('[aria-label="Scrollbar shuttle"]') as HTMLElement).style.top)).toBeGreaterThan(6);
});
