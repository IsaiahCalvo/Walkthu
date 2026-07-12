"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import dynamic from "next/dynamic";
import { useTabState } from "./tab-state";
import { RestorePrompt } from "./restore-prompt";
import { TabStrip } from "./tab-strip";
import type { AccountPlan, BillingPlanId } from "@/lib/account-plan";
import { recordBrowserMetricEnd } from "@/lib/performance/browser-metrics";
import type { UserPreferences } from "@/lib/user-preferences";
import { useDisableNativeZoom } from "./use-disable-native-zoom";
import { useHomeStatDeltas } from "./use-home-stat-deltas";
import { useTabActivation } from "./use-tab-activation";
import { useTabShellHydration } from "./use-tab-shell-hydration";
import { useTabShellPreferences } from "./use-tab-shell-preferences";
import { useWalkthroughViewerRegistry } from "./use-walkthrough-viewer-registry";
import { closeTabAndViewer } from "./tab-shell-close";

const WalkthroughViewer = dynamic(
  () =>
    import("@/components/viewer/walkthrough-viewer").then(
      (mod) => mod.WalkthroughViewer,
    ),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-full w-full items-center justify-center bg-[var(--bg-canvas)] text-sm text-[var(--text-muted)]">
        Loading walkthrough...
      </div>
    ),
  },
);

function preloadWalkthroughViewer() {
  void import("@/components/viewer/walkthrough-viewer");
}

type Props = {
  user: {
    id: string;
    email: string | null;
    displayName: string | null;
    accountPlan: AccountPlan;
    billingPlanId: BillingPlanId;
    preferences: UserPreferences;
  };
  children: React.ReactNode;
};

export function TabShell({ user, children }: Props) {
  const tab = useTabState();
  const router = useRouter();
  const pathname = usePathname();
  const preferences = useTabShellPreferences(user.preferences);
  const activeTab = tab.tabs[tab.activeIndex];
  const activeWalkthroughId =
    activeTab?.kind === "walkthrough" ? activeTab.walkthroughId : null;

  const {
    viewerRegistry,
    mountedViewerEntries,
    warmWalkthrough,
    closeWalkthroughViewer,
  } = useWalkthroughViewerRegistry({
    tabs: tab.tabs,
    activeWalkthroughId,
  });
  const [cachedHomeChildren, setCachedHomeChildren] =
    useState<React.ReactNode | null>(() => (pathname === "/" ? children : null));
  const previousPathnameRef = useRef(pathname);

  const hasActiveWalkthroughViewer =
    activeWalkthroughId !== null && viewerRegistry.has(activeWalkthroughId);
  const hasCachedHome = cachedHomeChildren !== null;
  const routeContent =
    !activeWalkthroughId && hasCachedHome
      ? cachedHomeChildren
      : activeWalkthroughId && hasActiveWalkthroughViewer
        ? cachedHomeChildren
        : children;

  useHomeStatDeltas();
  useDisableNativeZoom();

  useEffect(() => {
    const previousPathname = previousPathnameRef.current;
    previousPathnameRef.current = pathname;
    if (pathname === "/") {
      // Cache the loaded Home route so switching back from an open walkthrough
      // can show it immediately instead of waiting on another server fetch. A
      // native-history return changes pathname before Next replaces route
      // children, so retain an existing Home tree across that transition.
      setCachedHomeChildren((cachedHome) =>
        previousPathname !== "/" && cachedHome !== null
          ? cachedHome
          : children,
      );
    }
  }, [children, pathname]);

  useEffect(() => {
    if (!activeWalkthroughId || hasCachedHome || !hasActiveWalkthroughViewer) {
      return;
    }
    const timer = window.setTimeout(() => router.prefetch("/"), 1_000);
    return () => window.clearTimeout(timer);
  }, [
    activeWalkthroughId,
    hasActiveWalkthroughViewer,
    hasCachedHome,
    router,
  ]);

  const { hydratedTabsRef } = useTabShellHydration({
    applyHydratedTabs: tab.applyHydratedTabs,
  });
  const { activateHome, activateWalkthrough } = useTabActivation({
    tab,
    router,
    hasCachedHome,
    viewerRegistry,
    warmWalkthrough,
    closeWalkthroughViewer,
    preloadWalkthroughViewer,
  });

  function closeTab(index: number) {
    closeTabAndViewer({
      tabs: tab.tabs,
      activeIndex: tab.activeIndex,
      closingIndex: index,
      closeTab: tab.closeTab,
      closeWalkthroughViewer,
      activateHome,
      activateWalkthrough,
    });
  }

  useEffect(() => {
    if (activeWalkthroughId) {
      if (!hasActiveWalkthroughViewer) return;
      recordBrowserMetricEnd("tab.switch", `walkthrough:${activeWalkthroughId}`, {
        targetKind: "walkthrough",
        walkthroughId: activeWalkthroughId,
        cached: true,
      });
      return;
    }

    if (!hasCachedHome) return;
    recordBrowserMetricEnd("tab.switch", "home", {
      targetKind: "home",
      cached: true,
    });
  }, [activeWalkthroughId, hasActiveWalkthroughViewer, hasCachedHome]);

  return (
    <div
      data-testid="tab-shell"
      className="flex h-screen min-h-0 flex-col bg-[var(--bg-canvas)]"
    >
      {tab.showRestorePrompt ? (
        <RestorePrompt
          tabCount={tab.restoreTabCount}
          onAccept={() => {
            // After restore, jump to the leftmost walkthrough tab if any.
            const firstWalkthroughIndex = hydratedTabsRef.current.findIndex(
              (t) => t.kind === "walkthrough",
            );
            const firstWalkthrough =
              firstWalkthroughIndex >= 0
                ? hydratedTabsRef.current[firstWalkthroughIndex]
                : null;
            tab.acceptRestore();
            if (
              firstWalkthrough &&
              firstWalkthrough.kind === "walkthrough"
            ) {
              tab.setActive(firstWalkthroughIndex);
              activateWalkthrough(firstWalkthrough.walkthroughId);
            }
          }}
          onDecline={() => {
            tab.declineRestore();
            router.push("/");
          }}
        />
      ) : null}
      <TabStrip
        state={{ tabs: tab.tabs, activeIndex: tab.activeIndex }}
        actions={{
          openWalkthrough: tab.openWalkthrough,
          closeTab,
          setActive: tab.setActive,
        }}
        user={user}
        onActivateHome={activateHome}
        onActivateWalkthrough={activateWalkthrough}
      />
      <div className="relative flex-1 min-h-0 overflow-hidden">
        {/* Route-rendered content (Home page when active, the
            `<WalkthroughMount>` trigger which renders null when a
            walkthrough is the active route). Hidden whenever a walkthrough
            tab is active so the route's loading skeleton can't briefly
            flash over the already-mounted viewer during navigation. */}
        <div
          className="absolute inset-0 min-h-0 flex flex-col"
          style={{
            visibility:
              activeWalkthroughId && hasActiveWalkthroughViewer
                ? "hidden"
                : undefined,
            pointerEvents:
              activeWalkthroughId && hasActiveWalkthroughViewer ? "none" : "auto",
            zIndex: 0,
          }}
          aria-hidden={
            activeWalkthroughId && hasActiveWalkthroughViewer
              ? true
              : undefined
          }
        >
          {routeContent}
        </div>
        {/* Walkthrough viewers — one tree per open walkthrough tab, all kept
            mounted so tab switches preserve zoom, scroll, popup state, and
            the PDF rasterization. Only the active one is visible. */}
        {mountedViewerEntries.map(([id, details]) => (
          <div
            key={id}
            className="absolute inset-0 min-h-0 flex flex-col"
            style={{
              visibility:
                id === activeWalkthroughId ? undefined : "hidden",
              pointerEvents: id === activeWalkthroughId ? "auto" : "none",
              zIndex: id === activeWalkthroughId ? 1 : 0,
            }}
            aria-hidden={id === activeWalkthroughId ? undefined : true}
          >
            <WalkthroughViewer
              initialData={details}
              isActive={id === activeWalkthroughId}
              accountPlan={user.accountPlan}
              transcriptionMode={preferences.transcriptionMode}
              nodeToolbarVisibleCount={preferences.nodeToolbarVisibleCount}
            />
          </div>
        ))}
      </div>
    </div>
  );
}
