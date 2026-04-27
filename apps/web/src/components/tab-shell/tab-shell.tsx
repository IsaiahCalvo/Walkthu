"use client";

import { useEffect, useState } from "react";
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
  const [initialTabs] = useState<TabId[]>(() => {
    // SSR guard — this runs once on client mount only because the parent
    // <TabShellWrapper> RSC guarantees we never SSR this component
    // (the `<TabShell>` itself is mounted on the client; the children RSC
    //  is rendered server-side and passed as a prop).
    if (typeof window === "undefined") return [{ kind: "home" }];

    // Synthesize a deep-link tab if the user landed on /walkthroughs/<id>.
    const path = window.location.pathname;
    const match = path.match(/^\/walkthroughs\/([^/?#]+)/);
    const stored = loadTabsFromStorage();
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
    return stored;
  });

  const tab = useTabState(initialTabs);
  const router = useRouter();

  // Set the global flag so HomeTabContent's fallback can detect tab-shell ownership.
  useEffect(() => {
    window.__walkthroughTabShellMounted = true;
    return () => {
      window.__walkthroughTabShellMounted = false;
    };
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
  function activateWalkthrough(walkthroughId: string, _index: number) {
    router.push(`/walkthroughs/${walkthroughId}`);
  }

  return (
    <div
      data-testid="tab-shell"
      className="flex min-h-screen flex-col bg-[var(--bg-canvas)]"
    >
      {tab.showRestorePrompt ? (
        <RestorePrompt
          tabCount={tab.restoreTabCount}
          onAccept={() => {
            tab.acceptRestore();
            // After restore, jump to the leftmost walkthrough tab if any.
            const firstWalkthrough = initialTabs.find(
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
