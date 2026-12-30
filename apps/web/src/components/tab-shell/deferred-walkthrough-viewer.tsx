"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState, type ComponentProps } from "react";
import { DynamicLoadErrorBoundary } from "@/components/dynamic-load-error-boundary";
import { readViewerSession } from "@/components/viewer/viewer-session";
import { MAX_SCALE, MIN_SCALE } from "@/components/viewer/viewer-transform";
import { useHoldOpenWalk } from "@/lib/open-walk-lock";
import { OpeningNameProvider, WalkthroughLoading } from "./walkthrough-loading";
import { openLeftPanelWidth, rememberFirstPage, rememberFirstPagePlace } from "./first-page-height";
import { laidOutPageBox, openingPicture, pageShapes, type PageBox } from "./opening-picture";
import { selectedBootstrapPreview } from "./walkthrough-bootstrap-preview";

type WalkthroughViewerComponent =
  (typeof import("@/components/viewer/walkthrough-viewer"))["WalkthroughViewer"];
type Props = ComponentProps<WalkthroughViewerComponent>;
const PREVIEW_HANDOFF_TIMEOUT_MS = 10_000;
/** --motion-state. */
const COVER_FADE_MS = 150;
/** A side rail and the 20px beside a page that is held by its sides. */
const RAIL_AND_ROOM_PX = 68;

const LazyWalkthroughViewer = dynamic<Props>(
  () =>
    import("@/components/viewer/walkthrough-viewer").then(
      (mod) => mod.WalkthroughViewer,
    ),
  { loading: () => <WalkthroughLoading /> },
);

export function DeferredWalkthroughViewer(props: Props) {
  useHoldOpenWalk(props.initialData.id);
  const previewUrl = firstActivePreviewUrl(props.initialData);
  const [picture] = useState(() => openingPicture(props.initialData.id, props.initialData));
  const [shapes] = useState(() => pageShapes(props.initialData));
  const noCover = previewUrl === null || picture === "no";
  const [handoffReady, setHandoffReady] = useState(noCover);
  // Once the page is laid out behind the cover its picture stands exactly on it.
  const [pageBox, setPageBox] = useState<PageBox | null>(null);
  // The picture fades into the drawn page.
  const [coverGone, setCoverGone] = useState(noCover);
  useEffect(() => {
    if (!handoffReady || coverGone) return;
    const timeoutId = window.setTimeout(() => setCoverGone(true), COVER_FADE_MS);
    return () => window.clearTimeout(timeoutId);
  }, [coverGone, handoffReady]);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!previewUrl || handoffReady) return;
    let frameId = 0;
    // A page with a zoom of its own is laid out whole first, then zoomed.
    const settleMs = picture === "drawn" ? COVER_FADE_MS : 0;
    let seen: PageBox | null = null;
    let seenAt = 0;
    const timeoutId = window.setTimeout(
      () => setHandoffReady(true),
      PREVIEW_HANDOFF_TIMEOUT_MS,
    );
    const checkHandoff = () => {
      const root = rootRef.current;
      const box = root ? laidOutPageBox(root) : null;
      if (box && !(seen && sameBox(seen, box))) {
        seen = box;
        seenAt = performance.now();
      }
      if (seen && performance.now() - seenAt >= settleMs) {
        const settled = seen;
        if (picture === "fit" && root) rememberFittedPage(root, props.initialData.id, settled);
        setPageBox((was) => (was && sameBox(was, settled) ? was : settled));
      }
      const preview = root?.querySelector<HTMLImageElement>(
        "[data-viewer-content] [data-pdf-first-page-preview=true]",
      );
      const canvas = root?.querySelector<HTMLCanvasElement>(
        '[data-viewer-content] [data-page-index="0"] canvas',
      );
      // Survey's page engine ("survey-page-engine") marks a page it has
      // drawn with data-raster-shown; without this the cover sat over a
      // drawn plan, taking every wheel and pinch, until the 10 s timeout.
      const enginePage = root?.querySelector<HTMLElement>(
        "[data-viewer-content] .survey-pdfjs-page-div[data-raster-shown]",
      );
      // No page will come: the card that says why (or asks for the password)
      // must not wait behind a picture that looks like an open drawing.
      const failure = root?.querySelector(
        "[data-viewer-content] [data-testid=pdf-open-failure]:not([data-corner])",
      );
      if (
        failure ||
        (preview?.complete &&
          preview.naturalWidth > 0 &&
          hasVisibleBox(preview)) ||
        (canvas &&
          canvas.width > 0 &&
          canvas.height > 0 &&
          hasVisibleBox(canvas)) ||
        (enginePage && hasVisibleBox(enginePage))
      ) {
        setHandoffReady(true);
        return;
      }
      frameId = window.requestAnimationFrame(checkHandoff);
    };
    frameId = window.requestAnimationFrame(checkHandoff);
    return () => {
      window.cancelAnimationFrame(frameId);
      window.clearTimeout(timeoutId);
    };
  }, [handoffReady, picture, previewUrl, props.initialData.id]);

  useEffect(() => {
    if (!previewUrl?.startsWith("blob:")) return;
    return () => URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  return (
    <OpeningNameProvider value={props.initialData.name}>
    <div ref={rootRef} className="relative h-full min-h-0">
      <div data-viewer-content className="h-full min-h-0">
        <DynamicLoadErrorBoundary
          title="Couldn’t load walkthrough"
          message="The viewer failed to load. Try it again."
          logTag="[viewer:load-failed]"
          onError={() => setHandoffReady(true)}
        >
          <LazyWalkthroughViewer {...props} />
        </DynamicLoadErrorBoundary>
      </div>
      {previewUrl && !coverGone ? (
        <div
          data-bootstrap-preview-shell
          className={`absolute inset-0 z-10 bg-[var(--bg-canvas-deep)] transition-opacity duration-[var(--motion-state)] ease-[var(--ease-state)] ${handoffReady ? "pointer-events-none opacity-0" : ""}`}
        >
          <WalkthroughLoading
            walkthroughId={props.initialData.id}
            previewUrl={picture === "fit" || pageBox ? previewUrl : undefined}
            pageBox={pageBox}
            shapes={shapes}
            onPreviewError={() => setHandoffReady(true)}
          />
        </div>
      ) : null}
    </div>
    </OpeningNameProvider>
  );
}

function sameBox(a: PageBox, b: PageBox) {
  return a.left === b.left && a.top === b.top && a.width === b.width && a.height === b.height;
}

function hasVisibleBox(element: HTMLElement) {
  const rect = element.getBoundingClientRect();
  const style = window.getComputedStyle(element);
  return (
    rect.width > 0 &&
    rect.height > 0 &&
    style.display !== "none" &&
    style.visibility !== "hidden"
  );
}

/** Only a page as tall as its room says how large it is: a wide one is held by its sides. */
function rememberFittedPage(root: HTMLElement, walkthroughId: string, page: PageBox) {
  const frame = root.querySelector("[data-bootstrap-preview-shell] [data-opening-frame]")?.getBoundingClientRect();
  if (!frame) return;
  rememberFirstPagePlace(walkthroughId, frame, page);
  if (page.width > frame.width - openLeftPanelWidth(walkthroughId) - 2 * RAIL_AND_ROOM_PX - 1) return;
  // The page sits in the middle of its room: what is over it, with the row
  // kept for a tool's settings taken off, is under it too.
  rememberFirstPage(walkthroughId, page.height, page.height + 2 * (frame.height - page.top - page.height));
}

function firstActivePreviewUrl(
  initialData: Props["initialData"],
): string | null {
  const restoredPageKey = readViewerSession(initialData.id, {
    min: MIN_SCALE,
    max: MAX_SCALE,
  })?.activePageKey;
  return selectedBootstrapPreview(initialData, restoredPageKey)?.asset.preview
    ?.url ?? null;
}
