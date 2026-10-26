// @vitest-environment jsdom

import { act, cleanup, render, screen } from "@testing-library/react";
import { useRef } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FloorRecord } from "@/lib/walkthroughs";
import {
  chooseActivePageKey,
  useActivePageObserver,
} from "./use-active-page-observer";

type ObserverCallback = ConstructorParameters<typeof IntersectionObserver>[0];

let observerCallback: ObserverCallback | null = null;
let observe: ReturnType<typeof vi.fn>;
let disconnect: ReturnType<typeof vi.fn>;

function floor(id: string): FloorRecord {
  return {
    id,
    name: id,
    level_index: 0,
    active_asset_id: null,
    floor_assets: [],
  };
}

function entry(
  target: Element,
  isIntersecting: boolean,
  intersectionRatio: number,
  top: number,
): IntersectionObserverEntry {
  return {
    target,
    isIntersecting,
    intersectionRatio,
    boundingClientRect: { top } as DOMRectReadOnly,
  } as IntersectionObserverEntry;
}

function ActivePageHarness({ isEmpty = false, suspendedRef }: { isEmpty?: boolean; suspendedRef?: {current:boolean} }) {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const zoomLayerRef = useRef<HTMLDivElement | null>(null);
  const { activePageKey } = useActivePageObserver({
    initialActivePageKey: "initial",
    suspendedRef,
    isEmpty,
    pdfPageCounts: { "floor-1": 2 },
    floors: [floor("floor-1")],
    viewportRef,
    zoomLayerRef,
  });

  return (
    <div>
      <span data-testid="active-page">{activePageKey ?? "none"}</span>
      <div ref={viewportRef}>
        <div ref={zoomLayerRef}>
          <div data-testid="page-a" data-page-key="floor-1:0" />
          <div data-testid="page-b" data-page-key="floor-1:1" />
        </div>
      </div>
    </div>
  );
}

describe("useActivePageObserver", () => {
  beforeEach(() => {
    observerCallback = null;
    observe = vi.fn();
    disconnect = vi.fn();
    vi.stubGlobal(
      "IntersectionObserver",
      vi.fn(function IntersectionObserverMock(callback: ObserverCallback) {
        observerCallback = callback;
        return {
          observe,
          disconnect,
          unobserve: vi.fn(),
          takeRecords: vi.fn(() => []),
        };
      }),
    );
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("chooses the highest ratio with top-position tie-break", () => {
    expect(
      chooseActivePageKey([
        { key: "low", ratio: 0.25, top: 0 },
        { key: "winner", ratio: 0.5, top: 100 },
        { key: "tie-top", ratio: 0.5, top: 20 },
      ]),
    ).toBe("tie-top");
  });

  it("keeps the current page when fully visible mixed pages tie, as Source does", () => {
    expect(chooseActivePageKey([
      {key:"portrait",ratio:1,top:100},
      {key:"landscape",ratio:1,top:400},
    ], "landscape")).toBe("landscape");
    render(<ActivePageHarness />);
    const a=screen.getByTestId("page-a"),b=screen.getByTestId("page-b");
    act(()=>observerCallback?.([entry(a,true,.5,100),entry(b,true,1,400)],{} as IntersectionObserver));
    expect(screen.getByTestId("active-page").textContent).toBe("floor-1:1");
    act(()=>observerCallback?.([entry(a,true,1,100),entry(b,true,1,400)],{} as IntersectionObserver));
    expect(screen.getByTestId("active-page").textContent).toBe("floor-1:1");
  });

  it("observes page nodes and updates the active key", () => {
    const { unmount } = render(<ActivePageHarness />);
    const pageA = screen.getByTestId("page-a");
    const pageB = screen.getByTestId("page-b");

    expect(observe).toHaveBeenCalledTimes(2);
    act(() => {
      observerCallback?.(
        [entry(pageA, true, 0.5, 80), entry(pageB, true, 0.75, 120)],
        {} as IntersectionObserver,
      );
    });
    expect(screen.getByTestId("active-page").textContent).toBe("floor-1:1");

    act(() => {
      observerCallback?.(
        [entry(pageB, false, 0, 120), entry(pageA, true, 0.25, 80)],
        {} as IntersectionObserver,
      );
    });
    expect(screen.getByTestId("active-page").textContent).toBe("floor-1:0");

    unmount();
    expect(disconnect).toHaveBeenCalled();
  });

  it("drops observer records from a page view swap before accepting new geometry",()=>{
    const suspendedRef={current:true};render(<ActivePageHarness suspendedRef={suspendedRef}/>);
    act(()=>observerCallback?.([entry(screen.getByTestId("page-b"),true,1,0)],{} as IntersectionObserver));
    expect(screen.getByTestId("active-page").textContent).toBe("initial");
    suspendedRef.current=false;
    act(()=>observerCallback?.([entry(screen.getByTestId("page-a"),true,.5,20)],{} as IntersectionObserver));
    expect(screen.getByTestId("active-page").textContent).toBe("floor-1:0");
  });

  it("ignores records queued by an observer whose page layout was replaced",()=>{
    const {rerender}=render(<ActivePageHarness/>);const old=observerCallback;
    rerender(<ActivePageHarness/>);
    act(()=>old?.([entry(screen.getByTestId("page-b"),true,1,0)],{} as IntersectionObserver));
    expect(screen.getByTestId("active-page").textContent).toBe("initial");
  });

  it("does not create an observer for empty viewers", () => {
    render(<ActivePageHarness isEmpty />);

    expect(IntersectionObserver).not.toHaveBeenCalled();
    expect(screen.getByTestId("active-page").textContent).toBe("initial");
  });
});
