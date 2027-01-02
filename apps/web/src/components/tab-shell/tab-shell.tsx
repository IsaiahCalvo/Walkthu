"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { StaysHome } from "@/lib/web-runtime/router-context";
import { useTabState } from "./tab-state";
import { TabStrip } from "./tab-strip";
import { homeWindowOf, openHomeWindow } from "@/components/home-over-walk";
import { DeferredWalkthroughViewer } from "./deferred-walkthrough-viewer";
import type { AccountPlan, BillingPlanId } from "@/lib/account-plan";
import type { UserPreferences } from "@/lib/user-preferences";
import { setPhotoSize } from "@/lib/photo-size";
import { setRecordingQuality } from "@/lib/recording-quality";
import { rememberLastDocument } from "@/lib/start-at";
import { useDisableNativeZoom } from "./use-disable-native-zoom";
import { useHomeStatDeltas } from "./use-home-stat-deltas";
import { useTabActivation } from "./use-tab-activation";
import { useTabShellHydration } from "./use-tab-shell-hydration";
import { useTabShellPreferences } from "./use-tab-shell-preferences";
import { setCustomStamps } from "@/components/viewer/stroke-layer/stamp-tool";
import { takePaintedRailsDown } from "@/lib/painted-rails";
import { useWalkthroughViewerRegistry } from "./use-walkthrough-viewer-registry";
import { OpeningNameProvider, WalkthroughLoading } from "./walkthrough-loading";
import { WalkthroughGone, WalkthroughLoadFailure } from "./walkthrough-load-failure";
import { SharedWalkAccess } from "./shared-walk-access";
import { closeTabAndActivateFallback, closeTabsAndActivateFallback } from "./tab-shell-close";
import { HOME_NOT_DRAWN, homeLayerPresence, layerPresence, screenSlidingOut, useLayerFadeOver } from "./use-layer-fade-over";
import { usePhoneLayout } from "@/lib/phone-layout";
import { PhoneWalkFrameProvider } from "@/components/viewer/phone-walk-frame";
import { loadFailureWords } from "@/lib/desktop/desktop-app";
import { markWalkthroughOpened } from "@/lib/walkthrough-opened";
import { SurveyToasts, ToastsShownAboveProvider } from "@/components/viewer/survey-toasts";
import { FileDropOverlay } from "@/components/upload/home/file-drop-overlay";
import { useWalkFileDrop } from "./use-walk-file-drop";

type Props = {
  user: {
    id: string;
    /** Came by a guest link: "/" only leads back to the document (page-data.ts). */
    isGuest?: boolean;
    email: string | null;
    displayName: string | null;
    accountPlan: AccountPlan;
    billingPlanId: BillingPlanId;
    preferences: UserPreferences;
  };
  isNightly?: boolean;
  children: React.ReactNode;
};

const LOAD_FAILED = { title: "Couldn’t load walkthrough", message: "The problem may be on our side. Try again in a minute." };

/** The route's own layer (Home, a loading or failed walkthrough). */
const ROUTE_LAYER = "__route__";
/** On a phone, a walkthrough still loading gets its own layer, so it slides
 * in over Home like the walkthrough itself (KAL-963) instead of cutting. */
const OPENING_LAYER = "__opening__";

export function TabShell({ user, isNightly, children }: Props) {
  const tab = useTabState(user.id);
  const router = useRouter();
  const pathname = usePathname();
  const preferences = useTabShellPreferences(user.preferences);
  useEffect(() => setCustomStamps(preferences.customStamps ?? []), [preferences.customStamps]);
  useEffect(() => setRecordingQuality(preferences.audioQuality), [preferences.audioQuality]);
  useEffect(() => setPhotoSize(preferences.photoSize), [preferences.photoSize]);
  const activeTab = tab.tabs[tab.activeIndex];
  const activeWalkthroughId =
    activeTab?.kind === "walkthrough" ? activeTab.walkthroughId : null;

  const {
    viewerRegistry,
    viewerLoadErrors,
    goneWalkthroughs,
    warmingWalkthroughIds,
    mountedViewerEntries,
    warmWalkthrough,
    retryWalkthrough,
    closeWalkthroughViewer,
  } = useWalkthroughViewerRegistry({
    tabs: tab.tabs,
    activeWalkthroughId,
  });
  const [cachedHomeChildren, setCachedHomeChildren] =
    useState<React.ReactNode | null>(() => (pathname === "/" ? children : null));

  const hasActiveWalkthroughViewer =
    activeWalkthroughId !== null && viewerRegistry.has(activeWalkthroughId);
  const isActiveWalkthroughWarming =
    activeWalkthroughId !== null &&
    warmingWalkthroughIds.has(activeWalkthroughId);
  const activeWalkthroughLoadError = activeWalkthroughId
    ? viewerLoadErrors.get(activeWalkthroughId) ?? null
    : null;

  // Loaded walkthroughs name their tabs (a tab opened from a link has none).
  const { nameTabs } = tab;
  useEffect(() => {
    const names = new Map<string, string>();
    for (const [walkthroughId, details] of viewerRegistry) {
      if (typeof details.name === "string") names.set(walkthroughId, details.name);
    }
    if (names.size > 0) nameTabs(names);
  }, [viewerRegistry, nameTabs]);

  useHomeStatDeltas();
  useDisableNativeZoom();

  useEffect(() => {
    if (pathname === "/") {
      // Cache the loaded Home route so switching back from an open walkthrough
      // can show it immediately instead of waiting on another server fetch.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setCachedHomeChildren(children);
    }
  }, [children, pathname]);

  useTabShellHydration({
    applyHydratedTabs: tab.applyHydratedTabs,
    ownerId: user.id,
  });
  // After the line above, which reads what was in front last time.
  const activeName = activeTab?.kind === "walkthrough" ? activeTab.name : "";
  useEffect(() => {
    rememberLastDocument(user.id, activeWalkthroughId ? { id: activeWalkthroughId, name: activeName } : null);
  }, [user.id, activeWalkthroughId, activeName]);
  const { activateHome, activateWalkthrough } = useTabActivation({
    tab,
    router,
    hasCachedHome: cachedHomeChildren !== null,
    viewerRegistry,
    warmWalkthrough,
    closeWalkthroughViewer,
  });
  const viewerOnScreen = Boolean(activeWalkthroughId && hasActiveWalkthroughViewer);

  // Home's Last opened (KAL-907 round 4): once the walkthrough is on screen,
  // so a failed or wrong-account load writes nothing. Here and not in the
  // route, because Home and the tabs open a walkthrough with no route change
  // (KAL-998). Going between open tabs is not a new opening; going back
  // Home and opening one again is.
  const openedSinceHomeRef = useRef(new Set<string>());
  useEffect(() => {
    if (activeWalkthroughId === null) {
      openedSinceHomeRef.current.clear();
      return;
    }
    if (!viewerOnScreen || openedSinceHomeRef.current.has(activeWalkthroughId)) return;
    openedSinceHomeRef.current.add(activeWalkthroughId);
    void markWalkthroughOpened(user.id, activeWalkthroughId);
  }, [activeWalkthroughId, viewerOnScreen, user.id]);

  const phone = usePhoneLayout();
  const openingOnItsOwn = phone && !viewerOnScreen && isActiveWalkthroughWarming;
  const activeLayerKey =
    viewerOnScreen && activeWalkthroughId
      ? activeWalkthroughId
      : openingOnItsOwn
        ? OPENING_LAYER
        : ROUTE_LAYER;
  const layersRef = useRef<HTMLDivElement>(null);
  const fileDrop = useWalkFileDrop({ userId: user.id, enabled: viewerOnScreen, areaRef: layersRef });
  const leavingLayerKey = useLayerFadeOver(
    activeLayerKey,
    layersRef,
    ROUTE_LAYER,
    cachedHomeChildren !== null,
  );
  const slidingOut = screenSlidingOut(leavingLayerKey, activeLayerKey, ROUTE_LAYER);
  const routeLayer = homeLayerPresence(ROUTE_LAYER, activeLayerKey, leavingLayerKey);
  const openingLayer = layerPresence(OPENING_LAYER, activeLayerKey, leavingLayerKey);
  // "Walkthrough" is a tab whose name has not arrived yet (tab-state.ts).
  const openingName =
    activeTab?.kind === "walkthrough" && activeTab.name !== "Walkthrough" ? activeTab.name : undefined;

  const heldHome = activeWalkthroughId ? cachedHomeChildren : children;
  // The walk's loading or failed screen is up in Home's own layer.
  const walkOverHome = Boolean(activeWalkthroughId) && !hasActiveWalkthroughViewer && !openingOnItsOwn;

  const closeTabWithViewerCleanup = (index: number) => {
    closeTabAndActivateFallback({
      tabs: tab.tabs,
      activeIndex: tab.activeIndex,
      closingIndex: index,
      closeTab: tab.closeTab,
      closeWalkthroughViewer,
      activateHome,
      activateWalkthrough,
    });
  };

  const closeTabsWithViewerCleanup = (walkthroughIds: readonly string[]) => {
    closeTabsAndActivateFallback({
      tabs: tab.tabs,
      activeIndex: tab.activeIndex,
      closingIds: walkthroughIds,
      closeTab: tab.closeTab,
      closeWalkthroughViewer,
      activateHome,
      activateWalkthrough,
    });
  };

  // A phone has no tab strip: the walk itself holds Back, your picture and
  // Rename, as Survey's.
  const [renameAsked, setRenameAsked] = useState<{ walkthroughId: string; name: string } | null>(null);
  const goHomeRef = useRef(() => {});
  const closeWalkRef = useRef<(walkthroughId: string) => void>(() => {});
  const openHomeRef = useRef((_query: string) => {});
  useEffect(() => {
    closeWalkRef.current = (walkthroughId) => {
      const index = tab.tabs.findIndex((open) => open.kind === "walkthrough" && open.walkthroughId === walkthroughId);
      if (index > 0) closeTabWithViewerCleanup(index);
    };
    goHomeRef.current = () => {
      tab.setActive(0);
      activateHome();
    };
    openHomeRef.current = (query) => {
      const which = homeWindowOf(query);
      if (which && openHomeWindow(which)) return;
      tab.setActive(0);
      router.push(`/?${query}`);
    };
  });
  const { id: userId, email, displayName, isGuest = false } = user;
  const phoneFrame = useMemo(
    () => ({
      user: { id: userId, email, displayName },
      onBack: () => goHomeRef.current(),
      onCloseWalk: (walkthroughId: string) => closeWalkRef.current(walkthroughId),
      onRename: (walkthroughId: string, name: string) => setRenameAsked({ walkthroughId, name }),
      onOpenHome: (query: string) => openHomeRef.current(query),
      noHome: isGuest,
    }),
    [userId, email, displayName, isGuest],
  );

  // Home pressed while a walk was still opening: its drawn rails come off now
  // (public/rail-paint.js), not when they time out.
  const walkWasUp = useRef(false);
  useLayoutEffect(() => {
    if (walkWasUp.current && !activeWalkthroughId) takePaintedRailsDown();
    walkWasUp.current = Boolean(activeWalkthroughId);
  }, [activeWalkthroughId]);

  return (
    <PhoneWalkFrameProvider value={phoneFrame}>
    <SurveyToasts />
    <FileDropOverlay overlay={fileDrop.overlay} />
    <ToastsShownAboveProvider value>
    <div
      {...fileDrop.dropProps}
      data-testid="tab-shell"
      className="flex h-full min-h-0 min-w-0 flex-col overflow-hidden bg-[var(--bg-canvas-deep)]"
    >
      <TabStrip
        state={{ tabs: tab.tabs, activeIndex: tab.activeIndex }}
        actions={{
          openWalkthrough: tab.openWalkthrough,
          closeTab: closeTabWithViewerCleanup,
          setActive: tab.setActive,
          reorderTabs: tab.reorderTabs,
        }}
        onCloseTabs={closeTabsWithViewerCleanup}
        renameAsked={renameAsked}
        isNightly={isNightly}
        noHome={isGuest}
        onActivateHome={activateHome}
        onActivateWalkthrough={activateWalkthrough}
      />
      <div ref={layersRef} className="relative flex-1 min-h-0 overflow-clip">
        {/* Route-rendered content (Home page when active, the
            `<WalkthroughMount>` trigger which renders null when a
            walkthrough is the active route). Hidden whenever a walkthrough
            tab is active so the route's loading skeleton can't briefly
            flash over the already-mounted viewer during navigation. */}
        <div
          data-tab-layer={ROUTE_LAYER}
          className="absolute inset-0 min-h-0 flex flex-col"
          style={routeLayer.style}
          aria-hidden={routeLayer.ariaHidden}
          inert={routeLayer.inert}
        >
          {/* Home stays up behind a walk, as Survey's does: taken down and built
              again it lost your place in the list, and a long one stalled the
              way in and the way back. */}
          {heldHome ? (
            <div
              className="absolute inset-0 min-h-0 flex flex-col"
              style={walkOverHome ? { visibility: "hidden", ...HOME_NOT_DRAWN } : undefined}
              aria-hidden={walkOverHome || undefined}
              inert={walkOverHome}
            >
              <OpeningNameProvider value={openingName}>
                <StaysHome walkOpen={Boolean(activeWalkthroughId)}>{heldHome}</StaysHome>
              </OpeningNameProvider>
            </div>
          ) : null}
          {!walkOverHome ? null : isActiveWalkthroughWarming ? (
            <WalkthroughLoading
              name={openingName}
            />
          ) : activeWalkthroughId &&
            activeWalkthroughLoadError?.stage === "initial" ? (
            <WalkthroughLoadFailure
              {...loadFailureWords(activeWalkthroughLoadError.noAnswer, LOAD_FAILED)}
              onRetry={() => void retryWalkthrough(activeWalkthroughId)}
            />
          ) : activeWalkthroughId && pathname === "/" ? (
            // Home and the tabs open a walk with no route change, so the route
            // still holds Home: never show Home's list under a walk's tab.
            goneWalkthroughs.has(activeWalkthroughId) ? (
              <WalkthroughGone
                reason={goneWalkthroughs.get(activeWalkthroughId)!}
                walkthroughId={activeWalkthroughId}
              />
            ) : (
              <WalkthroughLoading name={openingName} />
            )
          ) : (
            <OpeningNameProvider value={openingName}>{children}</OpeningNameProvider>
          )}
        </div>
        {openingOnItsOwn || leavingLayerKey === OPENING_LAYER ? (
          <div
            data-tab-layer={OPENING_LAYER}
            className="absolute inset-0 min-h-0 flex flex-col"
            style={openingLayer.style}
            aria-hidden={openingLayer.ariaHidden}
            inert={openingLayer.inert}
          >
            <WalkthroughLoading name={openingName} />
          </div>
        ) : null}
        {/* Walkthrough viewers — one tree per open walkthrough tab, all kept
            mounted so tab switches preserve zoom, scroll, popup state, and
            the PDF rasterization. Only the active one is visible. */}
        {mountedViewerEntries.map(([id, details]) => {
          const isEmpty =
            Array.isArray(details.floors) && details.floors.length === 0;
          const loadError = viewerLoadErrors.get(id) ?? null;
          const isRefreshingEmpty = isEmpty && warmingWalkthroughIds.has(id);
          const failedEmptyRefresh = isEmpty && loadError?.stage === "initial";
          const layer = layerPresence(id, activeLayerKey, leavingLayerKey);
          return (
            <div
              key={id}
              data-tab-layer={id}
              // The page engine passes over a tab behind: its open panel takes no room here.
              data-tab-behind={id === activeWalkthroughId ? undefined : ""}
              className="absolute inset-0 min-h-0 flex flex-col"
              style={layer.style}
              aria-hidden={layer.ariaHidden}
              inert={layer.inert}
            >
              {isRefreshingEmpty ? (
                <WalkthroughLoading name={details.name} />
              ) : failedEmptyRefresh ? (
                <WalkthroughLoadFailure
                  {...loadFailureWords(loadError?.noAnswer, LOAD_FAILED)}
                  onRetry={() => void retryWalkthrough(id)}
                />
              ) : (
                <SharedWalkAccess
                  details={details}
                  userId={user.id}
                  isActive={id === activeWalkthroughId || id === slidingOut}
                >
                  {(shown) => (
                    <DeferredWalkthroughViewer
                      initialData={shown}
                      isActive={id === activeWalkthroughId || id === slidingOut}
                      accountPlan={user.accountPlan}
                      transcriptionMode={preferences.transcriptionMode}
                      nodeToolbarVisibleCount={preferences.nodeToolbarVisibleCount}
                    />
                  )}
                </SharedWalkAccess>
              )}
              {id === activeWalkthroughId &&
              activeWalkthroughLoadError?.stage === "full" ? (
                <WalkthroughLoadFailure
                  compact
                  title="Some walkthrough content didn’t load"
                  message="Notes and attachments may be incomplete."
                  onRetry={() => void retryWalkthrough(id)}
                />
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
    </ToastsShownAboveProvider>
    </PhoneWalkFrameProvider>
  );
}
