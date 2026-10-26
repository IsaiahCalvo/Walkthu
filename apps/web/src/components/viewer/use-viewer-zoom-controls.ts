"use client";
import {clampPublicNavigation} from "./viewer-navigation-frame";
import {fromSurveyZoom} from "./viewer-zoom-units";
import { viewerSideInsets, viewerTopInset, clampViewerTransform } from "./viewer-side-room";

import {
  useCallback,
  useEffect,
  useEffectEvent,
  useRef,
  type Dispatch,
  type MutableRefObject,
  type RefObject,
  type SetStateAction,
} from "react";
import { recordViewerPerfEvent } from "./viewer-perf-telemetry";
import type { ZoomMode } from "./zoom-controls";
import {
  MIN_SCALE,
  clamp,
  type ViewerTransform,
} from "./viewer-transform";
import { viewerMaximumScale, viewerMinimumScale } from "./viewer-scale-limits";
import { measureViewerPages, fitPageTransform } from "./viewer-fit";
import { shouldIgnoreViewerHotkeyTarget } from "./viewer-hotkeys";

type ViewerSize = {
  w: number;
  h: number;
};

type ViewerZoomPerfSample = {
  lastAt: number;
  lastScale: number;
};

type UseViewerZoomControlsArgs = {
  viewportRef: RefObject<HTMLDivElement | null>;
  transformRef: MutableRefObject<ViewerTransform>;
  layerNaturalRef: MutableRefObject<ViewerSize>;
  zoomPerfRef: MutableRefObject<ViewerZoomPerfSample>;
  applyLiveTransform: (next: ViewerTransform) => void;
  setZoomMode: Dispatch<SetStateAction<ZoomMode>>;
  notifyViewerInteraction: () => void;
  debugLogs?: boolean;
  activePageKey?: string | null;
  animateToTransform?: (next: ViewerTransform, mode?: "tween" | "chase") => void;
  zoomTargetRef?: MutableRefObject<ViewerTransform | null>;
  isActive?: boolean;
  cameraHeldRef?:RefObject<boolean>;
  explicitFitPageRef?:MutableRefObject<string|null>;
  zoomMode?: ZoomMode;
};

function roundMetric(value: number): number {
  return Math.round(value * 100) / 100;
}

export function useViewerZoomControls({
  viewportRef,
  transformRef,
  layerNaturalRef,
  zoomPerfRef,
  applyLiveTransform,
  setZoomMode,
  notifyViewerInteraction,
  debugLogs = false,
  activePageKey,
  animateToTransform,
  zoomTargetRef,
  isActive = true,
  cameraHeldRef,
  explicitFitPageRef,
  zoomMode = "custom",
}: UseViewerZoomControlsArgs) {
  const lastFit = useRef<{ key: string; mode: Exclude<ZoomMode, "custom">; width: number; height: number; left:number; right:number;top:number } | null>(null);
  const applyZoomButton = useCallback(
    (computeNext: (oldScale: number) => number) => {
      const viewport = viewportRef.current;
      if (!viewport||cameraHeldRef?.current||!isActive) return;
      const cw = viewport.clientWidth;
      const ch = viewport.clientHeight;
      const room = viewerSideInsets(viewport);
      const cx = room.left + (cw-room.left-room.right) / 2;
      const cy = ch / 2;

      const prev = transformRef.current;
      const minimum = viewerMinimumScale(viewport, layerNaturalRef.current);
      const newScale = clamp(
        computeNext(zoomTargetRef?.current?.scale ?? prev.scale),
        Math.max(MIN_SCALE, minimum),
        viewerMaximumScale(),
      );
      if (newScale === prev.scale) return;
      const docX = (cx - prev.tx) / prev.scale;
      const docY = (cy - prev.ty) / prev.scale;
      const raw = {
        tx: cx - docX * newScale,
        ty: cy - docY * newScale,
        scale: newScale,
      };
      const lw = layerNaturalRef.current.w;
      const lh = layerNaturalRef.current.h;
      const next = clampViewerTransform(raw, viewport, {w:lw,h:lh});
      if (
        debugLogs &&
        (next.tx !== raw.tx || next.ty !== raw.ty)
      ) {
        console.log("[pan:clamp]", {
          source: "zoom-button",
          rawTx: raw.tx,
          rawTy: raw.ty,
          clampedTx: next.tx,
          clampedTy: next.ty,
          contentW: lw * newScale,
          contentH: lh * newScale,
          viewportW: cw,
          viewportH: ch,
        });
      }
      notifyViewerInteraction();
      (animateToTransform ?? applyLiveTransform)(next);
      const now = performance.now();
      const elapsedMs = Math.max(1, now - (zoomPerfRef.current.lastAt || now));
      const previousSampleScale = zoomPerfRef.current.lastScale;
      zoomPerfRef.current = { lastAt: now, lastScale: newScale };
      recordViewerPerfEvent("zoom", {
        source: "button-or-typed",
        percentZoom: Math.round(newScale * 100),
        scale: roundMetric(newScale),
        previousScale: roundMetric(prev.scale),
        deltaPercent: roundMetric((newScale - prev.scale) * 100),
        zoomSpeedPercentPerSecond: roundMetric(
          ((newScale - previousSampleScale) * 100) / (elapsedMs / 1000),
        ),
      });
    },
    [
      applyLiveTransform,
      cameraHeldRef,
      isActive,
      debugLogs,
      layerNaturalRef,
      notifyViewerInteraction,
      transformRef,
      viewportRef,
      zoomPerfRef,
      animateToTransform,
      zoomTargetRef,
    ],
  );

  const onZoomIn = useCallback(() => {
    applyZoomButton((scale) => scale * 1.2);
    setZoomMode("custom");
  }, [applyZoomButton, setZoomMode]);

  const onZoomOut = useCallback(() => {
    applyZoomButton((scale) => scale / 1.2);
    setZoomMode("custom");
  }, [applyZoomButton, setZoomMode]);

  const onZoomPercentChange = useCallback(
    (percent: number) => {
      applyZoomButton(() => fromSurveyZoom(percent / 100));
      setZoomMode("custom");
    },
    [applyZoomButton, setZoomMode],
  );

  const fit = useCallback((mode: Exclude<ZoomMode, "custom">) => {
    const viewport = viewportRef.current;
    if (!viewport||cameraHeldRef?.current||!isActive) return;
    const pages = measureViewerPages(viewport, transformRef.current);
    const page = pages.find(p => p.key === activePageKey) ?? pages[0];
    if (!page) return;
    const room={...viewerSideInsets(viewport),top:viewerTopInset(viewport)};
    if(explicitFitPageRef)explicitFitPageRef.current=page.key;
    lastFit.current = { key: page.key, mode, width: viewport.clientWidth, height: viewport.clientHeight, ...room };
    const next = clampPublicNavigation(fitPageTransform(mode, page, viewport.clientWidth, viewport.clientHeight, room,transformRef.current), viewport, transformRef.current);
    notifyViewerInteraction();
    (animateToTransform ?? applyLiveTransform)(next);
    setZoomMode(mode);
  }, [viewportRef, transformRef, activePageKey, notifyViewerInteraction, animateToTransform, applyLiveTransform, setZoomMode,explicitFitPageRef,cameraHeldRef,isActive]);
  const refitAfterLayoutChange = useEffectEvent(() => {
    if (zoomMode === "custom" || !isActive || cameraHeldRef?.current) { lastFit.current = null; return; }
    const viewport = viewportRef.current;
    if (!viewport||cameraHeldRef?.current||!isActive) return;
    const pages = measureViewerPages(viewport, transformRef.current);
    const previous = lastFit.current;
    const page = pages.find(page => page.key === explicitFitPageRef?.current) ?? pages.find(page => page.key === previous?.key) ?? pages.find(page => page.key === activePageKey) ?? pages[0];
    if (!page) return;
    const width = viewport.clientWidth, height = viewport.clientHeight;
    const room={...viewerSideInsets(viewport),top:viewerTopInset(viewport)};
    lastFit.current = { key: page.key, mode: zoomMode, width, height, ...room };
    if (!previous || previous.mode !== zoomMode || (width === previous.width && height === previous.height && room.left === previous.left && room.right === previous.right)) return;
    // Strip changes only add scroll room; they must not move the picked mark.
    // Survey auto-refits measure the last fitted sheet and preserve the viewed
    // middle; only an explicit fit command lands that sheet on screen.
    const current = transformRef.current;
    const scale = fitPageTransform(zoomMode, page, width, height, room).scale;
    const oldCentre=previous.left+(previous.width-previous.left-previous.right)/2;
    const centre=room.left+(width-room.left-room.right)/2;
    const tx = centre - (oldCentre - current.tx) * scale / current.scale;
    const centreY=room.top+(height-room.top)/2;
    const previousCentreY=previous.top+(previous.height-previous.top)/2;
    const ty = centreY - (previousCentreY - current.ty) * scale / current.scale;
    applyLiveTransform({tx,ty,scale});
  });
  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    refitAfterLayoutChange();
    const observer = new ResizeObserver(() => refitAfterLayoutChange());
    observer.observe(viewport);
    const root=viewport.closest('[data-testid="walkthrough-viewer"]');
    const panels=new MutationObserver(()=>refitAfterLayoutChange());
    const topStrip=root?.querySelector<HTMLElement>('[data-testid="viewer-tool-subrow-slot"]');
    if(topStrip)observer.observe(topStrip);
    if(root){for(const panel of root.querySelectorAll('[data-testid="floor-rail"], [data-testid="global-workspace-panel"]')){observer.observe(panel);panels.observe(panel,{attributes:true,attributeFilter:["data-open"]});}}
    return () => {observer.disconnect();panels.disconnect();};
  }, [viewportRef, zoomMode, activePageKey, isActive]);
  const onFitPage = useCallback(() => fit("fit-page"), [fit]);
  const onFitWidth = useCallback(() => fit("fit-width"), [fit]);
  const onFitHeight = useCallback(() => fit("fit-height"), [fit]);
  useEffect(() => {
    if (!isActive) return;
    const keydown = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.altKey || shouldIgnoreViewerHotkeyTarget(event.target)) return;
      if (event.key === "+" || event.key === "=") { event.preventDefault(); onZoomIn(); }
      if (event.key === "-" || event.key === "_") { event.preventDefault(); onZoomOut(); }
      if (event.key === "0") { event.preventDefault(); onFitPage(); }
    };
    window.addEventListener("keydown", keydown);
    return () => window.removeEventListener("keydown", keydown);
  }, [isActive, onZoomIn, onZoomOut, onFitPage]);

  return {
    onZoomIn,
    onZoomOut,
    onZoomPercentChange,
    onFitPage,
    onFitWidth,
    onFitHeight,
  };
}
