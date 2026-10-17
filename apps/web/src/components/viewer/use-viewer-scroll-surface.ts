"use client";

import { useEffect, useMemo, type RefObject } from "react";
import { clampTransform, type ViewerTransform } from "./viewer-transform";

export type ViewerTransformStore = {
  subscribe: (listener: () => void) => () => void;
};

type Options = {
  viewportRef: RefObject<HTMLElement | null>;
  layerNaturalRef: RefObject<{ w: number; h: number }>;
  transformRef: RefObject<ViewerTransform>;
  transformStore: ViewerTransformStore;
  applyLiveTransform: (next: ViewerTransform) => void;
  notifyViewerInteraction: () => void;
};

// Survey's shuttle reads/writes native scroll offsets. Keep that interface at
// the boundary; the host continues to own one transform for every page layer.
export function createViewerScrollSurface(options: Omit<Options, "transformStore">) {
  const events = new EventTarget();
  const { viewportRef, layerNaturalRef, transformRef } = options;
  const setScroll = (axis: "tx" | "ty", offset: number) => {
    if (!Number.isFinite(offset)) return;
    const viewport = viewportRef.current;
    if (!viewport) return;
    options.notifyViewerInteraction();
    options.applyLiveTransform(clampTransform(
      { ...transformRef.current, [axis]: -offset },
      viewport.clientWidth, viewport.clientHeight,
      layerNaturalRef.current.w, layerNaturalRef.current.h,
    ));
  };
  return {
    get clientWidth() { return viewportRef.current?.clientWidth ?? 0; },
    get clientHeight() { return viewportRef.current?.clientHeight ?? 0; },
    get scrollWidth() { return Math.max(this.clientWidth, layerNaturalRef.current.w * transformRef.current.scale); },
    get scrollHeight() { return Math.max(this.clientHeight, layerNaturalRef.current.h * transformRef.current.scale); },
    get scrollLeft() { return Math.max(0, -transformRef.current.tx); },
    set scrollLeft(offset: number) { setScroll("tx", offset); },
    get scrollTop() { return Math.max(0, -transformRef.current.ty); },
    set scrollTop(offset: number) { setScroll("ty", offset); },
    addEventListener(type: string, listener: EventListener, settings?: AddEventListenerOptions) {
      (type === "scroll" ? events : viewportRef.current)?.addEventListener(type, listener, settings);
    },
    removeEventListener(type: string, listener: EventListener) {
      (type === "scroll" ? events : viewportRef.current)?.removeEventListener(type, listener);
    },
    dispatchEvent(event: Event) { return viewportRef.current?.dispatchEvent(event) ?? false; },
    notify() { events.dispatchEvent(new Event("scroll")); },
  };
}

export type ViewerScrollSurface = ReturnType<typeof createViewerScrollSurface>;

export function useViewerScrollSurface({ transformStore, ...options }: Options) {
  const { viewportRef, layerNaturalRef, transformRef, applyLiveTransform, notifyViewerInteraction } = options;
  const scrollerRef = useMemo(() => ({ current: createViewerScrollSurface({
    viewportRef, layerNaturalRef, transformRef, applyLiveTransform, notifyViewerInteraction,
  }) }), [viewportRef, layerNaturalRef, transformRef, applyLiveTransform, notifyViewerInteraction]);
  useEffect(() => transformStore.subscribe(scrollerRef.current.notify), [transformStore, scrollerRef]);
  return scrollerRef;
}
