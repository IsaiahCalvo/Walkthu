"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import type { PublicShareWalkthrough } from "@/lib/public-share-walkthrough";
import { WalkthroughLoading } from "@/components/tab-shell/walkthrough-loading";

const WalkthroughViewer = dynamic(
  () =>
    import("./walkthrough-viewer").then((module) => module.WalkthroughViewer),
  { ssr: false, loading: () => <WalkthroughLoading /> },
);

type LoadState =
  | { status: "loading"; token: string }
  | { status: "ready"; token: string; data: PublicShareWalkthrough }
  | { status: "not-found"; token: string }
  | { status: "error"; token: string };

export function SharedWalkthroughBootstrap({ token }: { token: string }) {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<LoadState>({ status: "loading", token });
  const currentState =
    state.token === token
      ? state
      : ({ status: "loading", token } satisfies LoadState);

  useEffect(() => {
    const controller = new AbortController();

    async function load() {
      try {
        const response = await fetch(
          `/api/shared/${encodeURIComponent(token)}/details`,
          { signal: controller.signal },
        );
        if (response.status === 404) {
          setState({ status: "not-found", token });
          return;
        }
        if (!response.ok) throw new Error("Shared walkthrough request failed.");
        const data = (await response.json()) as PublicShareWalkthrough;
        if (controller.signal.aborted) return;
        if (!data.details?.id || !data.linkMeta) {
          throw new Error("Shared walkthrough response was invalid.");
        }
        setState({ status: "ready", token, data });
      } catch (error) {
        if (controller.signal.aborted) return;
        console.error("[share] bootstrap:failed", error);
        setState({ status: "error", token });
      }
    }

    void load();
    return () => controller.abort();
  }, [attempt, token]);

  if (currentState.status === "loading") return <WalkthroughLoading />;
  if (currentState.status === "not-found") {
    return (
      <ShareLoadFailure
        title="Shared walkthrough not found"
        message="This link may be invalid, expired, or revoked."
      />
    );
  }
  if (currentState.status === "error") {
    return (
      <ShareLoadFailure
        title="Couldn&apos;t load shared walkthrough"
        message="Try the request again."
        onRetry={() => {
          setState({ status: "loading", token });
          setAttempt((value) => value + 1);
        }}
      />
    );
  }
  return (
    <WalkthroughViewer
      initialData={currentState.data.details}
      mode="readonly"
      shareCreatedAt={currentState.data.linkMeta.createdAt}
      shareExpiresAt={currentState.data.linkMeta.expiresAt}
    />
  );
}

function ShareLoadFailure({
  title,
  message,
  onRetry,
}: {
  title: string;
  message: string;
  onRetry?: () => void;
}) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-[var(--bg-canvas)] px-6">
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
    </main>
  );
}
