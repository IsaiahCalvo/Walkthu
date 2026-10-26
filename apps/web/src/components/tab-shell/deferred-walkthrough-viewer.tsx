"use client";

import dynamic from "next/dynamic";
import { useEffect, useLayoutEffect, useRef, useState, type ComponentProps } from "react";
import { DynamicLoadErrorBoundary } from "@/components/dynamic-load-error-boundary";
import { clearOpeningChrome } from "@/components/viewer/opening-chrome-state";
import { WalkthroughLoading } from "./walkthrough-loading";

type WalkthroughViewerComponent =
  (typeof import("@/components/viewer/walkthrough-viewer"))["WalkthroughViewer"];
type Props = ComponentProps<WalkthroughViewerComponent>;

const LazyWalkthroughViewer = dynamic<Props>(
  () => import("@/components/viewer/walkthrough-viewer").then(mod => mod.WalkthroughViewer),
  { loading: () => null },
);

// Like Survey's PDF open path, overlap viewer/worker setup with the download.
export function warmWalkthroughViewer() {
  void import("@/components/viewer/walkthrough-viewer").catch(() => {});
  void import("@/components/viewer/pdf-renderer").catch(() => {});
}

export function DeferredWalkthroughViewer(props: Props) {
  const [handoffReady, setHandoffReady] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root || handoffReady) return;
    const check = () => {
      if (root.querySelector('[data-viewer-chrome-ready="true"]')) setHandoffReady(true);
    };
    check();
    const observer = new MutationObserver(check);
    observer.observe(root, { subtree: true, childList: true, attributes: true, attributeFilter: ["data-viewer-chrome-ready"] });
    return () => observer.disconnect();
  }, [handoffReady]);

  useEffect(() => {
    const root = rootRef.current;
    if (!root || !handoffReady) return;
    // The notes rail mounts with the canvas. Keep early choices until those
    // consumers have mounted, even though the chrome is already visible.
    const clearWhenReady = () => {
      if (root.querySelector('[data-viewer-ready="true"]')) clearOpeningChrome(props.initialData.id);
    };
    clearWhenReady();
    const observer = new MutationObserver(clearWhenReady);
    observer.observe(root, { subtree: true, childList: true, attributes: true, attributeFilter: ["data-viewer-ready"] });
    return () => observer.disconnect();
  }, [handoffReady, props.initialData.id]);

  // Older cached payloads can still own a Blob preview. It is no longer shown
  // as a usable page while the interactive layers are being prepared.
  useEffect(() => () => {
    for (const floor of props.initialData.floors) for (const asset of floor.floor_assets) {
      if (asset.preview?.url.startsWith("blob:")) URL.revokeObjectURL(asset.preview.url);
    }
  }, [props.initialData.floors]);

  return (
    <div ref={rootRef} className="relative h-full min-h-0">
      <div data-viewer-content className="h-full min-h-0" inert={!handoffReady} style={{ opacity: handoffReady ? 1 : 0 }}>
        <DynamicLoadErrorBoundary
          title="Couldn’t load walkthrough"
          message="The viewer failed to load. Try it again."
          logTag="[viewer:load-failed]"
          onError={() => setHandoffReady(true)}
        >
          <LazyWalkthroughViewer {...props} />
        </DynamicLoadErrorBoundary>
      </div>
      {!handoffReady ? (
        <div data-viewer-loading-shell className="absolute inset-0 z-10 bg-[var(--bg-canvas)]">
          <WalkthroughLoading readonly={props.mode === "readonly"} walkthroughId={props.initialData.id} name={props.initialData.name} />
        </div>
      ) : null}
    </div>
  );
}
