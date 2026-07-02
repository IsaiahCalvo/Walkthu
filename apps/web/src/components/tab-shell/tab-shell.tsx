"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { usePathname, useRouter } from "next/navigation";
import { useTabState } from "./tab-state";
import { RestorePrompt } from "./restore-prompt";
import { TabStrip } from "./tab-strip";
import { useViewerChunkPrefetch } from "./use-viewer-chunk-prefetch";

// The viewer bundle (viewer tree + tiptap/prosemirror + dnd-kit) is by far the
// heaviest client chunk. TabShell renders from the root layout, so a static
// import would ship it on every route — home, auth, invites — before the user
// ever opens a walkthrough. Load it on demand instead; an idle-time prefetch
// (useViewerChunkPrefetch) warms the chunk before the first tab open.
const WalkthroughViewer = dynamic(
  () =>
    import("@/components/viewer/walkthrough-viewer").then(
      (m) => m.WalkthroughViewer,
    ),
  {
    ssr: false,
    loading: () => (
      <div
        aria-busy="true"
        aria-label="Loading walkthrough viewer"
        className="flex h-full flex-1 flex-col bg-[var(--bg-canvas)] p-6"
      >
        <div className="h-full w-full animate-pulse rounded bg-[var(--bg-elev-1)]" />
      </div>
    ),
  },
);
import type { AccountPlan, BillingPlanId } from "@/lib/account-plan";
import type { UserPreferences } from "@/lib/user-preferences";
import { useDisableNativeZoom } from "./use-disable-native-zoom";
import { useHomeStatDeltas } from "./use-home-stat-deltas";
import { useTabActivation } from "./use-tab-activation";
import { useTabShellHydration } from "./use-tab-shell-hydration";
import { useTabShellPreferences } from "./use-tab-shell-preferences";
import { useWalkthroughViewerRegistry } from "./use-walkthrough-viewer-registry";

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

  const {
    viewerRegistry,
    mountedViewerEntries,
    warmWalkthrough,
    markRoutePayloadPending,
    closeWalkthroughViewer,
  } = useWalkthroughViewerRegistry(tab.tabs);
  const [cachedHomeChildren, setCachedHomeChildren] =
    useState<React.ReactNode | null>(() => (pathname === "/" ? children : null));

  const activeTab = tab.tabs[tab.activeIndex];
  const activeWalkthroughId =
    activeTab?.kind === "walkthrough" ? activeTab.walkthroughId : null;
  const hasActiveWalkthroughViewer =
    activeWalkthroughId !== null && viewerRegistry.has(activeWalkthroughId);

  useHomeStatDeltas();
  useDisableNativeZoom();
  useViewerChunkPrefetch();

  useEffect(() => {
    if (pathname === "/") {
      // Cache the loaded Home route so switching back from an open walkthrough
      // can show it immediately instead of waiting on another server fetch.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setCachedHomeChildren(children);
    }
  }, [children, pathname]);

  const { hydratedTabsRef } = useTabShellHydration({
    applyHydratedTabs: tab.applyHydratedTabs,
  });
  const { activateHome, activateWalkthrough } = useTabActivation({
    tab,
    router,
    hasCachedHome: cachedHomeChildren !== null,
    viewerRegistry,
    warmWalkthrough,
    markRoutePayloadPending,
    closeWalkthroughViewer,
  });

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
              // The pushed route delivers this payload; mark it so the warm
              // scheduler doesn't fetch the same details in parallel.
              markRoutePayloadPending(firstWalkthrough.walkthroughId);
              router.push(`/walkthroughs/${firstWalkthrough.walkthroughId}`, {
                scroll: false,
              });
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
          closeTab: tab.closeTab,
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
                : "visible",
            pointerEvents:
              activeWalkthroughId && hasActiveWalkthroughViewer ? "none" : "auto",
          }}
          aria-hidden={
            activeWalkthroughId && hasActiveWalkthroughViewer
              ? true
              : undefined
          }
        >
          {activeWalkthroughId && hasActiveWalkthroughViewer
            ? cachedHomeChildren
            : children}
        </div>
        {/* Walkthrough viewers — one tree per open walkthrough tab, all kept
            mounted so tab switches preserve zoom, scroll, popup state, and
            the PDF rasterization. Only the active one is visible. */}
        {mountedViewerEntries.map(([id, details]) => (
          <div
            key={id}
            className="absolute inset-0 min-h-0 flex flex-col"
            style={{
              visibility: id === activeWalkthroughId ? "visible" : "hidden",
              pointerEvents: id === activeWalkthroughId ? "auto" : "none",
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
