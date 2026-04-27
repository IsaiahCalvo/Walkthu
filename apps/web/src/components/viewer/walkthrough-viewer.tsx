"use client";

import { flushSync } from "react-dom";
import { useCallback, useEffect, useRef, useState } from "react";
import type { WalkthroughDetails } from "@/lib/walkthroughs";
import { addFloorPlanAction } from "@/app/actions";
import { ViewerTopBar } from "./viewer-top-bar";
import { FloorRail } from "./floor-rail";
import { ViewerToolbar } from "./viewer-toolbar";
import { ZoomControls } from "./zoom-controls";
import { AssetCanvas } from "./asset-canvas";
import { usePanDrag } from "./use-pan-drag";

type ToolId =
  | "select"
  | "place-node"
  | "notes"
  | "pen"
  | "highlighter"
  | "photo"
  | "video";
type ZoomMode = "custom" | "fit-page" | "fit-width";

type Props = { initialData: WalkthroughDetails };

const MIN_SCALE = 0.25;
const MAX_SCALE = 4;
const SETTLE_DELAY_MS = 200;

function clamp(value: number, min: number, max: number): number {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

function deriveFormatLabel(details: WalkthroughDetails): string {
  const formats = new Set<string>();
  for (const floor of details.floors) {
    for (const asset of floor.floor_assets) {
      formats.add(asset.format);
    }
  }
  if (formats.size === 0) return "";
  if (formats.size === 1) {
    const only = [...formats][0]?.toUpperCase() ?? "";
    return only === "JPEG" ? "JPG" : only;
  }
  return "Mixed";
}

export function WalkthroughViewer({ initialData }: Props) {
  const [name, setName] = useState(initialData.name);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const [titleError, setTitleError] = useState<string | null>(null);
  const [activeTool, setActiveTool] = useState<ToolId>("select");

  // Plan 02-19 — Drawboard-grade smooth zoom via transform-only interactive
  // zoom + layout-on-settle. Two scales:
  //
  //   - committedScale → drives layout dimensions. Each pageWrapper's
  //     `width = naturalW * committedScale` (pdf-renderer.tsx). Updates ONCE
  //     per "zoom session" (200 ms after the last wheel event), inside the
  //     settle effect below. This is the scale the AssetCanvas / PdfRenderer /
  //     ImageRenderer / HeicRenderer chain sees.
  //   - displayScale → the live user-visible scale. Updates per rAF on wheel
  //     events. The visible difference (vs committedScale) is applied as ONE
  //     CSS transform on the zoom layer below.
  //
  // The zoom layer (zoomLayerRef) wraps the entire floors column. Its style
  // is `transform: translate(tx, ty) scale(displayScale / committedScale)`.
  // GPU composites it — no layout, no paint, no scroll write during a wheel
  // spin. When the user idles 200 ms, the settle effect commits: bumps
  // committedScale up to displayScale, resets translate to (0,0), and
  // adjusts el.scrollLeft/Top so the visual frame is unchanged.
  //
  // Why this fixes the choppiness Plan 02-18 (rAF coalesce + exponential
  // delta) couldn't fully solve: rAF coalesces wheel EVENTS, but each commit
  // still did a synchronous layout reflow because every pageWrapper's
  // width/height was `naturalW * userScale` (pdf-renderer.tsx:208-212). The
  // browser re-laid-out every page, recomputed the column height, and
  // re-anchored scrollLeft/Top — at most ~60 Hz. With the zoom layer, the
  // page widths/heights DON'T change during interaction; only ONE transform
  // changes. GPU composite, no layout. Same architecture as Drawboard PDF /
  // Adobe Acrobat / Figma / Miro.
  //
  // Removed in Plan 02-19:
  //   - useDeferredValue(scale) (Plan 02-13) — replaced by committedScale.
  //     The "re-rasterize back-pressure" intent is now handled by the settle
  //     effect: react-pdf only sees committedScale, which only updates after
  //     the user stops spinning.
  //   - pendingAnchorRef + useLayoutEffect([scale]) anchor restore (Plan
  //     02-12 / 02-13 / 02-16 / 02-17) — replaced by direct math inside the
  //     wheel handler (transform translate) and the settle effect (final
  //     scrollLeft/Top write). No anchor needs to survive across React
  //     commits because the wheel handler synchronously updates the
  //     transform state.
  const [committedScale, setCommittedScale] = useState(1);
  const [displayScale, setDisplayScale] = useState(1);
  const [translate, setTranslate] = useState({ x: 0, y: 0 });

  // Refs mirror the latest committedScale / translate so the rAF wheel
  // callback can read fresh values without stale-closure drift. We update
  // them in the SAME setState batch that mutates the visible state.
  const committedScaleRef = useRef(1);
  const translateRef = useRef({ x: 0, y: 0 });

  // Track the last wheel cursor position so the settle effect can use the
  // SAME anchor point when computing the post-commit scroll restore.
  const lastAnchorRef = useRef<{ cx: number; cy: number } | null>(null);

  // Plan 02-21 — session-stable scroll anchor for the tx/ty clamp. Captured
  // on the FIRST wheel of a zoom session (when the ref is null), reset to
  // null in the settle effect AFTER the post-commit scroll write. This is
  // the `sx0 / sy0` basis for the clamp formula AND the settle scroll write
  // — same value drives both so the canonical commit invariant
  // `el.scrollLeft = sx0 - tx` lands without browser clamping.
  const sessionScrollAnchorRef = useRef<{ sx0: number; sy0: number } | null>(
    null,
  );

  // Plan 02-22 — track which anchor mode the rAF apply chose for the most
  // recent tick. When the cursor-anchored newTx would land outside the
  // predicted reachable scroll range, we fall back to viewport-center
  // anchor for that tick. The settle effect reads this so its
  // `[zoom:settle:end]` log can attribute any residual clipping to the
  // anchor mode that produced it.
  const lastAnchorModeRef = useRef<"cursor" | "center">("cursor");

  const [zoomMode, setZoomMode] = useState<ZoomMode>("custom");
  const [pdfPageCounts, setPdfPageCounts] = useState<Record<string, number>>(
    {},
  );
  // Wired in Phase 3 via IntersectionObserver — Phase 2 keeps it null.
  const [activePageKey] = useState<string | null>(null);

  // Plan 02-06 FIX 3 + Plan 02-07 FIX 3: hidden file input feeds the empty-
  // state Add-floor button. We submit a real <form action={addFloorPlanAction}>;
  // React 19 sets encType="multipart/form-data" automatically when `action` is
  // a function, so we DO NOT specify it manually (doing so produces a console
  // warning: "Cannot specify a encType ... React provides those automatically").
  // Picking a file synchronously submits the form and Next 16 handles the
  // server-driven revalidation + redirect back to the same page.
  const emptyStateFormRef = useRef<HTMLFormElement>(null);
  const emptyStateFileRef = useRef<HTMLInputElement>(null);

  // Plan 02-10 FIX 2 + Plan 02-11 FIX 1: split canvas into outer (chrome
  // overlays) + inner (scroll). canvasScrollRef points at the INNER scroll
  // layer so pan-drag and ctrl+wheel latch onto the right element.
  const canvasScrollRef = useRef<HTMLDivElement | null>(null);

  // Plan 02-19 — zoom layer wraps the floors column inside the scroll
  // container. Its inline transform style is the GPU-composited layer that
  // changes per wheel rAF; everything inside it is layout-stable.
  const zoomLayerRef = useRef<HTMLDivElement | null>(null);

  const formatLabel = deriveFormatLabel(initialData);
  const floorCount = initialData.floors.length;
  const nodeCount = initialData.nodes.length;
  const isEmpty = floorCount === 0;

  const handleTitleSaved = useCallback((newName: string, ts: number) => {
    setName(newName);
    setSavedAt(ts);
    setTitleError(null);
  }, []);

  const handleTitleError = useCallback((reason: string) => {
    setTitleError(reason);
  }, []);

  const handlePagesLoaded = useCallback(
    (floorId: string, pageCount: number) => {
      setPdfPageCounts((prev) =>
        prev[floorId] === pageCount
          ? prev
          : { ...prev, [floorId]: pageCount },
      );
    },
    [],
  );

  const handleJump = useCallback((floorId: string, pageIndex: number) => {
    const target = document.getElementById(`pdf-page-${pageIndex}`);
    if (target) {
      target.scrollIntoView({ behavior: "smooth", block: "start" });
    } else {
      // Image floor — find the asset-canvas element by data-floor-id.
      const node = document.querySelector(
        `[data-testid="asset-canvas"][data-floor-id="${floorId}"]`,
      );
      (node as HTMLElement | null)?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
    }
  }, []);

  // Plan 02-19 — button zoom path (+, −, fit). Buttons aren't a perf
  // bottleneck, so we commit immediately: set both committedScale and
  // displayScale to the new value, reset translate, and adjust scroll so
  // the viewport center stays anchored to the same doc point.
  //
  // Using flushSync forces a synchronous commit of the layout reflow before
  // we write scrollLeft/Top — otherwise the new pageWrapper widths/heights
  // wouldn't be in the DOM yet when we read scrollWidth/Height for the
  // restore math.
  //
  // Plan 02-20 — fixed scroll-restore math. Buttons enter from a settled
  // state (oldDisplay === oldCommitted, oldTranslate === (0, 0)). For doc
  // point at natural-pixel coord qx, pre-commit content-coord = qx *
  // oldCommitted, so qx = (sx0 + anchorX) / oldCommitted. Post-commit
  // content-coord = qx * newScale. Solve for sx1 to keep cursor anchor:
  //   sx1 = qx * newScale - anchorX
  //       = (sx0 + anchorX) * newScale / oldCommitted - anchorX.
  // Old code used (sx0 + anchorX) * newScale - anchorX which only worked
  // when oldCommitted === 1 (fresh page); subsequent button zooms drifted.
  const applyZoom = useCallback(
    (computeNext: (oldScale: number) => number) => {
      const el = canvasScrollRef.current;
      if (!el) return;
      const scrollRect = el.getBoundingClientRect();
      // Anchor at viewport center for buttons.
      const anchorX = scrollRect.width / 2;
      const anchorY = scrollRect.height / 2;

      const oldDisplay = displayScale;
      const oldCommitted = committedScaleRef.current;
      const newScale = clamp(
        computeNext(oldDisplay),
        MIN_SCALE,
        MAX_SCALE,
      );
      if (newScale === oldDisplay && newScale === oldCommitted) return;

      // Capture pre-commit scroll BEFORE flushSync — flushSync triggers a
      // reflow that may shift scroll geometry under us.
      const sx0 = el.scrollLeft;
      const sy0 = el.scrollTop;

      flushSync(() => {
        committedScaleRef.current = newScale;
        translateRef.current = { x: 0, y: 0 };
        setCommittedScale(newScale);
        setDisplayScale(newScale);
        setTranslate({ x: 0, y: 0 });
      });

      // After commit, transform is identity and pageWrappers are sized at
      // newScale. Anchor the doc-coord under the viewport center.
      el.scrollLeft = (sx0 + anchorX) * newScale / oldCommitted - anchorX;
      el.scrollTop = (sy0 + anchorY) * newScale / oldCommitted - anchorY;
    },
    [displayScale],
  );

  const onZoomIn = useCallback(() => {
    applyZoom((s) => s * 1.1);
    setZoomMode("custom");
  }, [applyZoom]);
  const onZoomOut = useCallback(() => {
    applyZoom((s) => s * 0.9);
    setZoomMode("custom");
  }, [applyZoom]);
  const onFitPage = useCallback(() => {
    applyZoom(() => 1);
    setZoomMode("fit-page");
  }, [applyZoom]);
  const onFitWidth = useCallback(() => {
    applyZoom(() => 1.5);
    setZoomMode("fit-width");
  }, [applyZoom]);

  // Plan 02-19 — wheel zoom: rAF-coalesced (Plan 02-18 origin), exponential
  // delta (Plan 02-18), but the per-frame work is now ONE transform update
  // instead of a setState that drives layout reflow.
  //
  // Origin chain:
  //   - Plan 02-10 — listener registered inside useEffect for SSR safety;
  //     `{ passive: false }` so preventDefault works (Chromium silently
  //     no-ops it on passive listeners).
  //   - Plan 02-16 — cursor-anchor coords passed through; here they feed
  //     the transform translate math directly.
  //   - Plan 02-18 — rAF coalesce + exponential factor.
  //   - Plan 02-19 (this plan) — replace setScale with setDisplayScale +
  //     setTranslate per the cursor-anchor formula. No layout, no scroll
  //     write during interaction.
  const WHEEL_ZOOM_SENSITIVITY = 0.001;

  useEffect(() => {
    const el = canvasScrollRef.current;
    if (!el) return;

    let pendingDeltaY = 0;
    let pendingClientX = 0;
    let pendingClientY = 0;
    let rafId: number | null = null;
    // Plan 02-20 — sample 1-in-N for [zoom:apply] log so a fast spin doesn't
    // flood DevLogger's console buffer (CONSOLE_BUF_MAX = 500 in dev-logger).
    let applyLogCounter = 0;

    const applyPending = () => {
      rafId = null;
      if (pendingDeltaY === 0) return;
      const delta = pendingDeltaY;
      pendingDeltaY = 0;
      const factor = Math.exp(-delta * WHEEL_ZOOM_SENSITIVITY);
      const cx = pendingClientX;
      const cy = pendingClientY;

      const scrollEl = canvasScrollRef.current;
      if (!scrollEl) return;
      const scrollRect = scrollEl.getBoundingClientRect();
      const oldTranslate = translateRef.current;
      const oldCommitted = committedScaleRef.current;

      // Stash the latest cursor anchor for the settle effect.
      lastAnchorRef.current = { cx, cy };

      setDisplayScale((oldDisplay) => {
        const newDisplay = clamp(
          oldDisplay * factor,
          MIN_SCALE,
          MAX_SCALE,
        );
        if (newDisplay === oldDisplay) return oldDisplay;

        const s0 = oldDisplay / oldCommitted;
        const s1 = newDisplay / oldCommitted;
        // Anchor in scroll-container content coords (post-transform).
        // The zoom layer's static offset within the scroll container is 0
        // because it's the only direct child of the scrollable column when
        // floors are present (see JSX below — outer div is the layer).
        const ax = cx - scrollRect.left + scrollEl.scrollLeft;
        const ay = cy - scrollRect.top + scrollEl.scrollTop;
        // Doc-coord under the cursor in pre-transform coords.
        const docX = (ax - oldTranslate.x) / s0;
        const docY = (ay - oldTranslate.y) / s0;
        // Cursor-anchored translate so doc-coord stays under the cursor at
        // scale s1.
        const cursorTx = ax - docX * s1;
        const cursorTy = ay - docY * s1;

        // Plan 02-22 — predicted reachable scroll range, measured from the
        // SCROLL CONTAINER (not the zoom layer). Plan 02-21 measured
        // zoomLayerEl.scrollWidth, but the actual post-commit
        // browser-clamped scrollLeft depends on the OUTER layout chain
        // (sizing wrapper `min-w-max mx-auto py-6`, padding/gaps), not the
        // zoom layer alone. Telemetry showed Plan 02-21's prediction was
        // ~3x too generous (predicted 1517, actual ~563). The container's
        // own scrollWidth is layout-driven (transforms don't affect it)
        // and includes ALL of the outer chrome the browser will use to
        // clamp scrollLeft, giving a much tighter prediction.
        //
        // Math:
        //   ratio              = newDisplay / oldCommitted
        //   predictedScrollW   = scrollEl.scrollWidth * ratio
        //   maxScrollLeftPost  = max(0, predictedScrollW - clientWidth)
        //   constraint:        0 ≤ sx0 - newTx ≤ maxScrollLeftPost
        //   ⇒  sx0 - maxScrollLeftPost ≤ newTx ≤ sx0
        //
        // sx0 / sy0 come from sessionScrollAnchorRef (seeded by the wheel
        // handler on the first wheel of this session). Falls back to live
        // read if the ref is somehow null.
        const anchor = sessionScrollAnchorRef.current ?? {
          sx0: scrollEl.scrollLeft,
          sy0: scrollEl.scrollTop,
        };
        const ratio = newDisplay / oldCommitted;
        const predictedScrollWidth = scrollEl.scrollWidth * ratio;
        const predictedScrollHeight = scrollEl.scrollHeight * ratio;
        const maxScrollLeftPost = Math.max(
          0,
          predictedScrollWidth - scrollEl.clientWidth,
        );
        const maxScrollTopPost = Math.max(
          0,
          predictedScrollHeight - scrollEl.clientHeight,
        );

        const txMin = anchor.sx0 - maxScrollLeftPost;
        const txMax = anchor.sx0;
        const tyMin = anchor.sy0 - maxScrollTopPost;
        const tyMax = anchor.sy0;

        // Plan 02-22 FIX 2 — viewport-center anchor fallback. If the
        // cursor-anchored newTx would land outside the predicted bounds,
        // a hard clamp would expose any residual prediction error as
        // visible cursor-anchor slip on settle. Instead, recompute newTx
        // using viewport-center anchor (same approach the +/− buttons
        // use) for this tick. Center-anchor is also clamped to the
        // predicted bounds, but the slip — if any — is now bounded by
        // the prediction error instead of by the cursor's distance from
        // a content edge.
        let newTx: number;
        let newTy: number;
        let anchorMode: "cursor" | "center";

        if (
          cursorTx < txMin ||
          cursorTx > txMax ||
          cursorTy < tyMin ||
          cursorTy > tyMax
        ) {
          const centerCx = scrollEl.clientWidth / 2;
          const centerCy = scrollEl.clientHeight / 2;
          // Viewport-center in scroll-container content coords (use the
          // SAME sx0/sy0 basis as the clamp; live scrollLeft would drift
          // mid-spin).
          const cax = centerCx + anchor.sx0;
          const cay = centerCy + anchor.sy0;
          const cdocX = (cax - oldTranslate.x) / s0;
          const cdocY = (cay - oldTranslate.y) / s0;
          newTx = cax - cdocX * s1;
          newTy = cay - cdocY * s1;
          newTx = clamp(newTx, txMin, txMax);
          newTy = clamp(newTy, tyMin, tyMax);
          anchorMode = "center";
        } else {
          newTx = cursorTx;
          newTy = cursorTy;
          anchorMode = "cursor";
        }

        translateRef.current = { x: newTx, y: newTy };
        setTranslate({ x: newTx, y: newTy });
        lastAnchorModeRef.current = anchorMode;

        // Plan 02-20 telemetry — sample 1-in-10. Plan 02-22 added
        // anchorMode so the next test surfaces when the cursor-anchor
        // → center-anchor fallback fires.
        if (
          process.env.NODE_ENV !== "production" &&
          applyLogCounter++ % 10 === 0
        ) {
          console.log("[zoom:apply]", {
            newDisplayScale: newDisplay,
            cursorTx,
            cursorTy,
            newTx,
            newTy,
            anchorMode,
            sx0: anchor.sx0,
            sy0: anchor.sy0,
            maxScrollLeftPost,
            maxScrollTopPost,
            anchorClientX: cx,
            anchorClientY: cy,
          });
        }

        return newDisplay;
      });
      setZoomMode("custom");
    };

    const onWheel = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      // Plan 02-21 — seed the session scroll anchor on the first wheel of
      // this zoom session. The settle effect resets it to null after the
      // post-commit scroll write so the next session captures fresh
      // values. Driving both the rAF clamp AND the settle write off the
      // SAME sx0/sy0 ensures the canonical commit invariant
      // `el.scrollLeft = sx0 - tx` lands without browser clamping.
      if (sessionScrollAnchorRef.current === null) {
        sessionScrollAnchorRef.current = {
          sx0: el.scrollLeft,
          sy0: el.scrollTop,
        };
      }
      // Plan 02-20 telemetry — entry-point log (one per wheel event, not
      // per rAF coalesced batch — fine because wheel events are already
      // bounded by the OS scroll cadence).
      if (process.env.NODE_ENV !== "production") {
        console.log("[zoom:wheel]", {
          deltaY: e.deltaY,
          ctrlKey: e.ctrlKey,
          displayScale: displayScale,
          committedScale: committedScaleRef.current,
          tx: translateRef.current.x,
          ty: translateRef.current.y,
        });
      }
      pendingDeltaY += e.deltaY;
      pendingClientX = e.clientX;
      pendingClientY = e.clientY;
      if (rafId === null) rafId = requestAnimationFrame(applyPending);
    };

    el.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      el.removeEventListener("wheel", onWheel);
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, [displayScale]);

  // Plan 02-19 — settle / commit effect. Fires 200 ms after the user stops
  // spinning the wheel (each new wheel rAF resets the timer because the
  // effect re-runs on displayScale / translate change). Commits the
  // transform back into layout: bumps committedScale up to displayScale,
  // resets translate to (0, 0), and writes scrollLeft/Top so the visual
  // frame is unchanged across the commit.
  //
  // flushSync forces React to apply the state changes synchronously so the
  // pageWrapper widths/heights and the layer transform reset are in the DOM
  // BEFORE we read/write scrollLeft/Top for the restore math.
  //
  // Plan 02-20 — fixed scroll-restore math. Canonical derivation:
  // pre-commit visual coord of doc point qx is `tx + qx*B - sx0` (where
  // B = displayScale, A = committedScale, transform = translate(tx, ty)
  // scale(B/A), pageWrappers sized at qx*A so post-transform position is
  // tx + qx*A*(B/A) = tx + qx*B). Post-commit (A := B, transform = id),
  // visual coord = qx*B - sx1. For visual to be unchanged across the
  // commit: sx1 = sx0 - tx, sy1 = sy0 - ty. No anchor lookup, no docX
  // computation, no `s0` — the transform translate ALREADY encodes
  // "cursor stays put", so reversing it on scroll exactly cancels the
  // transform reset. The previous code did `docX * newCommitted - anchorX`
  // which collapsed to `sx0 - tx` only when oldCommitted === 1; on every
  // subsequent zoom session it drifted, which the user perceived as the
  // content "jumping down and to the right" after settle.
  useEffect(() => {
    if (displayScale === committedScale) return;
    const t = setTimeout(() => {
      const el = canvasScrollRef.current;
      if (!el) return;

      // Plan 02-21 — source sx0/sy0 from the session anchor ref so the
      // settle write uses the SAME basis as the rAF clamp. Live-read
      // fallback is defensive (should never trigger under normal flow
      // because settle only fires when a wheel landed and seeded the
      // ref). Without this, a pan-during-pause could perturb the live
      // scrollLeft/Top read here while leaving the clamp basis stale,
      // and the post-commit write could STILL clamp.
      const anchor = sessionScrollAnchorRef.current ?? {
        sx0: el.scrollLeft,
        sy0: el.scrollTop,
      };
      const sx0 = anchor.sx0;
      const sy0 = anchor.sy0;
      const txCaptured = translate.x;
      const tyCaptured = translate.y;
      const newCommitted = displayScale;

      if (process.env.NODE_ENV !== "production") {
        console.log("[zoom:settle:start]", {
          committedScale,
          displayScale,
          tx: txCaptured,
          ty: tyCaptured,
          scrollLeft: sx0,
          scrollTop: sy0,
        });
      }

      flushSync(() => {
        committedScaleRef.current = newCommitted;
        translateRef.current = { x: 0, y: 0 };
        setCommittedScale(newCommitted);
        setTranslate({ x: 0, y: 0 });
      });

      // Canonical commit math (Plan 02-20). Plan 02-21/22's tx/ty clamp +
      // center-anchor fallback in the rAF apply aim to keep this inside
      // [0, maxScrollLeftPost] so the browser does not silently clamp.
      const desiredScrollLeft = sx0 - txCaptured;
      const desiredScrollTop = sy0 - tyCaptured;
      el.scrollLeft = desiredScrollLeft;
      el.scrollTop = desiredScrollTop;

      // Plan 02-21 — release the session anchor so the next wheel session
      // captures fresh values from the post-commit scroll position.
      sessionScrollAnchorRef.current = null;

      if (process.env.NODE_ENV !== "production") {
        // Plan 02-22 — read back the actual scroll values; the browser
        // may have clamped them. `clipDx / clipDy` directly show how
        // much the browser clipped, exposing residual prediction error
        // even when the rAF apply thought the target was reachable.
        const actualScrollLeft = el.scrollLeft;
        const actualScrollTop = el.scrollTop;
        console.log("[zoom:settle:end]", {
          committedScaleNew: newCommitted,
          scrollLeftNew: actualScrollLeft,
          scrollTopNew: actualScrollTop,
          deltaScrollX: actualScrollLeft - sx0,
          deltaScrollY: actualScrollTop - sy0,
          desiredScrollLeft,
          desiredScrollTop,
          clipDx: desiredScrollLeft - actualScrollLeft,
          clipDy: desiredScrollTop - actualScrollTop,
          anchorMode: lastAnchorModeRef.current,
        });
      }
    }, SETTLE_DELAY_MS);
    return () => clearTimeout(t);
  }, [displayScale, committedScale, translate.x, translate.y]);

  // Plan 02-10 FIX 3: click-and-drag pan on the canvas. Hook attaches its own
  // mousedown / mousemove / mouseup listeners and skips interactive children
  // so banner buttons and the share dialog still receive their clicks.
  //
  // Plan 02-19 — verified compatible: the new zoom layer is a CHILD of the
  // scroll container, so usePanDrag's `el.scrollLeft / scrollTop` writes
  // continue to pan content. Transform translate (zoom anchor) does not
  // interact with scroll geometry.
  usePanDrag(canvasScrollRef, true);

  return (
    <div
      data-testid="walkthrough-viewer"
      className="flex h-full min-h-0 flex-col bg-[var(--bg-canvas)]"
    >
      <ViewerTopBar
        walkthroughId={initialData.id}
        title={name}
        formatLabel={formatLabel}
        floorCount={floorCount}
        nodeCount={nodeCount}
        savedAt={savedAt}
        onTitleSaved={handleTitleSaved}
        onTitleError={handleTitleError}
      />
      {titleError ? (
        <div
          className="border-b border-[var(--destructive)] bg-[var(--destructive-bg)] px-4 py-2 text-[12px] text-[var(--text-primary)]"
          role="alert"
        >
          couldn&rsquo;t save{" · "}
          {titleError}
        </div>
      ) : null}

      <div className="relative flex flex-1 min-h-0 overflow-hidden">
        <FloorRail
          floors={initialData.floors}
          nodes={initialData.nodes}
          pdfPageCounts={pdfPageCounts}
          activePageKey={activePageKey}
          onJump={handleJump}
        />

        {/* Plan 02-11 FIX 1 — Two-layer canvas region. Outer wrapper is
            non-scrolling and acts as the positioned ancestor for the chrome
            overlays (toolbar + zoom controls). Inner wrapper fills the outer
            via absolute inset-0, owns the scroll behavior, and holds the
            content. */}
        <div className="relative flex-1 min-w-0 min-h-0 overflow-hidden">
          <div
            ref={canvasScrollRef}
            className="absolute inset-0 cursor-grab overflow-auto"
          >
            {activeTool === "place-node" ? (
              <div
                data-testid="place-node-banner"
                className="sticky top-0 z-20 bg-[var(--accent)] px-4 py-2 text-center text-[13px] font-semibold text-white"
              >
                Click anywhere on the floor plan to place a node
              </div>
            ) : null}

            {isEmpty ? (
              <div
                data-testid="viewer-empty-state"
                className="flex h-full min-h-[60vh] items-center justify-center px-6"
              >
                <div className="w-[420px] max-w-full rounded-lg border border-[var(--border-1)] bg-[var(--bg-chrome)] p-8 text-center">
                  <div className="text-[40px]">🗺️</div>
                  <h2 className="mt-3 text-[18px] font-semibold text-[var(--text-primary)]">
                    This walkthrough is empty
                  </h2>
                  <p className="mt-2 text-[13px] text-[var(--text-muted)]">
                    Add a floor plan to get started, or delete this walkthrough
                    from Home.
                  </p>
                  <form
                    ref={emptyStateFormRef}
                    action={addFloorPlanAction}
                    className="mt-6"
                  >
                    <input
                      type="hidden"
                      name="walkthroughId"
                      value={initialData.id}
                    />
                    <input type="hidden" name="floorName" value="Floor 1" />
                    <input type="hidden" name="levelIndex" value="0" />
                    <input
                      ref={emptyStateFileRef}
                      type="file"
                      name="floorPlan"
                      className="sr-only"
                      accept="application/pdf,image/png,image/jpeg,image/heic,image/heif,.pdf,.png,.jpg,.jpeg,.heic"
                      onChange={() => {
                        emptyStateFormRef.current?.requestSubmit();
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => emptyStateFileRef.current?.click()}
                      className="rounded-md bg-[var(--accent)] px-4 py-2 text-[14px] font-semibold text-white hover:opacity-90"
                    >
                      Add floor
                    </button>
                  </form>
                </div>
              </div>
            ) : (
              // Plan 02-19 — zoom layer wraps the entire floors column. Its
              // transform updates per rAF on wheel events; everything inside
              // is layout-stable until the settle effect commits.
              //
              // The Plan 02-17 `min-w-max mx-auto py-6` sizing wrapper lives
              // INSIDE the zoom layer so it scales with the transform.
              //
              // willChange: transform hints the browser to put this on its
              // own GPU compositor layer, which is the entire point of this
              // plan — interactive zoom is a compositor-only operation.
              <div
                ref={zoomLayerRef}
                style={{
                  transform: `translate(${translate.x}px, ${translate.y}px) scale(${displayScale / committedScale})`,
                  transformOrigin: "0 0",
                  willChange: "transform",
                }}
              >
                <div className="min-w-max mx-auto py-6">
                  <div className="flex flex-col items-center gap-6">
                    {initialData.floors.map((floor) => {
                      const activeAsset =
                        floor.floor_assets.find(
                          (a) => a.id === floor.active_asset_id,
                        ) ??
                        floor.floor_assets.find((a) => a.signedUrl) ??
                        floor.floor_assets[0];
                      if (!activeAsset) return null;
                      return (
                        <AssetCanvas
                          key={floor.id}
                          floorId={floor.id}
                          asset={activeAsset}
                          scale={committedScale}
                          onPagesLoaded={handlePagesLoaded}
                        />
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Chrome overlays — siblings of the inner scroll layer, NOT
              children of it. They pin to the outer wrapper's corners and
              stay put while the inner layer scrolls underneath. */}
          <ViewerToolbar activeTool={activeTool} onToolChange={setActiveTool} />
          {isEmpty ? null : (
            <ZoomControls
              scale={displayScale}
              zoomMode={zoomMode}
              onZoomIn={onZoomIn}
              onZoomOut={onZoomOut}
              onFitPage={onFitPage}
              onFitWidth={onFitWidth}
            />
          )}
        </div>
      </div>
    </div>
  );
}
