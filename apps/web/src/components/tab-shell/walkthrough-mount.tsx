"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { readViewerSession } from "@/components/viewer/viewer-session";
import { MAX_SCALE, MIN_SCALE } from "@/components/viewer/viewer-transform";
import { dispatchWalkthroughEvent } from "@/lib/walkthrough-events";
import { gotNoAnswer, loadFailureWords } from "@/lib/desktop/desktop-app";
import { markWalkthroughOpened } from "@/lib/walkthrough-opened";
import type { WalkthroughDetails } from "@/lib/walkthroughs";
import { readWalkthroughPreviewUrl } from "@/lib/walkthrough-preview-handoff";
import {
  initialWalkthroughDetailsUrl,
  takePrefetchedWalkthroughDetails,
} from "@/lib/walkthrough-open-warmup";
import { WalkthroughLoading } from "./walkthrough-loading";
import {
  WalkthroughLoadFailure,
  WalkthroughWrongAccount,
} from "./walkthrough-load-failure";
import {
  selectedBootstrapPreview,
  withBootstrapPreviewUrl,
} from "./walkthrough-bootstrap-preview";

declare global {
  interface Window {
    __walkthroughPayloadRegistry?: Map<string, WalkthroughDetails>;
  }
}

type LoadState =
  | { status: "loading"; walkthroughId: string }
  | { status: "ready"; walkthroughId: string; details: WalkthroughDetails }
  | { status: "not-found"; walkthroughId: string }
  | { status: "wrong-account"; walkthroughId: string }
  | { status: "archived"; walkthroughId: string }
  | { status: "error"; walkthroughId: string; noAnswer: boolean };

type PreviewState =
  | { status: "loading"; walkthroughId: string }
  | { status: "ready"; walkthroughId: string; objectUrl: string }
  | { status: "missing"; walkthroughId: string };

const PREVIEW_FETCH_TIMEOUT_MS = 1_000;

export function WalkthroughMount({ walkthroughId }: { walkthroughId: string }) {
  const previewUrl = `/api/walkthroughs/${encodeURIComponent(walkthroughId)}/first-page-preview`;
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
  const [previewState, setPreviewState] = useState<PreviewState>({
    status: "loading",
    walkthroughId,
  });
  const previewHandedOffRef = useRef(false);
  const currentLoadState =
    loadState.walkthroughId === walkthroughId
      ? loadState
      : ({ status: "loading", walkthroughId } satisfies LoadState);
  const readyDetails =
    currentLoadState.status === "ready" ? currentLoadState.details : null;
  const restoredPreview = useMemo(
    () =>
      restoredPageKey && readyDetails
        ? selectedBootstrapPreview(readyDetails, restoredPageKey)
        : null,
    [readyDetails, restoredPageKey],
  );
  const currentPreviewState =
    previewState.walkthroughId === walkthroughId
      ? previewState
      : ({ status: "loading", walkthroughId } satisfies PreviewState);
  const effectivePreviewState = useMemo(
    () =>
      restoredPageKey && readyDetails && !restoredPreview
        ? ({ status: "missing", walkthroughId } satisfies PreviewState)
        : currentPreviewState,
    [currentPreviewState, readyDetails, restoredPageKey, restoredPreview, walkthroughId],
  );

  useEffect(() => {
    previewHandedOffRef.current = false;
  }, [walkthroughId]);

  useEffect(() => {
    const controller = new AbortController();

    async function load() {
      try {
        const response = await (takePrefetchedWalkthroughDetails(
          walkthroughId,
        ) ??
          fetch(initialWalkthroughDetailsUrl(walkthroughId), {
            signal: controller.signal,
          }));
        if (response.status === 404) {
          const body = (await response.json().catch(() => null)) as {
            reason?: string;
          } | null;
          if (controller.signal.aborted) return;
          setLoadState({
            status:
              body?.reason === "wrong_account"
                ? "wrong-account"
                : body?.reason === "archived"
                  ? "archived"
                  : "not-found",
            walkthroughId,
          });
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
        setLoadState({ status: "error", walkthroughId, noAnswer: gotNoAnswer(error) });
      }
    }

    void load();
    return () => controller.abort();
  }, [attempt, walkthroughId]);

  // Home's Last opened (KAL-907 round 4): once per opening, after the
  // walkthrough loaded, so a failed or wrong-account load writes nothing.
  const openedIdRef = useRef<string | null>(null);
  const readyId = readyDetails?.id ?? null;
  useEffect(() => {
    if (!readyId || openedIdRef.current === readyId) return;
    openedIdRef.current = readyId;
    void markWalkthroughOpened(readyId);
  }, [readyId]);

  useEffect(() => {
    if (restoredPageKey) return;
    return fetchPreviewBlob({
      walkthroughId,
      url: readWalkthroughPreviewUrl(walkthroughId) ?? previewUrl,
      setPreviewState,
      handedOffRef: previewHandedOffRef,
    });
  }, [previewUrl, restoredPageKey, walkthroughId]);

  useEffect(() => {
    if (!restoredPageKey || !restoredPreview) return;
    return fetchPreviewBlob({
      walkthroughId,
      url: restoredPreview.asset.preview!.url,
      setPreviewState,
      handedOffRef: previewHandedOffRef,
    });
  }, [restoredPageKey, restoredPreview, walkthroughId]);

  useEffect(() => {
    if (!readyDetails || effectivePreviewState.status === "loading") return;
    const deliveredDetails =
      effectivePreviewState.status === "ready"
        ? withBootstrapPreviewUrl(
            readyDetails,
            restoredPageKey,
            effectivePreviewState.objectUrl,
          )
        : readyDetails;
    if (effectivePreviewState.status === "ready") {
      previewHandedOffRef.current = true;
    }
    let cancelled = false;
    const deliver = () => {
      if (cancelled) return;
      (window.__walkthroughPayloadRegistry ??= new Map()).set(
        deliveredDetails.id,
        deliveredDetails,
      );
      dispatchWalkthroughEvent("walkthrough.payload", deliveredDetails);
    };
    deliver();
    const timer = window.setTimeout(deliver, 0);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [effectivePreviewState, readyDetails, restoredPageKey]);

  if (currentLoadState.status === "not-found") {
    return (
      <WalkthroughLoadFailure
        title="Walkthrough not found"
        message="It may have been deleted, or you may not have access."
        homeLink
      />
    );
  }
  if (currentLoadState.status === "archived") {
    return (
      <WalkthroughLoadFailure
        title="This walkthrough is in Archive"
        message="Restore it from Archive to open it again. Only its owner can."
        homeLink
      />
    );
  }
  if (currentLoadState.status === "wrong-account") {
    return <WalkthroughWrongAccount walkthroughId={walkthroughId} />;
  }
  if (currentLoadState.status === "error") {
    return (
      <WalkthroughLoadFailure
        {...loadFailureWords(currentLoadState.noAnswer, {
          title: "Couldn’t load walkthrough",
          message: "Try the request again.",
        })}
        onRetry={() => {
          setLoadState({ status: "loading", walkthroughId });
          setAttempt((value) => value + 1);
        }}
      />
    );
  }
  return (
    <WalkthroughLoading
      previewUrl={
        effectivePreviewState.status === "ready"
          ? effectivePreviewState.objectUrl
          : undefined
      }
    />
  );
}

function fetchPreviewBlob({
  walkthroughId,
  url,
  setPreviewState,
  handedOffRef,
}: {
  walkthroughId: string;
  url: string;
  setPreviewState: (state: PreviewState) => void;
  handedOffRef: { current: boolean };
}) {
  const controller = new AbortController();
  let objectUrl: string | null = null;
  let finished = false;
  const timeoutId = window.setTimeout(() => {
    if (finished) return;
    finished = true;
    controller.abort();
    setPreviewState({ status: "missing", walkthroughId });
  }, PREVIEW_FETCH_TIMEOUT_MS);
  void fetch(url, { signal: controller.signal })
    .then(async (response) => {
      if (finished) return;
      if (!response.ok) {
        finished = true;
        window.clearTimeout(timeoutId);
        setPreviewState({ status: "missing", walkthroughId });
        return;
      }
      const blob = await response.blob();
      if (finished) return;
      finished = true;
      window.clearTimeout(timeoutId);
      objectUrl = URL.createObjectURL(blob);
      setPreviewState({ status: "ready", walkthroughId, objectUrl });
    })
    .catch((error: unknown) => {
      if (controller.signal.aborted) return;
      finished = true;
      window.clearTimeout(timeoutId);
      console.error("[walkthrough] preview:failed", error);
      setPreviewState({ status: "missing", walkthroughId });
    });
  return () => {
    finished = true;
    window.clearTimeout(timeoutId);
    controller.abort();
    if (objectUrl && !handedOffRef.current) URL.revokeObjectURL(objectUrl);
  };
}
