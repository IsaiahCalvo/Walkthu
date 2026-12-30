// @vitest-environment jsdom
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WalkthroughThumbnail } from "./walkthrough-thumbnail";

// KAL-982: each floor picture on Home is one call to the database, and Chrome
// fetched 47 of 50 at once. A picture's address now waits for its row.
type Seen = { callback: IntersectionObserverCallback; options?: IntersectionObserverInit; stopped: boolean };
let observers: Seen[] = [];

beforeEach(() => {
  observers = [];
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      seen: Seen;
      constructor(callback: IntersectionObserverCallback, options?: IntersectionObserverInit) {
        this.seen = { callback, options, stopped: false };
        observers.push(this.seen);
      }
      observe() {}
      disconnect() {
        this.seen.stopped = true;
      }
    },
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const thumbnail = {
  signedUrl: "https://example.test/floor.png",
  format: "png",
  originalFilename: "floor.png",
  width: 1200,
  height: 800,
};
const report = (seen: Seen, isIntersecting: boolean) =>
  act(() => seen.callback([{ isIntersecting } as IntersectionObserverEntry], {} as IntersectionObserver));

describe("KAL-982 Home fetches a floor picture when its row is near the screen", () => {
  it("asks for nothing until then, and keeps the picture once it has it", () => {
    const { container } = render(
      <WalkthroughThumbnail walkthroughId="walk-982" thumbnail={thumbnail} variant="row" />,
    );
    const img = container.querySelector("img")!;
    expect(img.hasAttribute("src")).toBe(false);
    expect(img.getAttribute("alt")).toBe("");

    report(observers[0]!, false);
    expect(img.hasAttribute("src")).toBe(false);

    report(observers[0]!, true);
    expect(img.getAttribute("src")).toBe(thumbnail.signedUrl);
    // The row's name says what it is: the picture itself has no words.
    expect(img.getAttribute("alt")).toBe("");
    expect(observers[0]!.stopped).toBe(true);
  });

  it("counts the 320px from the box the list scrolls in", () => {
    const { container } = render(
      <div style={{ overflowY: "auto" }} data-testid="list">
        <WalkthroughThumbnail walkthroughId="walk-982" thumbnail={thumbnail} variant="row" />
      </div>,
    );
    expect(observers[0]!.options?.root).toBe(container.firstElementChild);
    expect(observers[0]!.options?.rootMargin).toBe("320px 0px");
  });

  it("asks for the list's scroll box once for all the rows of one draw", () => {
    const asked = vi.spyOn(window, "getComputedStyle");
    const row = (id: string) => (
      <div data-home-row="" key={id}>
        <WalkthroughThumbnail walkthroughId={id} thumbnail={thumbnail} variant="row" />
      </div>
    );
    const { container } = render(
      <div style={{ overflowY: "auto" }}>
        <div>{["a", "b", "c", "d"].map(row)}</div>
      </div>,
    );
    expect(observers).toHaveLength(4);
    for (const seen of observers) expect(seen.options?.root).toBe(container.firstElementChild);
    expect(asked).toHaveBeenCalledTimes(2);
    asked.mockRestore();
  });

  it("loads the Preview pane's picture at once", () => {
    const { container } = render(
      <WalkthroughThumbnail walkthroughId="walk-982" thumbnail={thumbnail} variant="preview" priority />,
    );
    expect(container.querySelector("img")!.getAttribute("src")).toBe(thumbnail.signedUrl);
  });
});
