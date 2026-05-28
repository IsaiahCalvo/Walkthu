"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  loadTabsFromStorage,
  useTabState,
  type TabId,
} from "./tab-state";
import { RestorePrompt } from "./restore-prompt";
import { TabStrip } from "./tab-strip";
import { WalkthroughViewer } from "@/components/viewer/walkthrough-viewer";
import type { WalkthroughDetails } from "@/lib/walkthroughs";
import type { AccountPlan, BillingPlanId } from "@/lib/account-plan";
import type { UserPreferences } from "@/lib/user-preferences";
import { recordWalkthroughStatDelta } from "@/components/upload/home-stats";

function nodeTypeSignature(details: WalkthroughDetails): string {
  return details.nodeTypes
    .map((type) =>
      [
        type.id,
        type.template_id ?? "",
        type.walkthrough_id ?? "",
        type.name,
        type.color ?? "",
        type.fill_color ?? "",
        type.text_color ?? "",
        type.glyph ?? "",
        type.icon_storage_path ?? "",
        type.icon_mode ?? "",
        type.icon_offset_x ?? "",
        type.icon_offset_y ?? "",
        type.icon_scale ?? "",
        type.iconSignedUrl ?? "",
      ].join(":"),
    )
    .join("|");
}

function templateSignature(details: WalkthroughDetails): string {
  return details.templates
    .map((template) =>
      [
        template.id,
        template.name,
        template.description ?? "",
        template.nodeTypes.map((type) => type.id).join(","),
      ].join(":"),
    )
    .join("|");
}

function mergeWalkthroughPayload(
  prev: Map<string, WalkthroughDetails>,
  details: WalkthroughDetails,
): Map<string, WalkthroughDetails> {
  const existing = prev.get(details.id);
  if (!existing) {
    const next = new Map(prev);
    next.set(details.id, details);
    return next;
  }
  if (
    templateSignature(existing) === templateSignature(details) &&
    nodeTypeSignature(existing) === nodeTypeSignature(details)
  ) {
    return prev;
  }
  const next = new Map(prev);
  next.set(details.id, {
    ...existing,
    templates: details.templates,
    nodeTypes: details.nodeTypes,
  });
  return next;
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

declare global {
  interface Window {
    __walkthroughTabShellMounted?: boolean;
    __walkthroughPayloadRegistry?: Map<string, WalkthroughDetails>;
  }
  interface WindowEventMap {
    "walkthrough.open": CustomEvent<{ walkthroughId: string; name: string }>;
    "walkthrough.renamed": CustomEvent<{
      walkthroughId: string;
      name: string;
    }>;
    "walkthrough.preferences.updated": CustomEvent<{
      preferences: UserPreferences;
    }>;
    "walkthrough.close": CustomEvent<{ walkthroughId: string }>;
    "walkthrough.tab.activated": CustomEvent<{
      kind: "home" | "walkthrough";
      walkthroughId?: string;
      cached: boolean;
      path: string;
    }>;
    // Optimistic broadcast from the Templates panel — the canvas + dock
    // patch the matching nodeType inline without waiting for a server
    // round-trip.
    "walkthrough.nodeType.updated": CustomEvent<{
      id: string;
      color?: string | null;
      fill_color?: string | null;
      text_color?: string | null;
      glyph?: string | null;
      icon_mode?: "inset" | "fullbleed" | null;
      icon_offset_x?: number | null;
      icon_offset_y?: number | null;
      icon_scale?: number | null;
      icon_storage_path?: string | null;
      iconSignedUrl?: string | null;
    }>;
  }
}

export function TabShell({ user, children }: Props) {
  const tab = useTabState();
  const tabRef = useRef(tab);
  const router = useRouter();
  const pathname = usePathname();
  const [preferences, setPreferences] = useState(user.preferences);

  // Registry of mounted walkthrough viewers, keyed by walkthroughId. The
  // payload is delivered by `<WalkthroughMount>` (rendered by the route) via
  // the `walkthrough.payload` event. Once a viewer is registered, its tree
  // stays alive until the tab is closed — switching tabs only toggles
  // visibility (display: none / block), never unmounts. Subsequent payloads
  // for the same id are ignored so the user's in-memory view state (zoom,
  // scroll, open popups) survives tab cycling.
  const [viewerRegistry, setViewerRegistry] = useState<
    Map<string, WalkthroughDetails>
  >(() => new Map());
  const warmingWalkthroughIdsRef = useRef<Set<string>>(new Set());
  const failedWarmWalkthroughIdsRef = useRef<Set<string>>(new Set());
  const [cachedHomeChildren, setCachedHomeChildren] =
    useState<React.ReactNode | null>(() => (pathname === "/" ? children : null));

  const activeTab = tab.tabs[tab.activeIndex];
  const activeWalkthroughId =
    activeTab?.kind === "walkthrough" ? activeTab.walkthroughId : null;
  const hasActiveWalkthroughViewer =
    activeWalkthroughId !== null && viewerRegistry.has(activeWalkthroughId);

  useEffect(() => {
    tabRef.current = tab;
  }, [tab]);

  const warmWalkthrough = useCallback(
    async (walkthroughId: string) => {
      if (viewerRegistry.has(walkthroughId)) return;
      if (warmingWalkthroughIdsRef.current.has(walkthroughId)) return;
      if (failedWarmWalkthroughIdsRef.current.has(walkthroughId)) return;
      warmingWalkthroughIdsRef.current.add(walkthroughId);
      console.log("[tab-shell:warm-start]", { walkthroughId });
      try {
        const res = await fetch(`/api/walkthroughs/${walkthroughId}/details`, {
          cache: "no-store",
        });
        if (!res.ok) {
          failedWarmWalkthroughIdsRef.current.add(walkthroughId);
          console.warn("[tab-shell:warm-failed]", {
            walkthroughId,
            status: res.status,
          });
          return;
        }
        const payload = (await res.json()) as { details?: WalkthroughDetails };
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
        setViewerRegistry((prev) => mergeWalkthroughPayload(prev, payload.details!));
        failedWarmWalkthroughIdsRef.current.delete(walkthroughId);
        console.log("[tab-shell:warm-ready]", { walkthroughId });
      } catch (err) {
        failedWarmWalkthroughIdsRef.current.add(walkthroughId);
        console.warn("[tab-shell:warm-failed]", { walkthroughId, err });
      } finally {
        warmingWalkthroughIdsRef.current.delete(walkthroughId);
      }
    },
    [viewerRegistry],
  );

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setPreferences(user.preferences);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [user.preferences]);

  useEffect(() => {
    function onPreferencesUpdated(
      event: CustomEvent<{ preferences: UserPreferences }>,
    ) {
      setPreferences(event.detail.preferences);
    }
    window.addEventListener(
      "walkthrough.preferences.updated",
      onPreferencesUpdated,
    );
    return () => {
      window.removeEventListener(
        "walkthrough.preferences.updated",
        onPreferencesUpdated,
      );
    };
  }, []);

  useEffect(() => {
    if (pathname === "/") {
      // Cache the loaded Home route so switching back from an open walkthrough
      // can show it immediately instead of waiting on another server fetch.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setCachedHomeChildren(children);
    }
  }, [children, pathname]);

  useEffect(() => {
    const timers: number[] = [];
    for (const openTab of tab.tabs) {
      if (openTab.kind !== "walkthrough") continue;
      if (viewerRegistry.has(openTab.walkthroughId)) continue;
      timers.push(
        window.setTimeout(() => {
          void warmWalkthrough(openTab.walkthroughId);
        }, 0),
      );
    }
    return () => {
      for (const timer of timers) window.clearTimeout(timer);
    };
  }, [tab.tabs, viewerRegistry, warmWalkthrough]);

  // Disable Chrome's native zoom (Ctrl/Cmd + wheel, Ctrl/Cmd + +/-/0,
  // pinch-to-zoom). The walkthrough viewer has its own zoom layer; native
  // browser zoom breaks the canvas viewport math, repositions the chrome,
  // and stretches the popup at offsets that no longer line up with pins.
  // User-confirmed they'd rather have native zoom blocked than work around
  // it. A11y note: this is a deliberate trade-off — keyboard users who
  // depend on browser zoom for readability are limited to OS-level zoom.
  useEffect(() => {
    function onWheel(e: WheelEvent) {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
      }
    }
    function onKey(e: KeyboardEvent) {
      if (!(e.ctrlKey || e.metaKey)) return;
      // Ctrl/Cmd + 0 (reset zoom) and +/-/=/_ (zoom in/out, both shift and
      // non-shift variants on US keyboards).
      if (e.key === "0" || e.key === "+" || e.key === "-" || e.key === "=" || e.key === "_") {
        e.preventDefault();
      }
    }
    function onGesture(e: Event) {
      // Safari pinch (gesturestart / gesturechange / gestureend).
      e.preventDefault();
    }
    window.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("keydown", onKey);
    window.addEventListener("gesturestart", onGesture);
    window.addEventListener("gesturechange", onGesture);
    window.addEventListener("gestureend", onGesture);
    return () => {
      window.removeEventListener("wheel", onWheel);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("gesturestart", onGesture);
      window.removeEventListener("gesturechange", onGesture);
      window.removeEventListener("gestureend", onGesture);
    };
  }, []);

  // Snapshot of the hydrated initial tabs — populated by the post-mount
  // effect below, then read by the restore-prompt onAccept handler so it
  // can jump to the leftmost walkthrough. Stored in a ref because the
  // value is event-handler-only; React state would force an extra render.
  const hydratedTabsRef = useRef<TabId[]>([]);

  // ---------------------------------------------------------------------
  // Post-mount hydration: read localStorage + synthesize a deep-link tab.
  //
  // SSR / first client paint MUST render the home-only default so the
  // server tree and client tree match. This effect runs once after the
  // first paint, hands the candidate tabs to the hook, and only then
  // (a) flips the global mounted flag and (b) lets the persist effect
  // start writing back to localStorage.
  // ---------------------------------------------------------------------
  useEffect(() => {
    const stored = loadTabsFromStorage();
    const path = window.location.pathname;
    const match = path.match(/^\/walkthroughs\/([^/?#]+)/);
    const urlActiveWalkthroughId = match?.[1] ?? null;
    if (urlActiveWalkthroughId) {
      if (
        !stored.some(
          (t) =>
            t.kind === "walkthrough" &&
            t.walkthroughId === urlActiveWalkthroughId,
        )
      ) {
        stored.push({
          kind: "walkthrough",
          walkthroughId: urlActiveWalkthroughId,
          name: "Walkthrough",
        });
      }
    }
    hydratedTabsRef.current = stored;
    // Pass the URL-active id so the hook can skip the restore prompt and
    // jump straight to the deep-linked walkthrough — otherwise a refresh on
    // /walkthroughs/<id> shows a blank screen until the user clicks the tab.
    tab.applyHydratedTabs(stored, urlActiveWalkthroughId);

    // Only flip the global flag AFTER the storage read has been applied.
    // HomeTabContent's fallback (`window.__walkthroughTabShellMounted`)
    // gates `walkthrough.open` event delivery; flipping it any earlier
    // would race with the first restore-prompt render.
    window.__walkthroughTabShellMounted = true;
    return () => {
      window.__walkthroughTabShellMounted = false;
    };
    // Intentionally fire-and-forget once on mount — `tab` is stable
    // identity-wise but we don't want this effect to re-run on every
    // tab-state update. The `applyHydratedTabs` impl is idempotent.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Listen for walkthrough.open / .renamed / .close events from page-level components.
  useEffect(() => {
    function onOpen(
      e: CustomEvent<{ walkthroughId: string; name: string }>,
    ) {
      tabRef.current.openWalkthrough(e.detail.walkthroughId, e.detail.name);
      router.push(`/walkthroughs/${e.detail.walkthroughId}`, {
        scroll: false,
      });
    }
    function onRenamed(
      e: CustomEvent<{ walkthroughId: string; name: string }>,
    ) {
      // openWalkthrough focuses-existing per D-02 and updates the cached label.
      tabRef.current.openWalkthrough(e.detail.walkthroughId, e.detail.name);
    }
    function onClose(e: CustomEvent<{ walkthroughId: string }>) {
      const currentTab = tabRef.current;
      const idx = currentTab.tabs.findIndex(
        (t) =>
          t.kind === "walkthrough" && t.walkthroughId === e.detail.walkthroughId,
      );
      if (idx >= 0) currentTab.closeTab(idx);
      // Drop the mounted viewer for this walkthrough — closing the tab is the
      // one place we DO want the React tree to unmount and free its memory
      // (PDF page bitmaps, audio elements, pin layer state).
      setViewerRegistry((prev) => {
        if (!prev.has(e.detail.walkthroughId)) return prev;
        const next = new Map(prev);
        next.delete(e.detail.walkthroughId);
        return next;
      });
    }
    function onPayload(e: CustomEvent<WalkthroughDetails>) {
      setViewerRegistry((prev) => {
        const existing = prev.get(e.detail.id);
        if (!existing) {
          // First registration — full payload becomes initialData.
          const next = new Map(prev);
          next.set(e.detail.id, e.detail);
          return next;
        }
        if (
          templateSignature(existing) === templateSignature(e.detail) &&
          nodeTypeSignature(existing) === nodeTypeSignature(e.detail)
        ) {
          return prev;
        }
        // Already mounted — merge ONLY the slices that template/icon edits
        // touch (templates, nodeTypes). Keeping the floor + node + media
        // refs stable avoids re-rasterizing the PDF and re-mounting heavy
        // children. The viewer's <Pin> + <NodeDock> read templates +
        // nodeTypes at render time, so a new array ref is enough for the
        // updated icon / glyph / colors to appear without a full remount.
        const next = new Map(prev);
        next.set(e.detail.id, {
          ...existing,
          templates: e.detail.templates,
          nodeTypes: e.detail.nodeTypes,
        });
        return next;
      });
    }
    function onNodeTypeUpdated(
      e: CustomEvent<{
        id: string;
        color?: string | null;
        fill_color?: string | null;
        text_color?: string | null;
        glyph?: string | null;
        icon_mode?: "inset" | "fullbleed" | null;
        icon_offset_x?: number | null;
        icon_offset_y?: number | null;
        icon_scale?: number | null;
        icon_storage_path?: string | null;
        iconSignedUrl?: string | null;
      }>,
    ) {
      const patch = e.detail;
      console.log("[tab-shell] nodeType:patch", { id: patch.id });
      setViewerRegistry((prev) => {
        const next = new Map(prev);
        for (const [id, details] of prev.entries()) {
          // Apply the patch to every walkthrough that already references this
          // node-type — the canvas + dock pick up the new appearance on the
          // very next render with no server round-trip.
          const idx = details.nodeTypes.findIndex((nt) => nt.id === patch.id);
          if (idx === -1) continue;
          const updatedTypes = [...details.nodeTypes];
          updatedTypes[idx] = { ...updatedTypes[idx], ...patch };
          // Also update inside templates[].nodeTypes so the dock's per-template
          // tile row re-renders identically.
          const updatedTemplates = details.templates.map((t) => ({
            ...t,
            nodeTypes: t.nodeTypes.map((nt) =>
              nt.id === patch.id ? { ...nt, ...patch } : nt,
            ),
          }));
          next.set(id, {
            ...details,
            nodeTypes: updatedTypes,
            templates: updatedTemplates,
          });
        }
        return next;
      });
    }
    window.addEventListener("walkthrough.open", onOpen);
    window.addEventListener("walkthrough.renamed", onRenamed);
    window.addEventListener("walkthrough.close", onClose);
    window.addEventListener("walkthrough.payload", onPayload);
    window.addEventListener("walkthrough.nodeType.updated", onNodeTypeUpdated);
    for (const details of window.__walkthroughPayloadRegistry?.values() ?? []) {
      onPayload(new CustomEvent("walkthrough.payload", { detail: details }));
    }
    return () => {
      window.removeEventListener("walkthrough.open", onOpen);
      window.removeEventListener("walkthrough.renamed", onRenamed);
      window.removeEventListener("walkthrough.close", onClose);
      window.removeEventListener("walkthrough.payload", onPayload);
      window.removeEventListener(
        "walkthrough.nodeType.updated",
        onNodeTypeUpdated,
      );
    };
  }, [router]);

  useEffect(() => {
    function shouldRecordHomeDelta() {
      return window.location.pathname !== "/";
    }
    function onNodePlaced(event: Event) {
      const detail = (event as CustomEvent<{ walkthroughId?: string }>).detail;
      if (detail?.walkthroughId && shouldRecordHomeDelta()) {
        recordWalkthroughStatDelta(detail.walkthroughId, { nodesDelta: 1 });
      }
    }
    function onNodeCreateFailed(event: Event) {
      const detail = (event as CustomEvent<{ walkthroughId?: string }>).detail;
      if (detail?.walkthroughId && shouldRecordHomeDelta()) {
        recordWalkthroughStatDelta(detail.walkthroughId, { nodesDelta: -1 });
      }
    }
    function onNodeDeleted(event: Event) {
      const detail = (event as CustomEvent<{ walkthroughId?: string }>).detail;
      if (detail?.walkthroughId && shouldRecordHomeDelta()) {
        recordWalkthroughStatDelta(detail.walkthroughId, { nodesDelta: -1 });
      }
    }
    function onMediaStarted(event: Event) {
      const detail = (event as CustomEvent<{ walkthroughId?: string; kind?: string }>).detail;
      if (detail?.walkthroughId && detail.kind === "photo" && shouldRecordHomeDelta()) {
        recordWalkthroughStatDelta(detail.walkthroughId, { photosDelta: 1 });
      }
    }
    function onMediaFailed(event: Event) {
      const detail = (event as CustomEvent<{ walkthroughId?: string; kind?: string; counted?: boolean }>).detail;
      if (detail?.walkthroughId && detail.kind === "photo" && detail.counted && shouldRecordHomeDelta()) {
        recordWalkthroughStatDelta(detail.walkthroughId, { photosDelta: -1 });
      }
    }
    function onRecordingCompleted(event: Event) {
      const detail = (event as CustomEvent<{ walkthroughId?: string; durationMs?: number | null }>).detail;
      if (detail?.walkthroughId && detail.durationMs && shouldRecordHomeDelta()) {
        recordWalkthroughStatDelta(detail.walkthroughId, { audioMsDelta: detail.durationMs });
      }
    }
    window.addEventListener("walkthrough.node.placed", onNodePlaced);
    window.addEventListener("walkthrough.node.createFailed", onNodeCreateFailed);
    window.addEventListener("walkthrough.node.deleted", onNodeDeleted);
    window.addEventListener("walkthrough.media.started", onMediaStarted);
    window.addEventListener("walkthrough.media.failed", onMediaFailed);
    window.addEventListener("walkthrough.recording.completed", onRecordingCompleted);
    return () => {
      window.removeEventListener("walkthrough.node.placed", onNodePlaced);
      window.removeEventListener("walkthrough.node.createFailed", onNodeCreateFailed);
      window.removeEventListener("walkthrough.node.deleted", onNodeDeleted);
      window.removeEventListener("walkthrough.media.started", onMediaStarted);
      window.removeEventListener("walkthrough.media.failed", onMediaFailed);
      window.removeEventListener("walkthrough.recording.completed", onRecordingCompleted);
    };
  }, []);

  function activateHome() {
    if (cachedHomeChildren && window.location.pathname !== "/") {
      window.history.pushState(null, "", "/");
      console.log("[tab-shell:activate]", {
        kind: "home",
        cached: true,
        path: "/",
      });
      window.dispatchEvent(
        new CustomEvent("walkthrough.tab.activated", {
          detail: { kind: "home", cached: true, path: "/" },
        }),
      );
      return;
    }
    console.log("[tab-shell:activate]", {
      kind: "home",
      cached: false,
      path: "/",
    });
    window.dispatchEvent(
      new CustomEvent("walkthrough.tab.activated", {
        detail: { kind: "home", cached: false, path: "/" },
      }),
    );
    router.push("/", { scroll: false });
  }
  function activateWalkthrough(walkthroughId: string) {
    const path = `/walkthroughs/${walkthroughId}`;
    const cached = viewerRegistry.has(walkthroughId);
    if (window.location.pathname !== path) {
      window.history.pushState(null, "", path);
      console.log("[tab-shell:activate]", {
        kind: "walkthrough",
        walkthroughId,
        cached,
        path,
      });
      window.dispatchEvent(
        new CustomEvent("walkthrough.tab.activated", {
          detail: { kind: "walkthrough", walkthroughId, cached, path },
        }),
      );
      if (!cached) void warmWalkthrough(walkthroughId);
      return;
    }
    console.log("[tab-shell:activate]", {
      kind: "walkthrough",
      walkthroughId,
      cached,
      path,
    });
    window.dispatchEvent(
      new CustomEvent("walkthrough.tab.activated", {
        detail: {
          kind: "walkthrough",
          walkthroughId,
          cached,
          path,
        },
      }),
    );
    if (!cached) void warmWalkthrough(walkthroughId);
  }

  const orderedViewerEntries = useMemo(() => {
    return Array.from(viewerRegistry.entries());
  }, [viewerRegistry]);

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
        {orderedViewerEntries.map(([id, details]) => (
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
