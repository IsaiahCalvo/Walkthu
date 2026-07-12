"use client";

import { useEffect, useState } from "react";
import AppLoading from "@/app/loading";
import type { WalkthroughListPage } from "@/lib/walkthroughs";
import type { SettingsUser } from "./home/home-types";
import { HomeTabContent } from "./home-tab-content";

type HomeBootstrapData = WalkthroughListPage & { templateCount: number };

type HomeBootstrapState =
  | { status: "loading" }
  | { status: "ready"; data: HomeBootstrapData }
  | { status: "error" };

export function HomeBootstrap({ user }: { user: SettingsUser }) {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<HomeBootstrapState>({ status: "loading" });

  useEffect(() => {
    const controller = new AbortController();

    async function load() {
      try {
        const response = await fetch("/api/walkthroughs/home?bootstrap=1", {
          signal: controller.signal,
        });
        if (!response.ok) throw new Error("Home bootstrap request failed.");
        const data = (await response.json()) as HomeBootstrapData;
        if (controller.signal.aborted) return;
        setState({ status: "ready", data });
      } catch (error) {
        if (controller.signal.aborted) return;
        console.error("[home] bootstrap:failed", error);
        setState({ status: "error" });
      }
    }

    void load();
    return () => controller.abort();
  }, [attempt]);

  if (state.status === "loading") return <AppLoading />;
  if (state.status === "error") {
    return (
      <div className="flex h-full items-center justify-center bg-[var(--bg-canvas)]">
        <div role="alert" className="text-center text-sm text-[var(--text-muted)]">
          <p>Couldn&apos;t load Home.</p>
          <button
            type="button"
            className="mt-3 rounded border border-[var(--border-2)] px-3 py-1.5 text-[var(--text-primary)]"
            onClick={() => {
              setState({ status: "loading" });
              setAttempt((value) => value + 1);
            }}
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  return (
    <HomeTabContent
      user={user}
      walkthroughs={state.data.walkthroughs}
      initialWalkthroughPageInfo={state.data.pageInfo}
      initialTemplateCount={state.data.templateCount}
      initialWorkspace={null}
    />
  );
}
