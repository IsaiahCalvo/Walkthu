"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import {
  loadTabsFromStorage,
  useTabState,
  type TabId,
} from "./tab-state";
import { RestorePrompt } from "./restore-prompt";
import { TabStrip } from "./tab-strip";

type Props = {
  user: { id: string; email: string | null };
  children: React.ReactNode;
};

declare global {
  interface Window {
    __walkthroughTabShellMounted?: boolean;
  }
  interface WindowEventMap {
    "walkthrough.open": CustomEvent<{ walkthroughId: string; name: string }>;
    "walkthrough.renamed": CustomEvent<{
      walkthroughId: string;
      name: string;
    }>;
    "walkthrough.close": CustomEvent<{ walkthroughId: string }>;
  }
}

export function TabShell({ user, children }: Props) {
  const tab = useTabState();
  const router = useRouter();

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
    if (match) {
      const id = match[1];
      if (
        !stored.some(
          (t) => t.kind === "walkthrough" && t.walkthroughId === id,
        )
      ) {
        stored.push({
          kind: "walkthrough",
          walkthroughId: id,
          name: "Walkthrough",
        });
      }
    }
    hydratedTabsRef.current = stored;
    tab.applyHydratedTabs(stored);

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
      tab.openWalkthrough(e.detail.walkthroughId, e.detail.name);
      router.push(`/walkthroughs/${e.detail.walkthroughId}`);
    }
    function onRenamed(
      e: CustomEvent<{ walkthroughId: string; name: string }>,
    ) {
      // openWalkthrough focuses-existing per D-02 and updates the cached label.
      tab.openWalkthrough(e.detail.walkthroughId, e.detail.name);
    }
    function onClose(e: CustomEvent<{ walkthroughId: string }>) {
      const idx = tab.tabs.findIndex(
        (t) =>
          t.kind === "walkthrough" && t.walkthroughId === e.detail.walkthroughId,
      );
      if (idx >= 0) tab.closeTab(idx);
    }
    window.addEventListener("walkthrough.open", onOpen);
    window.addEventListener("walkthrough.renamed", onRenamed);
    window.addEventListener("walkthrough.close", onClose);
    return () => {
      window.removeEventListener("walkthrough.open", onOpen);
      window.removeEventListener("walkthrough.renamed", onRenamed);
      window.removeEventListener("walkthrough.close", onClose);
    };
  }, [tab, router]);

  function activateHome() {
    router.push("/");
  }
  function activateWalkthrough(walkthroughId: string) {
    router.push(`/walkthroughs/${walkthroughId}`);
  }

  return (
    <div
      data-testid="tab-shell"
      className="flex h-screen min-h-0 flex-col bg-[var(--bg-canvas)]"
    >
      {tab.showRestorePrompt ? (
        <RestorePrompt
          tabCount={tab.restoreTabCount}
          onAccept={() => {
            tab.acceptRestore();
            // After restore, jump to the leftmost walkthrough tab if any.
            const firstWalkthrough = hydratedTabsRef.current.find(
              (t) => t.kind === "walkthrough",
            );
            if (
              firstWalkthrough &&
              firstWalkthrough.kind === "walkthrough"
            ) {
              router.push(`/walkthroughs/${firstWalkthrough.walkthroughId}`);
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
      <div className="flex-1 min-h-0">{children}</div>
    </div>
  );
}
