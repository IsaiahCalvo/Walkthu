"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  addWalkthroughEventListener,
  createWalkthroughEvent,
  dispatchWalkthroughEvent,
  type WalkthroughBrowserEvent,
} from "@/lib/walkthrough-events";
import type { WalkthroughDetails, WalkthroughRest } from "@/lib/walkthroughs";
import {
  addWalkthroughRest,
  addNodeTypeToRegistry,
  applyNodeTypePatchToRegistry,
  mergeWalkthroughPayload,
  replaceWalkthroughContent,
} from "./tab-shell-payload";
import type { TabId } from "./tab-state";
import { withLiveContent } from "@/lib/live-walk-content";
import { gotNoAnswer } from "@/lib/desktop/desktop-app";
import {
  applyRefreshedAssetUrlsToRegistry,
  collectExpiringAssetStoragePaths,
  MIN_ASSET_URL_REFRESH_TIMER_MS,
  nextAssetUrlRefreshDelayMs,
  refreshWalkthroughViewerAssetUrls,
} from "./walkthrough-viewer-registry-asset-urls";
import { stopComments } from "@/components/viewer/comments/comments-store";

declare global {
  interface Window {
    __walkthroughPayloadRegistry?: Map<string, WalkthroughDetails>;
  }
}

const FULL_DETAILS_DELAY_MS = 4_000;
const BACKGROUND_WARM_DELAY_MS = 5_000;
const LOAD_RETRY_DELAYS_MS = [1_000, 2_000] as const;
const MIN_ASSET_URL_REFRESH_COOLDOWN_MS = MIN_ASSET_URL_REFRESH_TIMER_MS;

export type WalkthroughViewerLoadError = {
  stage: "initial" | "full";
  message: string;
  /** The server couldn't be reached at all. */
  noAnswer?: boolean;
};

type LoadStage = WalkthroughViewerLoadError["stage"];

function retryKey(walkthroughId: string, stage: LoadStage) {
  return `${walkthroughId}:${stage}`;
}

function isAbortError(error: unknown) {
  return error instanceof Error && error.name === "AbortError";
}

/**
 * The details route answers 404 when the walk was deleted or this account
 * cannot open it, and 403 when access is refused. Trying again cannot help.
 */
/** Why a walk will not open, as its own page says it (walkthrough-mount.tsx). */
export type WalkthroughGoneReason = "not-found" | "archived" | "wrong-account";

async function goneReason(response: Response): Promise<WalkthroughGoneReason> {
  const body = (await response.json().catch(() => null)) as { reason?: string } | null;
  if (body?.reason === "archived") return "archived";
  return body?.reason === "wrong_account" ? "wrong-account" : "not-found";
}

function isGoneStatus(status: number) {
  return status === 404 || status === 403;
}

export function useWalkthroughViewerRegistry({
  tabs = [],
  activeWalkthroughId = null,
}: {
  tabs?: TabId[];
  activeWalkthroughId?: string | null;
} = {}) {
  const [viewerRegistry, setViewerRegistry] = useState<
    Map<string, WalkthroughDetails>
  >(() => new Map());
  const [warmingWalkthroughIds, setWarmingWalkthroughIds] = useState<
    Set<string>
  >(() => new Set());
  const [viewerLoadErrors, setViewerLoadErrors] = useState<
    Map<string, WalkthroughViewerLoadError>
  >(() => new Map());
  const [goneWalkthroughs, setGoneWalkthroughs] = useState<
    Map<string, WalkthroughGoneReason>
  >(() => new Map());
  const [assetUrlRefreshTick, setAssetUrlRefreshTick] = useState(0);
  const viewerRegistryRef = useRef(viewerRegistry);
  const viewerLoadErrorsRef = useRef(viewerLoadErrors);
  const warmingControllersRef = useRef<Map<string, AbortController>>(new Map());
  const fullDetailsControllersRef = useRef<Map<string, AbortController>>(new Map());
  const fullDetailsTimersRef = useRef<Map<string, number>>(new Map());
  const loadRetryTimersRef = useRef<Map<string, number>>(new Map());
  const loadRetryAttemptsRef = useRef<Map<string, number>>(new Map());
  const warmWalkthroughRef = useRef<(walkthroughId: string) => Promise<void>>(
    async () => {},
  );
  const loadFullWalkthroughRef = useRef<
    (walkthroughId: string) => Promise<void>
  >(async () => {});
  const refreshingAssetUrlKeysRef = useRef<Set<string>>(new Set());
  const assetUrlRefreshLastAttemptRef = useRef<Map<string, number>>(new Map());
  // Walks that answered "not found" this session: never warmed again (#359).
  const goneWalkthroughIdsRef = useRef<Set<string>>(new Set());
  const activeWalkthroughIdRef = useRef(activeWalkthroughId);
  useEffect(() => {
    activeWalkthroughIdRef.current = activeWalkthroughId;
  }, [activeWalkthroughId]);

  useEffect(() => {
    viewerRegistryRef.current = viewerRegistry;
  }, [viewerRegistry]);

  useEffect(() => {
    viewerLoadErrorsRef.current = viewerLoadErrors;
  }, [viewerLoadErrors]);

  const forgetGone = useCallback((walkthroughId: string) => {
    goneWalkthroughIdsRef.current.delete(walkthroughId);
    setGoneWalkthroughs((previous) => {
      if (!previous.has(walkthroughId)) return previous;
      const next = new Map(previous);
      next.delete(walkthroughId);
      return next;
    });
  }, []);

  const clearLoadFailure = useCallback(
    (walkthroughId: string, stage: LoadStage) => {
      const key = retryKey(walkthroughId, stage);
      const timer = loadRetryTimersRef.current.get(key);
      if (timer !== undefined) window.clearTimeout(timer);
      loadRetryTimersRef.current.delete(key);
      loadRetryAttemptsRef.current.delete(key);
      setViewerLoadErrors((previous) => {
        if (previous.get(walkthroughId)?.stage !== stage) return previous;
        const next = new Map(previous);
        next.delete(walkthroughId);
        return next;
      });
    },
    [],
  );

  const recordLoadFailure = useCallback(
    (walkthroughId: string, stage: LoadStage, noAnswer: boolean) => {
      setViewerLoadErrors((previous) => {
        const nextError: WalkthroughViewerLoadError = {
          stage,
          message:
            stage === "initial"
              ? "Couldn’t load this walkthrough."
              : "Some notes and attachments couldn’t load.",
          noAnswer,
        };
        const current = previous.get(walkthroughId);
        if (
          current?.stage === nextError.stage &&
          current.message === nextError.message &&
          current.noAnswer === noAnswer
        ) {
          return previous;
        }
        const next = new Map(previous);
        next.set(walkthroughId, nextError);
        return next;
      });
    },
    [],
  );

  const scheduleLoadRetry = useCallback(
    (walkthroughId: string, stage: LoadStage) => {
      const key = retryKey(walkthroughId, stage);
      if (loadRetryTimersRef.current.has(key)) return;
      const attempt = loadRetryAttemptsRef.current.get(key) ?? 0;
      const delay = LOAD_RETRY_DELAYS_MS[attempt];
      if (delay === undefined) return;
      loadRetryAttemptsRef.current.set(key, attempt + 1);
      const timer = window.setTimeout(() => {
        loadRetryTimersRef.current.delete(key);
        if (stage === "initial") {
          void warmWalkthroughRef.current(walkthroughId);
        } else {
          void loadFullWalkthroughRef.current(walkthroughId);
        }
      }, delay);
      loadRetryTimersRef.current.set(key, timer);
    },
    [],
  );

  const loadFullWalkthrough = useCallback(async (walkthroughId: string) => {
    const current = viewerRegistryRef.current.get(walkthroughId);
    if (!current || current.detailLevel === "full") return;
    if (fullDetailsControllersRef.current.has(walkthroughId)) return;

    const controller = new AbortController();
    fullDetailsControllersRef.current.set(walkthroughId, controller);
    try {
      // The plans and Nodes are already here; ask only for what is missing
      // (KAL-982). A walk that came without plans asks for everything again.
      const response = await fetch(
        `/api/walkthroughs/${walkthroughId}/details?level=${current.floors.length > 0 ? "rest" : "full"}`,
        { signal: controller.signal },
      );
      if (controller.signal.aborted) return;
      if (!response.ok) {
        throw new Error(`Full details request failed (${response.status}).`);
      }
      const payload = (await response.json()) as {
        details?: WalkthroughDetails | WalkthroughRest;
      };
      if (controller.signal.aborted) return;
      const details = payload.details;
      // A server from before KAL-982 answers "rest" with everything.
      const loaded =
        details?.detailLevel === "rest"
          ? Array.isArray(details.mediaAssets) && Array.isArray(details.notes)
          : Array.isArray(details?.floors);
      if (!details || !loaded) {
        throw new Error("Full details response was invalid.");
      }
      if (
        (details.detailLevel !== "full" && details.detailLevel !== "rest") ||
        details.nodeContentAuditComplete !== true
      ) {
        throw new Error("Full details content audit was incomplete.");
      }
      setViewerRegistry((previous) => {
        const next =
          details.detailLevel === "rest"
            ? addWalkthroughRest(previous, details)
            : mergeWalkthroughPayload(previous, details);
        viewerRegistryRef.current = next;
        const merged = next.get(walkthroughId);
        if (merged) {
          window.__walkthroughPayloadRegistry ??= new Map();
          window.__walkthroughPayloadRegistry.set(walkthroughId, merged);
        }
        return next;
      });
      clearLoadFailure(walkthroughId, "full");
    } catch (error) {
      if (!isAbortError(error)) {
        console.warn("[tab-shell:full-details-failed]", {
          walkthroughId,
          error,
        });
        recordLoadFailure(walkthroughId, "full", gotNoAnswer(error));
        scheduleLoadRetry(walkthroughId, "full");
      }
    } finally {
      if (fullDetailsControllersRef.current.get(walkthroughId) === controller) {
        fullDetailsControllersRef.current.delete(walkthroughId);
      }
    }
  }, [clearLoadFailure, recordLoadFailure, scheduleLoadRetry]);

  useEffect(() => {
    loadFullWalkthroughRef.current = loadFullWalkthrough;
  }, [loadFullWalkthrough]);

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
      const existing = viewerRegistryRef.current.get(walkthroughId);
      // Never freeze a 0-floor cached tab: re-check the server when warmed or
      // reactivated so newly added or previously missed floors appear without F5 (#417).
      if (existing && existing.floors.length > 0) return;
      if (warmingControllersRef.current.has(walkthroughId)) return;
      if (goneWalkthroughIdsRef.current.has(walkthroughId)) return;

      const requestedLevel = existing?.detailLevel === "full" ? "full" : "initial";
      const controller = new AbortController();
      warmingControllersRef.current.set(walkthroughId, controller);
      setWarmingWalkthroughIds((previous) => {
        const next = new Set(previous);
        next.add(walkthroughId);
        return next;
      });
      console.log("[tab-shell:warm-start]", { walkthroughId });
      try {
        const response = await fetch(
          `/api/walkthroughs/${walkthroughId}/details?level=${requestedLevel}`,
          { signal: controller.signal },
        );
        if (controller.signal.aborted) return;
        if (isGoneStatus(response.status)) {
          // A stored tab for a walk that is gone, or one this account cannot
          // open (a tab left from another sign-in). The background warm kept
          // asking for it forever (#359). The usual retries still run, since
          // a passing database error also answers 404; after them the tab is
          // dropped and never asked for again. The open tab keeps its "not
          // found" screen so the person sees why.
          // "In Archive" and "another account" are sure answers: no retry.
          const reason = await goneReason(response);
          if (controller.signal.aborted) return;
          const attempts = loadRetryAttemptsRef.current.get(retryKey(walkthroughId, "initial")) ?? 0;
          if (reason === "not-found" && attempts < LOAD_RETRY_DELAYS_MS.length) {
            scheduleLoadRetry(walkthroughId, "initial");
            return;
          }
          console.warn("[tab-shell:warm-gone]", { walkthroughId, status: response.status });
          goneWalkthroughIdsRef.current.add(walkthroughId);
          setGoneWalkthroughs((previous) => new Map(previous).set(walkthroughId, reason));
          clearLoadFailure(walkthroughId, "initial");
          if (activeWalkthroughIdRef.current !== walkthroughId) {
            dispatchWalkthroughEvent("walkthrough.close", { walkthroughId });
          }
          return;
        }
        if (!response.ok) {
          throw new Error(`Initial details request failed (${response.status}).`);
        }
        const payload = (await response.json()) as {
          details?: WalkthroughDetails;
        };
        if (controller.signal.aborted) return;
        if (!payload.details || !Array.isArray(payload.details.floors)) {
          throw new Error("Initial details response was invalid.");
        }
        if (
          requestedLevel === "full" &&
          (payload.details.detailLevel !== "full" ||
            payload.details.nodeContentAuditComplete !== true)
        ) {
          throw new Error("Full details content audit was incomplete.");
        }
        setViewerRegistry((previous) => {
          const next = mergeWalkthroughPayload(previous, payload.details!);
          viewerRegistryRef.current = next;
          const merged = next.get(walkthroughId);
          if (merged) {
            window.__walkthroughPayloadRegistry ??= new Map();
            window.__walkthroughPayloadRegistry.set(walkthroughId, merged);
          }
          return next;
        });
        clearLoadFailure(walkthroughId, "initial");
        if (payload.details.detailLevel === "initial") {
          scheduleFullWalkthrough(walkthroughId);
        }
        console.log("[tab-shell:warm-ready]", { walkthroughId });
      } catch (error) {
        if (!isAbortError(error)) {
          console.warn("[tab-shell:warm-failed]", { walkthroughId, error });
          recordLoadFailure(walkthroughId, "initial", gotNoAnswer(error));
          scheduleLoadRetry(walkthroughId, "initial");
        }
      } finally {
        if (warmingControllersRef.current.get(walkthroughId) === controller) {
          warmingControllersRef.current.delete(walkthroughId);
        }
        setWarmingWalkthroughIds((previous) => {
          if (!previous.has(walkthroughId)) return previous;
          const next = new Set(previous);
          next.delete(walkthroughId);
          return next;
        });
      }
    },
    [
      clearLoadFailure,
      recordLoadFailure,
      scheduleFullWalkthrough,
      scheduleLoadRetry,
    ],
  );

  useEffect(() => {
    warmWalkthroughRef.current = warmWalkthrough;
  }, [warmWalkthrough]);

  // Switching back to a cached tab with 0 floors re-checks the server once so
  // plans added since the empty cache appear immediately without F5 (#417).
  useEffect(() => {
    if (!activeWalkthroughId) return;
    // Its tab pressed again: ask again, it may be back from Archive.
    if (goneWalkthroughIdsRef.current.has(activeWalkthroughId)) {
      forgetGone(activeWalkthroughId);
      void warmWalkthrough(activeWalkthroughId);
      return;
    }
    const cached = viewerRegistryRef.current.get(activeWalkthroughId);
    if (!cached || cached.floors.length > 0) return;
    void warmWalkthrough(activeWalkthroughId);
  }, [activeWalkthroughId, forgetGone, warmWalkthrough]);

  const retryWalkthrough = useCallback(
    async (walkthroughId: string) => {
      const cached = viewerRegistryRef.current.get(walkthroughId);
      const currentErrorStage = viewerLoadErrorsRef.current.get(walkthroughId)?.stage;
      const stage: LoadStage =
        !cached ||
        currentErrorStage === "initial" ||
        (cached.detailLevel === "full" && cached.floors.length === 0)
          ? "initial"
          : "full";
      const key = retryKey(walkthroughId, stage);
      const timer = loadRetryTimersRef.current.get(key);
      if (timer !== undefined) window.clearTimeout(timer);
      loadRetryTimersRef.current.delete(key);
      loadRetryAttemptsRef.current.delete(key);
      // "Try again" is the person asking: ask the server once more.
      forgetGone(walkthroughId);
      if (stage === "full") {
        await loadFullWalkthrough(walkthroughId);
      } else {
        await warmWalkthrough(walkthroughId);
      }
    },
    [forgetGone, loadFullWalkthrough, warmWalkthrough],
  );

  const closeWalkthroughViewer = useCallback((walkthroughId: string) => {
    forgetGone(walkthroughId);
    warmingControllersRef.current.get(walkthroughId)?.abort();
    warmingControllersRef.current.delete(walkthroughId);
    fullDetailsControllersRef.current.get(walkthroughId)?.abort();
    fullDetailsControllersRef.current.delete(walkthroughId);
    const fullDetailsTimer = fullDetailsTimersRef.current.get(walkthroughId);
    if (fullDetailsTimer !== undefined) window.clearTimeout(fullDetailsTimer);
    fullDetailsTimersRef.current.delete(walkthroughId);
    for (const stage of ["initial", "full"] as const) {
      const key = retryKey(walkthroughId, stage);
      const retryTimer = loadRetryTimersRef.current.get(key);
      if (retryTimer !== undefined) window.clearTimeout(retryTimer);
      loadRetryTimersRef.current.delete(key);
      loadRetryAttemptsRef.current.delete(key);
    }
    window.__walkthroughPayloadRegistry?.delete(walkthroughId);
    stopComments(walkthroughId);
    for (const key of assetUrlRefreshLastAttemptRef.current.keys()) {
      if (key.startsWith(`${walkthroughId}:`)) {
        assetUrlRefreshLastAttemptRef.current.delete(key);
      }
    }
    setWarmingWalkthroughIds((previous) => {
      if (!previous.has(walkthroughId)) return previous;
      const next = new Set(previous);
      next.delete(walkthroughId);
      return next;
    });
    setViewerRegistry((previous) => {
      if (!previous.has(walkthroughId)) return previous;
      const next = new Map(previous);
      next.delete(walkthroughId);
      viewerRegistryRef.current = next;
      return next;
    });
    setViewerLoadErrors((previous) => {
      if (!previous.has(walkthroughId)) return previous;
      const next = new Map(previous);
      next.delete(walkthroughId);
      return next;
    });
  }, [forgetGone]);

  // Moved to Archive with its tab open: the tab must not go on showing a page
  // you can mark up. It stays, and says the document is in Archive. Pressing
  // it asks the server again, so a restored document opens as before.
  useEffect(
    () =>
      addWalkthroughEventListener("walkthrough.archived", (event) => {
        const walkthroughId = event.detail?.walkthroughId;
        if (!walkthroughId) return;
        closeWalkthroughViewer(walkthroughId);
        goneWalkthroughIdsRef.current.add(walkthroughId);
        setGoneWalkthroughs((previous) => new Map(previous).set(walkthroughId, "archived"));
      }),
    [closeWalkthroughViewer],
  );

  useEffect(() => {
    if (!activeWalkthroughId || !viewerRegistry.has(activeWalkthroughId)) return;
    const nextTab = tabs.find(
      (tab) =>
        tab.kind === "walkthrough" &&
        tab.walkthroughId !== activeWalkthroughId &&
        !viewerRegistry.has(tab.walkthroughId) &&
        !warmingControllersRef.current.has(tab.walkthroughId) &&
        !goneWalkthroughIdsRef.current.has(tab.walkthroughId),
    );
    if (!nextTab || nextTab.kind !== "walkthrough") return;

    const timer = window.setTimeout(() => {
      void warmWalkthrough(nextTab.walkthroughId);
    }, BACKGROUND_WARM_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [activeWalkthroughId, tabs, viewerRegistry, warmWalkthrough]);

  useEffect(() => {
    function onPayload(event: WalkthroughBrowserEvent<"walkthrough.payload">) {
      if (!event.detail) return;
      setViewerRegistry((previous) => {
        const next = mergeWalkthroughPayload(previous, event.detail);
        viewerRegistryRef.current = next;
        return next;
      });
      clearLoadFailure(event.detail.id, "initial");
      if (event.detail.detailLevel === "initial") {
        scheduleFullWalkthrough(event.detail.id);
      }
    }
    function onNodeTypeUpdated(
      event: WalkthroughBrowserEvent<"walkthrough.nodeType.updated">,
    ) {
      if (!event.detail) return;
      setViewerRegistry((previous) =>
        applyNodeTypePatchToRegistry(previous, event.detail),
      );
    }

    const removePayload = addWalkthroughEventListener(
      "walkthrough.payload",
      onPayload,
    );
    const removeNodeType = addWalkthroughEventListener(
      "walkthrough.nodeType.updated",
      onNodeTypeUpdated,
    );
    const removeNodeTypeCreated = addWalkthroughEventListener(
      "walkthrough.nodeType.created",
      (event) => {
        const { walkthroughId, nodeType } = event.detail;
        // The payload kept for later loads gets it too, or the next load
        // step would drop it again.
        const cached = window.__walkthroughPayloadRegistry;
        if (cached) {
          const next = addNodeTypeToRegistry(cached, walkthroughId, nodeType).get(walkthroughId);
          if (next) cached.set(walkthroughId, next);
        }
        setViewerRegistry((previous) => {
          const next = addNodeTypeToRegistry(previous, walkthroughId, nodeType);
          viewerRegistryRef.current = next;
          return next;
        });
      },
    );
    async function reloadContent(walkthroughId: string | undefined) {
      if (!walkthroughId || !viewerRegistryRef.current.has(walkthroughId)) return;
      try {
        const response = await fetch(
          `/api/walkthroughs/${walkthroughId}/details?level=full`,
        );
        if (!response.ok) throw new Error(`Details request failed (${response.status}).`);
        const payload = (await response.json()) as { details?: WalkthroughDetails };
        const details = payload.details;
        if (details?.detailLevel !== "full" || details.nodeContentAuditComplete !== true) {
          throw new Error("Details response was incomplete.");
        }
        window.__walkthroughPayloadRegistry?.set(walkthroughId, details);
        setViewerRegistry((previous) => {
          const next = replaceWalkthroughContent(previous, details);
          viewerRegistryRef.current = next;
          return next;
        });
      } catch (error) {
        // The change is saved; it shows on the next load.
        console.warn("[tab-shell:content-reload-failed]", { walkthroughId, error });
      }
    }
    const removeContentReload = addWalkthroughEventListener(
      "walkthrough.content.reload",
      (event) => void reloadContent(event.detail?.walkthroughId),
    );
    const removeContentLive = addWalkthroughEventListener(
      "walkthrough.content.live",
      ({ detail: { walkthroughId, ...content } }) => {
        const cached = window.__walkthroughPayloadRegistry?.get(walkthroughId);
        if (cached) window.__walkthroughPayloadRegistry?.set(walkthroughId, withLiveContent(cached, content));
        setViewerRegistry((previous) => {
          const details = previous.get(walkthroughId);
          if (!details) return previous;
          const next = new Map(previous).set(walkthroughId, withLiveContent(details, content));
          viewerRegistryRef.current = next;
          return next;
        });
      },
    );
    const removeTemplatesChanged = addWalkthroughEventListener(
      "walkthrough.templates.changed",
      () => {
        for (const walkthroughId of viewerRegistryRef.current.keys()) {
          void reloadContent(walkthroughId);
        }
      },
    );
    // Tabs take their names from this cache whenever it changes, so a rename
    // must land here too, or the next load step puts the old name back.
    const removeRenamed = addWalkthroughEventListener("walkthrough.renamed", (event) => {
      const detail = event.detail;
      if (!detail) return;
      const cached = window.__walkthroughPayloadRegistry?.get(detail.walkthroughId);
      if (cached) {
        window.__walkthroughPayloadRegistry?.set(detail.walkthroughId, {
          ...cached,
          name: detail.name,
        });
      }
      setViewerRegistry((previous) => {
        const current = previous.get(detail.walkthroughId);
        if (!current || current.name === detail.name) return previous;
        const next = new Map(previous);
        next.set(detail.walkthroughId, { ...current, name: detail.name });
        viewerRegistryRef.current = next;
        return next;
      });
    });
    for (const details of window.__walkthroughPayloadRegistry?.values() ?? []) {
      onPayload(createWalkthroughEvent("walkthrough.payload", details));
    }
    return () => {
      removePayload();
      removeNodeType();
      removeNodeTypeCreated();
      removeContentReload();
      removeContentLive();
      removeTemplatesChanged();
      removeRenamed();
    };
  }, [clearLoadFailure, scheduleFullWalkthrough]);

  useEffect(() => {
    const warmingControllers = warmingControllersRef.current;
    const fullDetailsControllers = fullDetailsControllersRef.current;
    const fullDetailsTimers = fullDetailsTimersRef.current;
    const loadRetryTimers = loadRetryTimersRef.current;
    const loadRetryAttempts = loadRetryAttemptsRef.current;
    return () => {
      for (const controller of warmingControllers.values()) controller.abort();
      for (const controller of fullDetailsControllers.values()) controller.abort();
      for (const timer of fullDetailsTimers.values()) window.clearTimeout(timer);
      for (const timer of loadRetryTimers.values()) window.clearTimeout(timer);
      warmingControllers.clear();
      fullDetailsControllers.clear();
      fullDetailsTimers.clear();
      loadRetryTimers.clear();
      loadRetryAttempts.clear();
    };
  }, []);

  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        setAssetUrlRefreshTick((tick) => tick + 1);
      }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () =>
      document.removeEventListener("visibilitychange", onVisibilityChange);
  }, []);

  useEffect(() => {
    if (document.visibilityState !== "visible") return;

    const nowMs = Date.now();
    for (const [walkthroughId, details] of viewerRegistry) {
      const storagePaths = collectExpiringAssetStoragePaths(details, nowMs);
      if (storagePaths.length === 0) continue;

      const refreshKey = `${walkthroughId}:${[...storagePaths].sort().join("\n")}`;
      if (refreshingAssetUrlKeysRef.current.has(refreshKey)) continue;
      const lastAttemptAt = assetUrlRefreshLastAttemptRef.current.get(refreshKey) ?? 0;
      if (nowMs - lastAttemptAt < MIN_ASSET_URL_REFRESH_COOLDOWN_MS) continue;

      assetUrlRefreshLastAttemptRef.current.set(refreshKey, nowMs);
      refreshingAssetUrlKeysRef.current.add(refreshKey);
      void refreshWalkthroughViewerAssetUrls(walkthroughId, storagePaths)
        .then((refreshedUrls) => {
          setViewerRegistry((previous) => {
            const next = applyRefreshedAssetUrlsToRegistry(
              previous,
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
        .catch((error) => {
          console.warn("[tab-shell:asset-url-refresh-failed]", {
            walkthroughId,
            error,
          });
        })
        .finally(() => {
          refreshingAssetUrlKeysRef.current.delete(refreshKey);
        });
    }

    const nextRefreshDelayMs = nextAssetUrlRefreshDelayMs(
      viewerRegistry.values(),
      nowMs,
    );
    if (nextRefreshDelayMs === null) return;
    const timer = window.setTimeout(() => {
      if (document.visibilityState === "visible") {
        setAssetUrlRefreshTick((tick) => tick + 1);
      }
    }, nextRefreshDelayMs);
    return () => window.clearTimeout(timer);
  }, [assetUrlRefreshTick, viewerRegistry]);

  const mountedViewerEntries = useMemo(
    () => Array.from(viewerRegistry.entries()),
    [viewerRegistry],
  );

  return {
    viewerRegistry,
    viewerLoadErrors,
    goneWalkthroughs,
    warmingWalkthroughIds,
    mountedViewerEntries,
    warmWalkthrough,
    retryWalkthrough,
    closeWalkthroughViewer,
  };
}
