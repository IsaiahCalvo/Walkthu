"use client";

import { useEffect, useMemo, useState } from "react";
import { preload } from "react-dom";
import { warmWalkthroughViewer } from "./deferred-walkthrough-viewer";
import { readViewerSession } from "@/components/viewer/viewer-session";
import { MAX_SCALE, MIN_SCALE } from "@/components/viewer/viewer-transform";
import { dispatchWalkthroughEvent } from "@/lib/walkthrough-events";
import type { WalkthroughDetails } from "@/lib/walkthroughs";
import { WalkthroughLoading } from "./walkthrough-loading";
import { WalkthroughLoadFailure } from "./walkthrough-load-failure";


declare global {
  interface Window {
    __walkthroughPayloadRegistry?: Map<string, WalkthroughDetails>;
  }
}

type LoadState =
  | { status: "loading"; walkthroughId: string }
  | { status: "ready"; walkthroughId: string; details: WalkthroughDetails }
  | { status: "not-found"; walkthroughId: string }
  | { status: "error"; walkthroughId: string };

export function WalkthroughMount({ walkthroughId }: { walkthroughId: string }) {
  const restoredPageKey = useMemo(
    () =>
      readViewerSession(walkthroughId, {
        min: MIN_SCALE,
        max: MAX_SCALE,
      })?.activePageKey ?? null,
    [walkthroughId],
  );
  const [attempt, setAttempt] = useState(0);
  const [loadState, setLoadState] = useState<LoadState>({
    status: "loading",
    walkthroughId,
  });
  const currentLoadState =
    loadState.walkthroughId === walkthroughId
      ? loadState
      : ({ status: "loading", walkthroughId } satisfies LoadState);
  const readyDetails =
    currentLoadState.status === "ready" ? currentLoadState.details : null;
  useEffect(() => {
    warmWalkthroughViewer();
  }, [walkthroughId]);

  useEffect(() => {
    const floorId = restoredPageKey?.split(":", 1)[0];
    const floor = floorId ? readyDetails?.floors.find(floor => floor.id === floorId) : readyDetails?.floors[0];
    const asset = floor?.floor_assets.find(asset => asset.id === floor.active_asset_id);
    if (asset?.format === "pdf" && asset.signedUrl) {
      preload(asset.signedUrl, { as: "fetch", crossOrigin: "anonymous", type: "application/pdf" });
    }
  }, [readyDetails, restoredPageKey]);

  useEffect(() => {
    const controller = new AbortController();

    async function load() {
      try {
        const response = await fetch(
          `/api/walkthroughs/${encodeURIComponent(walkthroughId)}/details?level=initial`,
          { signal: controller.signal },
        );
        if (response.status === 404) {
          setLoadState({ status: "not-found", walkthroughId });
          return;
        }
        if (!response.ok) throw new Error("Walkthrough request failed.");
        const payload = (await response.json()) as {
          details?: WalkthroughDetails;
        };
        if (controller.signal.aborted) return;
        if (!payload.details || payload.details.id !== walkthroughId) {
          throw new Error("Walkthrough response was invalid.");
        }
        setLoadState({
          status: "ready",
          walkthroughId,
          details: payload.details,
        });
      } catch (error) {
        if (controller.signal.aborted) return;
        console.error("[walkthrough] bootstrap:failed", error);
        setLoadState({ status: "error", walkthroughId });
      }
    }

    void load();
    return () => controller.abort();
  }, [attempt, walkthroughId]);

  useEffect(() => {
    if (!readyDetails) return;
    let cancelled = false;
    const deliver = () => {
      if (cancelled) return;
      (window.__walkthroughPayloadRegistry ??= new Map()).set(
        readyDetails.id,
        readyDetails,
      );
      dispatchWalkthroughEvent("walkthrough.payload", readyDetails);
    };
    deliver();
    const timer = window.setTimeout(deliver, 0);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [readyDetails]);

  if (currentLoadState.status === "not-found") {
    return (
      <WalkthroughLoadFailure
        title="Walkthrough not found"
        message="It may have been deleted, or you may not have access."
      />
    );
  }
  if (currentLoadState.status === "error") {
    return (
      <WalkthroughLoadFailure
        title="Couldn’t load walkthrough"
        message="Try the request again."
        onRetry={() => {
          setLoadState({ status: "loading", walkthroughId });
          setAttempt((value) => value + 1);
        }}
      />
    );
  }
  return <WalkthroughLoading walkthroughId={walkthroughId} />;
}
