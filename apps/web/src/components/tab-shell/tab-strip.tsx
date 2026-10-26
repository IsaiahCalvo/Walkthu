"use client";

import { useState, type CSSProperties } from "react";
import { renameWalkthroughAction } from "@/app/actions/walkthrough-management-actions";
import { dispatchWalkthroughEvent } from "@/lib/walkthrough-events";
import { requestWalkthroughPdfExport } from "@/lib/pdf-export-requests";
import TabBar, { type TabMenuAction } from "../viewer/survey/tabs/TabBar";
import { TooltipProvider } from "../viewer/survey/tabs/Tooltip";
import type { TabActions, TabId, TabState } from "./tab-state";

type Props = {
  state: TabState;
  actions: TabActions;
  canDownload?: (walkthroughId: string) => boolean | undefined;
  user: { id: string; email: string | null; displayName: string | null };
  onActivateHome: () => void;
  onActivateWalkthrough: (walkthroughId: string, index: number) => void;
};

const tabKey = (tab: TabId) =>
  tab.kind === "home" ? "home" : tab.walkthroughId;

export function TabStrip({
  state,
  actions,
  canDownload,
  user,
  onActivateHome,
  onActivateWalkthrough,
}: Props) {
  const [rename, setRename] = useState<{ id: string; name: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const activate = (id: string) => {
    const index = state.tabs.findIndex((tab) => tabKey(tab) === id);
    const tab = state.tabs[index];
    if (!tab) return;
    actions.setActive(index);
    if (tab.kind === "home") onActivateHome();
    else onActivateWalkthrough(tab.walkthroughId, index);
  };

  const close = (id: string) => {
    const index = state.tabs.findIndex(
      (tab) => tab.kind === "walkthrough" && tab.walkthroughId === id,
    );
    if (index >= 0) actions.closeTab(index);
  };

  const menuAction = (action: TabMenuAction, id: string | null) => {
    if (action === "close" && id) {
      close(id);
      return;
    }
    if (action === "closeAll" || action === "closeOthers") {
      const indices = state.tabs.flatMap((tab, index) =>
        tab.kind === "walkthrough" &&
        (action === "closeAll" || tab.walkthroughId !== id)
          ? [index]
          : [],
      );
      if (
        action === "closeAll" && indices.length > 1 &&
        !window.confirm(`Close all open documents (${indices.length})? They stay in Home.`)
      ) return;

      actions.closeTabs(indices.flatMap((index) => {
        const tab = state.tabs[index];
        return tab?.kind === "walkthrough" ? [tab.walkthroughId] : [];
      }));
      // After a bulk close, the retained tab owns the route at its new index.
      if (action === "closeOthers" && id) {
        actions.setActive(1);
        onActivateWalkthrough(id, 1);
      } else {
        actions.setActive(0);
        onActivateHome();
      }
      return;
    }
    const tab = state.tabs.find(
      (tab) => tab.kind === "walkthrough" && tab.walkthroughId === id,
    );
    if (tab?.kind !== "walkthrough") return;
    if (action === "rename") {
      setError(null);
      setRename({ id: tab.walkthroughId, name: tab.name });
    }
    if (action === "download" && canDownload?.(tab.walkthroughId) !== false) {
      activate(tab.walkthroughId);
      requestWalkthroughPdfExport(tab.walkthroughId);
    }
  };

  const saveName = async () => {
    if (!rename || saving) return;
    setSaving(true);
    setError(null);
    try {
      const name = rename.name.trim();
      const result = await renameWalkthroughAction({ walkthroughId: rename.id, name });
      if (!result.ok) {
        setError(result.reason);
        return;
      }
      actions.renameTab(rename.id, name);
      dispatchWalkthroughEvent("walkthrough.renamed", {
        walkthroughId: rename.id,
        name,
      });
      setRename(null);
    } catch {
      setError("Could not rename this walkthrough. Try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <TooltipProvider>
      <div
        data-testid="tab-strip"
        style={{ lineHeight: "normal", "--viewer-font-sans": '-apple-system, BlinkMacSystemFont, "SF Pro Display", "SF Pro Text", "Helvetica Neue", "Segoe UI", Roboto, Ubuntu, "Noto Sans", Arial, sans-serif' } as CSSProperties}
        className="viewer-editorial flex min-w-0 shrink-0 items-center justify-between border-b border-[var(--border-1)] bg-[var(--bg-chrome)] pr-3"
      >
        <div className="min-w-0 flex-1">
          <TabBar
            tabs={state.tabs.map((tab) => ({
              id: tabKey(tab),
              name: tab.kind === "home" ? "Home" : tab.name || "Walkthrough",
              isHome: tab.kind === "home",
              // Read the latest saved sheet when the menu evaluates availability.
              get canDownload() {
                return tab.kind === "walkthrough" ? canDownload?.(tab.walkthroughId) : false;
              },
            }))}
            activeTabId={tabKey(state.tabs[state.activeIndex] ?? { kind: "home" })}
            signedIn={Boolean(user.id)}
            onTabClick={activate}
            onTabClose={close}
            onTabMenuAction={menuAction}
            onTabReorder={(tabs) => actions.reorderTabs(
              tabs.filter((tab) => !tab.isHome).map((tab) => tab.id),
            )}
          />
        </div>
      </div>
      {rename ? (
        <div
          className="fixed inset-0 z-[6100] flex items-center justify-center bg-black/40"
          onKeyDown={(event) => {
            if (event.key === "Escape" && !saving) setRename(null);
          }}
        >
          <form
            role="dialog"
            aria-modal="true"
            aria-labelledby="rename-tab-heading"
            className="w-[min(400px,calc(100vw-32px))] rounded-md border border-[var(--border-1)] bg-[var(--bg-elev-2)] p-4 text-[var(--text-primary)] shadow-xl"
            onSubmit={(event) => { event.preventDefault(); void saveName(); }}
            onKeyDown={(event) => {
              if (event.key !== "Tab") return;
              const fields = Array.from(event.currentTarget.querySelectorAll<HTMLElement>(
                "input:not(:disabled), button:not(:disabled)",
              ));
              const first = fields[0];
              const last = fields[fields.length - 1];
              if (event.shiftKey && document.activeElement === first) {
                event.preventDefault();
                last?.focus();
              } else if (!event.shiftKey && document.activeElement === last) {
                event.preventDefault();
                first?.focus();
              }
            }}
          >
            <h2 id="rename-tab-heading" className="mb-3 text-sm font-medium">Rename document</h2>
            <label className="block text-xs">
              Name
              <input
                autoFocus
                maxLength={200}
                value={rename.name}
                disabled={saving}
                onChange={(event) => setRename({ ...rename, name: event.target.value })}
                className="mt-1 w-full rounded border border-[var(--border-1)] bg-[var(--bg-canvas)] px-2 py-2 text-sm"
              />
            </label>
            {error ? <p role="alert" className="mt-2 text-xs text-[var(--destructive)]">{error}</p> : null}
            <div className="mt-4 flex justify-end gap-3 text-xs">
              <button type="button" disabled={saving} onClick={() => setRename(null)}>Cancel</button>
              <button
                type="submit"
                disabled={saving || !rename.name.trim()}
                className="rounded bg-[var(--accent)] px-3 py-2 text-[var(--bg-canvas)] disabled:opacity-50"
              >
                {saving ? "Saving…" : "Save"}
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </TooltipProvider>
  );
}
