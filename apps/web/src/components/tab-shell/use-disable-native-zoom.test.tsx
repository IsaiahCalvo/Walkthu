// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { useDisableNativeZoom } from "./use-disable-native-zoom";

function ZoomHarness() {
  useDisableNativeZoom();
  return <>
    <div data-testid="pdf-canvas" />
    <section data-notes-document="walkthrough-notes">
      <div data-testid="notes-canvas" tabIndex={0} />
    </section>
    <dialog data-testid="notes-dialog" data-notes-shortcut-scope />
    <div data-notes-shortcut-scope><button data-testid="notes-popover">Color</button></div>
  </>;
}

function zoomEvents() {
  return [
    new WheelEvent("wheel", { ctrlKey: true, deltaY: -10, bubbles: true, cancelable: true }),
    new WheelEvent("wheel", { metaKey: true, deltaY: -10, bubbles: true, cancelable: true }),
    new KeyboardEvent("keydown", { key: "+", ctrlKey: true, bubbles: true, cancelable: true }),
    new KeyboardEvent("keydown", { key: "0", metaKey: true, bubbles: true, cancelable: true }),
    ...["gesturestart", "gesturechange", "gestureend"].map((type) => new Event(type, { bubbles: true, cancelable: true })),
  ];
}

describe("useDisableNativeZoom", () => {
  afterEach(cleanup);

  it("preserves native zoom suppression for the PDF viewer", () => {
    render(<ZoomHarness />);
    const pdf = screen.getByTestId("pdf-canvas");
    for (const event of zoomEvents()) {
      pdf.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(true);
    }
    const scroll = new WheelEvent("wheel", { bubbles: true, cancelable: true, deltaY: 20 });
    pdf.dispatchEvent(scroll);
    expect(scroll.defaultPrevented).toBe(false);
  });

  it("delivers zoom events to Notes before suppressing the browser zoom default", () => {
    render(<ZoomHarness />);
    for (const testId of ["notes-canvas", "notes-dialog", "notes-popover"]) {
      const target = screen.getByTestId(testId);
      const received: boolean[] = [];
      for (const type of ["wheel", "keydown", "gesturestart", "gesturechange", "gestureend"]) {
        target.addEventListener(type, (event) => { received.push(event.defaultPrevented); });
      }
      for (const event of zoomEvents()) {
        target.dispatchEvent(event);
        expect(event.defaultPrevented).toBe(true);
      }
      expect(received).toEqual(zoomEvents().map(() => false));
    }
  });

  it("removes global zoom listeners on unmount", () => {
    const { unmount } = render(<ZoomHarness />);
    unmount();
    for (const event of zoomEvents()) {
      window.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(false);
    }
  });

  it("blocks page pinch without blocking single-finger scroll or canvas touch handlers", () => {
    const { unmount } = render(<ZoomHarness />);
    const canvas = screen.getByTestId("notes-canvas");
    const received: number[] = [];
    canvas.addEventListener("touchmove", event => received.push((event as TouchEvent).touches.length));
    const touch = (type: string, count: number) => {
      const event = new Event(type, { bubbles: true, cancelable: true });
      Object.defineProperty(event, "touches", { value: Array.from({ length: count }, (_, identifier) => ({ identifier })) });
      canvas.dispatchEvent(event);
      return event;
    };
    expect(touch("touchstart", 2).defaultPrevented).toBe(true);
    expect(touch("touchmove", 2).defaultPrevented).toBe(true);
    expect(touch("touchmove", 1).defaultPrevented).toBe(false);
    expect(received).toEqual([2, 1]);
    unmount();
    const event = new Event("touchmove", { cancelable: true });
    Object.defineProperty(event, "touches", { value: [{}, {}] });
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
  });
});
