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

declare global {
  interface Window {
    __walkthroughPayloadRegistry?: Map<string, WalkthroughDetails>;
  }
}

const FULL_DETAILS_DELAY_MS = 4_000;
const BACKGROUND_WARM_DELAY_MS = 5_000;

function isAbortError(error: unknown) {
  return error instanceof Error && error.name === "AbortError";
}

export function useWalkthroughViewerRegistry({
  tabs = [],
  activeWalkthroughId = null,
}: {
  tabs?: TabId[];
  activeWalkthroughId?: string | null;
} = {}) {
  // Registry of mounted walkthrough viewers, keyed by walkthroughId. The
  // payload is delivered by `<WalkthroughMount>` via the `walkthrough.payload`
  // event. Once a viewer is registered, its tree stays alive until close.
  const [viewerRegistry, setViewerRegistry] = useState<
    Map<string, WalkthroughDetails>
  >(() => new Map());
  const viewerRegistryRef = useRef(viewerRegistry);
  const warmingControllersRef = useRef<Map<string, AbortController>>(new Map());
  const fullDetailsControllersRef = useRef<Map<string, AbortController>>(new Map());
  const fullDetailsTimersRef = useRef<Map<string, number>>(new Map());
  const failedWarmWalkthroughIdsRef = useRef<Set<string>>(new Set());
  const refreshingAssetUrlKeysRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    viewerRegistryRef.current = viewerRegistry;
  }, [viewerRegistry]);

  const loadFullWalkthrough = useCallback(async (walkthroughId: string) => {
    const current = viewerRegistryRef.current.get(walkthroughId);
    if (!current) return;
    if (current?.detailLevel === "full") return;
    if (fullDetailsControllersRef.current.has(walkthroughId)) return;

    const controller = new AbortController();
    fullDetailsControllersRef.current.set(walkthroughId, controller);
    try {
      const res = await fetch(
        `/api/walkthroughs/${walkthroughId}/details?level=full`,
        { signal: controller.signal },
      );
      if (controller.signal.aborted) return;
      if (!res.ok) {
        console.warn("[tab-shell:full-details-failed]", {
          walkthroughId,
          status: res.status,
        });
        return;
      }
      const payload = (await res.json()) as { details?: WalkthroughDetails };
      if (controller.signal.aborted) return;
      if (!payload.details) {
        console.warn("[tab-shell:full-details-failed]", {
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
    } catch (err) {
      if (!isAbortError(err)) {
        console.warn("[tab-shell:full-details-failed]", { walkthroughId, err });
      }
    } finally {
      if (fullDetailsControllersRef.current.get(walkthroughId) === controller) {
        fullDetailsControllersRef.current.delete(walkthroughId);
      }
    }
  }, []);

  const scheduleFullWalkthrough = useCallback(
    (walkthroughId: string) => {
      if (fullDetailsTimersRef.current.has(walkthroughId)) return;
      if (fullDetailsControllersRef.current.has(walkthroughId)) return;
      const timer = window.setTimeout(() => {
        fullDetailsTimersRef.current.delete(walkthroughId);
        void loadFullWalkthrough(walkthroughId);
      }, FULL_DETAILS_DELAY_MS);
      fullDetailsTimersRef.current.set(walkthroughId, timer);
    },
    [loadFullWalkthrough],
  );

  const warmWalkthrough = useCallback(
    async (walkthroughId: string) => {
      if (viewerRegistryRef.current.has(walkthroughId)) return;
      if (warmingControllersRef.current.has(walkthroughId)) return;
      if (failedWarmWalkthroughIdsRef.current.has(walkthroughId)) return;
      const controller = new AbortController();
      warmingControllersRef.current.set(walkthroughId, controller);
      console.log("[tab-shell:warm-start]", { walkthroughId });
      try {
        const res = await fetch(
          `/api/walkthroughs/${walkthroughId}/details?level=initial`,
          { signal: controller.signal },
        );
        if (controller.signal.aborted) return;
        if (!res.ok) {
          failedWarmWalkthroughIdsRef.current.add(walkthroughId);
          console.warn("[tab-shell:warm-failed]", {
            walkthroughId,
            status: res.status,
          });
          return;
        }
        const payload = (await res.json()) as { details?: WalkthroughDetails };
        if (controller.signal.aborted) return;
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
        if (payload.details.detailLevel === "initial") {
          scheduleFullWalkthrough(walkthroughId);
        }
        console.log("[tab-shell:warm-ready]", { walkthroughId });
      } catch (err) {
        if (!isAbortError(err)) {
          failedWarmWalkthroughIdsRef.current.add(walkthroughId);
          console.warn("[tab-shell:warm-failed]", { walkthroughId, err });
        }
      } finally {
        if (warmingControllersRef.current.get(walkthroughId) === controller) {
          warmingControllersRef.current.delete(walkthroughId);
        }
      }
    },
    [scheduleFullWalkthrough],
  );

  // Closing a tab is the one place the viewer tree should unmount and free
  // PDF bitmaps, audio elements, and pin layer state.
  const closeWalkthroughViewer = useCallback((walkthroughId: string) => {
    warmingControllersRef.current.get(walkthroughId)?.abort();
    warmingControllersRef.current.delete(walkthroughId);
    fullDetailsControllersRef.current.get(walkthroughId)?.abort();
    fullDetailsControllersRef.current.delete(walkthroughId);
    const fullDetailsTimer = fullDetailsTimersRef.current.get(walkthroughId);
    if (fullDetailsTimer !== undefined) window.clearTimeout(fullDetailsTimer);
    fullDetailsTimersRef.current.delete(walkthroughId);
    failedWarmWalkthroughIdsRef.current.delete(walkthroughId);
    window.__walkthroughPayloadRegistry?.delete(walkthroughId);
    setViewerRegistry((prev) => {
      if (!prev.has(walkthroughId)) return prev;
      const next = new Map(prev);
      next.delete(walkthroughId);
      return next;
    });
  }, []);

  useEffect(() => {
    if (!activeWalkthroughId) return;
    if (!viewerRegistry.has(activeWalkthroughId)) return;
    const nextTab = tabs.find(
      (tab) =>
        tab.kind === "walkthrough" &&
        tab.walkthroughId !== activeWalkthroughId &&
        !viewerRegistry.has(tab.walkthroughId) &&
        !warmingControllersRef.current.has(tab.walkthroughId) &&
        !failedWarmWalkthroughIdsRef.current.has(tab.walkthroughId),
    );
    if (!nextTab || nextTab.kind !== "walkthrough") return;

    const timer = window.setTimeout(() => {
      void warmWalkthrough(nextTab.walkthroughId);
    }, BACKGROUND_WARM_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [activeWalkthroughId, tabs, viewerRegistry, warmWalkthrough]);

  useEffect(() => {
    function onPayload(e: WalkthroughBrowserEvent<"walkthrough.payload">) {
      if (!e.detail) return;
      setViewerRegistry((prev) => mergeWalkthroughPayload(prev, e.detail));
      if (e.detail.detailLevel === "initial") {
        scheduleFullWalkthrough(e.detail.id);
      }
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
  }, [scheduleFullWalkthrough]);

  useEffect(() => {
    const warmingControllers = warmingControllersRef.current;
    const fullDetailsControllers = fullDetailsControllersRef.current;
    const fullDetailsTimers = fullDetailsTimersRef.current;
    return () => {
      for (const controller of warmingControllers.values()) controller.abort();
      for (const controller of fullDetailsControllers.values()) controller.abort();
      for (const timer of fullDetailsTimers.values()) window.clearTimeout(timer);
      warmingControllers.clear();
      fullDetailsControllers.clear();
      fullDetailsTimers.clear();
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
    closeWalkthroughViewer,
  };
}
