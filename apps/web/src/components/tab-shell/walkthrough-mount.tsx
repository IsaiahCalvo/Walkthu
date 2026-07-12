"use client";

import { useEffect, useState } from "react";
import { dispatchWalkthroughEvent } from "@/lib/walkthrough-events";
import type { WalkthroughDetails } from "@/lib/walkthroughs";
import { WalkthroughLoading } from "./walkthrough-loading";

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

export function WalkthroughMount({
  walkthroughId,
}: {
  walkthroughId: string;
}) {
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
    const details = readyDetails;
    let cancelled = false;
    const deliver = () => {
      if (cancelled) return;
      (window.__walkthroughPayloadRegistry ??= new Map()).set(
        details.id,
        details,
      );
      dispatchWalkthroughEvent("walkthrough.payload", details);
    };
    deliver();
    const id = window.setTimeout(deliver, 0);
    return () => {
      cancelled = true;
      window.clearTimeout(id);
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
        title="Couldn&apos;t load walkthrough"
        message="Try the request again."
        onRetry={() => {
          setLoadState({ status: "loading", walkthroughId });
          setAttempt((value) => value + 1);
        }}
      />
    );
  }
  return <WalkthroughLoading />;
}

function WalkthroughLoadFailure({
  title,
  message,
  onRetry,
}: {
  title: string;
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div className="flex h-full items-center justify-center bg-[var(--bg-canvas)] px-6">
      <div role="alert" className="max-w-md text-center">
        <h1 className="text-lg font-semibold text-[var(--text-primary)]">
          {title}
        </h1>
        <p className="mt-2 text-sm text-[var(--text-muted)]">{message}</p>
        {onRetry ? (
          <button
            type="button"
            className="mt-4 rounded border border-[var(--border-2)] px-3 py-1.5 text-sm text-[var(--text-primary)]"
            onClick={onRetry}
          >
            Retry
          </button>
        ) : null}
      </div>
    </div>
  );
}
