"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  addWalkthroughEventListener,
  createWalkthroughEvent,
  type WalkthroughBrowserEvent,
} from "@/lib/walkthrough-events";
import type { WalkthroughDetails } from "@/lib/walkthroughs";
import {
  applyNodeTypePatchToRegistry,
  mergeWalkthroughPayload,
} from "./tab-shell-payload";
import type { TabId } from "./tab-state";
import {
  applyRefreshedAssetUrlsToRegistry,
  collectExpiringAssetStoragePaths,
  refreshWalkthroughViewerAssetUrls,
} from "./walkthrough-viewer-registry-asset-urls";
import { planWarmSchedule } from "./walkthrough-viewer-registry-warm";

declare global {
  interface Window {
    __walkthroughPayloadRegistry?: Map<string, WalkthroughDetails>;
  }
}

export function useWalkthroughViewerRegistry(tabs: TabId[]) {
  // Registry of mounted walkthrough viewers, keyed by walkthroughId. The
  // payload is delivered by `<WalkthroughMount>` via the `walkthrough.payload`
  // event. Once a viewer is registered, its tree stays alive until close.
  const [viewerRegistry, setViewerRegistry] = useState<
    Map<string, WalkthroughDetails>
  >(() => new Map());
  const warmingWalkthroughIdsRef = useRef<Set<string>>(new Set());
  const failedWarmWalkthroughIdsRef = useRef<Set<string>>(new Set());
  const refreshingAssetUrlKeysRef = useRef<Set<string>>(new Set());
  // Walkthroughs whose payload is expected from an in-flight route navigation
  // (router.push of /walkthroughs/[id]). Warming them immediately would repeat
  // the same heavy details fetch the route render is already doing.
  const routePayloadPendingIdsRef = useRef<Set<string>>(new Set());

  const markRoutePayloadPending = useCallback((walkthroughId: string) => {
    routePayloadPendingIdsRef.current.add(walkthroughId);
  }, []);

  const warmWalkthrough = useCallback(
    async (walkthroughId: string) => {
      if (viewerRegistry.has(walkthroughId)) return;
      if (warmingWalkthroughIdsRef.current.has(walkthroughId)) return;
      if (failedWarmWalkthroughIdsRef.current.has(walkthroughId)) return;
      warmingWalkthroughIdsRef.current.add(walkthroughId);
      console.log("[tab-shell:warm-start]", { walkthroughId });
      try {
        const res = await fetch(`/api/walkthroughs/${walkthroughId}/details`, {
          cache: "no-store",
        });
        if (!res.ok) {
          failedWarmWalkthroughIdsRef.current.add(walkthroughId);
          console.warn("[tab-shell:warm-failed]", {
            walkthroughId,
            status: res.status,
          });
          return;
        }
        const payload = (await res.json()) as { details?: WalkthroughDetails };
        if (!payload.details) {
          failedWarmWalkthroughIdsRef.current.add(walkthroughId);
          console.warn("[tab-shell:warm-failed]", {
            walkthroughId,
            status: "missing-details",
          });
          return;
        }
        window.__walkthroughPayloadRegistry ??= new Map();
        window.__walkthroughPayloadRegistry.set(walkthroughId, payload.details);
        setViewerRegistry((prev) =>
          mergeWalkthroughPayload(prev, payload.details!),
        );
        failedWarmWalkthroughIdsRef.current.delete(walkthroughId);
        console.log("[tab-shell:warm-ready]", { walkthroughId });
      } catch (err) {
        failedWarmWalkthroughIdsRef.current.add(walkthroughId);
        console.warn("[tab-shell:warm-failed]", { walkthroughId, err });
      } finally {
        warmingWalkthroughIdsRef.current.delete(walkthroughId);
      }
    },
    [viewerRegistry],
  );

  useEffect(() => {
    const plan = planWarmSchedule({
      walkthroughIds: tabs
        .filter((openTab) => openTab.kind === "walkthrough")
        .map((openTab) => openTab.walkthroughId),
      mountedWalkthroughIds: new Set(viewerRegistry.keys()),
      currentPath: window.location.pathname,
      routePayloadPendingIds: routePayloadPendingIdsRef.current,
    });
    // Route-grace timers are cancelled by this cleanup when the payload lands
    // (viewerRegistry changes re-run the effect), so the warm only fires as a
    // fallback if the route render never delivered.
    const timers = plan.map((entry) =>
      window.setTimeout(() => {
        void warmWalkthrough(entry.walkthroughId);
      }, entry.delayMs),
    );
    return () => {
      for (const timer of timers) window.clearTimeout(timer);
    };
  }, [tabs, viewerRegistry, warmWalkthrough]);

  // Closing a tab is the one place the viewer tree should unmount and free
  // PDF bitmaps, audio elements, and pin layer state.
  const closeWalkthroughViewer = useCallback((walkthroughId: string) => {
    setViewerRegistry((prev) => {
      if (!prev.has(walkthroughId)) return prev;
      const next = new Map(prev);
      next.delete(walkthroughId);
      return next;
    });
  }, []);

  useEffect(() => {
    function onPayload(e: WalkthroughBrowserEvent<"walkthrough.payload">) {
      if (!e.detail) return;
      routePayloadPendingIdsRef.current.delete(e.detail.id);
      setViewerRegistry((prev) => mergeWalkthroughPayload(prev, e.detail));
    }
    function onNodeTypeUpdated(
      e: WalkthroughBrowserEvent<"walkthrough.nodeType.updated">,
    ) {
      if (!e.detail) return;
      const patch = e.detail;
      console.log("[tab-shell] nodeType:patch", { id: patch.id });
      setViewerRegistry((prev) => applyNodeTypePatchToRegistry(prev, patch));
    }

    const removePayload = addWalkthroughEventListener("walkthrough.payload", onPayload);
    const removeNodeType = addWalkthroughEventListener(
      "walkthrough.nodeType.updated",
      onNodeTypeUpdated,
    );
    for (const details of window.__walkthroughPayloadRegistry?.values() ?? []) {
      onPayload(createWalkthroughEvent("walkthrough.payload", details));
    }
    return () => {
      removePayload();
      removeNodeType();
    };
  }, []);

  useEffect(() => {
    for (const [walkthroughId, details] of viewerRegistry) {
      const storagePaths = collectExpiringAssetStoragePaths(details);
      if (storagePaths.length === 0) continue;

      const refreshKey = `${walkthroughId}:${[...storagePaths].sort().join("\n")}`;
      if (refreshingAssetUrlKeysRef.current.has(refreshKey)) continue;

      refreshingAssetUrlKeysRef.current.add(refreshKey);
      void refreshWalkthroughViewerAssetUrls(walkthroughId, storagePaths)
        .then((refreshedUrls) => {
          setViewerRegistry((prev) => {
            const next = applyRefreshedAssetUrlsToRegistry(
              prev,
              walkthroughId,
              refreshedUrls,
            );
            const updated = next.get(walkthroughId);
            if (updated) {
              window.__walkthroughPayloadRegistry?.set(walkthroughId, updated);
            }
            return next;
          });
        })
        .catch((err) => {
          console.warn("[tab-shell:asset-url-refresh-failed]", {
            walkthroughId,
            err,
          });
        })
        .finally(() => {
          refreshingAssetUrlKeysRef.current.delete(refreshKey);
        });
    }
  }, [viewerRegistry]);

  const mountedViewerEntries = useMemo(() => {
    return Array.from(viewerRegistry.entries());
  }, [viewerRegistry]);

  return {
    viewerRegistry,
    mountedViewerEntries,
    warmWalkthrough,
    markRoutePayloadPending,
    closeWalkthroughViewer,
  };
}
