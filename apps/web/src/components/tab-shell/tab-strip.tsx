"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal, flushSync } from "react-dom";
import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
  type Modifier,
} from "@dnd-kit/core";
import {
  horizontalListSortingStrategy,
  SortableContext,
  sortableKeyboardCoordinates,
} from "@dnd-kit/sortable";
import type { TabActions, TabState } from "./tab-state";
import { RenameWalkthroughDialog } from "@/components/upload/home/rename-walkthrough-dialog";
import {
  resumePendingWalkthroughRenames,
  saveWalkthroughRename,
} from "@/lib/walkthrough-rename-outbox";
import { useWalksNotMine } from "@/lib/walks-not-mine";
import {
  announceWalkthroughRename,
  listenForWalkthroughRenamesInOtherTabs,
} from "@/lib/walkthrough-rename-sync";
import { heldTab, TAB_LIFT_MS, watchLostEnd } from "./held-tab";
import { TabPill } from "./tab-pill";
import { OpenDocumentsButton, TabContextMenu, type TabMenuAction, type TabMenuPoint } from "./tab-strip-menus";
import { useConfirmDialog } from "@/components/confirm-dialog";
import { swallowTrailingClick } from "@/lib/dismiss-rules";
import { askForWalkExport } from "@/lib/walk-export-request";
import {
  cancelTabFlip,
  playTabFlip,
  revealActiveTab,
  snapshotTabs,
  type TabSnapshot,
} from "./tab-strip-flip";
import { NightlyTabBadge } from "@/components/nightly/nightly-brand";
import { webReleaseChannel } from "@/lib/release-channel";
import { modalOpen } from "@/components/viewer/fit-shortcut-keys";
import { shouldIgnoreViewerHotkeyTarget } from "@/components/viewer/viewer-hotkeys";

type Props = {
  state: TabState;
  actions: TabActions;
  /** Closes several at once, and shows the tab that is left. */
  onCloseTabs: (walkthroughIds: readonly string[]) => void;
  /** A walk the phone's More menu asks to rename; the strip owns the dialog. */
  renameAsked?: { walkthroughId: string; name: string } | null;
  /** Saves a new name in place of the account's own save: files kept on
   * this device (guest-home.tsx). Null when saved, else why not. */
  onRename?: (walkthroughId: string, name: string) => Promise<string | null>;
  isNightly?: boolean;
  /** A guest from a link has this document alone: no Home tab, no closing the last one. */
  noHome?: boolean;
  onActivateHome: () => void;
  onActivateWalkthrough: (walkthroughId: string, index: number) => void;
};

const withinTabList: Modifier = ({
  transform,
  activeNodeRect,
  containerNodeRect,
}) => {
  if (!containerNodeRect || !activeNodeRect) return { ...transform, y: 0 };
  const left = containerNodeRect.left - activeNodeRect.left;
  const right = containerNodeRect.right - activeNodeRect.right;
  return {
    ...transform,
    y: 0,
    x: Math.min(right, Math.max(left, transform.x)),
  };
};

export function TabStrip({
  state,
  actions,
  onCloseTabs,
  renameAsked = null,
  onRename,
  isNightly,
  noHome = false,
  onActivateHome,
  onActivateWalkthrough,
}: Props) {
  const showNightlyBadge = isNightly ?? webReleaseChannel() === "nightly";
  const scroller = useRef<HTMLDivElement>(null);
  const [compactHome, setCompactHome] = useState(false);
  const [overflowing, setOverflowing] = useState(false);
  const [menu, setMenu] = useState<{ walkthroughId: string; at: TabMenuPoint } | null>(null);
  const { confirm, dialog: confirmDialog } = useConfirmDialog();
  const [renaming, setRenaming] = useState<{ walkthroughId: string; name: string } | null>(
    null,
  );
  const renameOff = useWalksNotMine();
  const [lastAsked, setLastAsked] = useState(renameAsked);
  if (renameAsked !== lastAsked) {
    setLastAsked(renameAsked);
    setRenaming(renameAsked);
  }
  async function saveRename(
    walkthroughId: string,
    name: string,
    expectedName: string,
  ): Promise<string | null> {
    if (onRename) return onRename(walkthroughId, name);
    // With no connection the rename is kept on this device and goes up by
    // itself when the connection is back (#1029).
    const result = await saveWalkthroughRename({ walkthroughId, name, expectedName });
    if (!result.ok) {
      // Renamed elsewhere: show that name here, so the next try starts from it.
      if ("currentName" in result && result.currentName) {
        announceWalkthroughRename(walkthroughId, result.currentName);
      }
      return result.reason;
    }
    // The tab, Home's card and the viewer all listen for this, in every tab.
    announceWalkthroughRename(walkthroughId, name);
    return null;
  }
  useEffect(() => listenForWalkthroughRenamesInOtherTabs(), []);
  // The strip is up for the whole session: send renames an earlier visit kept.
  const ownRenames = !onRename;
  useEffect(() => (ownRenames ? resumePendingWalkthroughRenames() : undefined), [ownRenames]);
  const liftedAt = useRef(0);
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: TAB_LIFT_MS, tolerance: 5 },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
      keyboardCodes: {
        start: ["Space"],
        cancel: ["Escape"],
        end: ["Enter", "Space"],
      },
    }),
  );
  function showWalkthrough(walkthroughId: string) {
    const index = state.tabs.findIndex((tab) => tab.kind === "walkthrough" && tab.walkthroughId === walkthroughId);
    if (index === -1) return;
    actions.setActive(index);
    onActivateWalkthrough(walkthroughId, index);
  }
  const openDocuments = state.tabs.flatMap((tab) =>
    tab.kind === "walkthrough" ? [{ walkthroughId: tab.walkthroughId, name: tab.name || "Walkthrough" }] : [],
  );
  const drawings = openDocuments.map((tab) => tab.walkthroughId);
  const menuTab = menu ? openDocuments.find((tab) => tab.walkthroughId === menu.walkthroughId) : undefined;
  /** Close all asks once, as Survey's; nothing is lost, so the rest never ask. */
  async function closeAll() {
    if (drawings.length > 1) {
      const sure = await confirm({
        title: `Close all open documents (${drawings.length})?`,
        message: "They stay in Documents.",
        confirmLabel: "Close all",
      });
      if (!sure) return;
    }
    onCloseTabs(drawings);
  }
  function runTabMenu(action: TabMenuAction, tab: { walkthroughId: string; name: string }) {
    if (action === "close") onCloseTabs([tab.walkthroughId]);
    else if (action === "closeOthers") onCloseTabs(drawings.filter((id) => id !== tab.walkthroughId));
    else if (action === "closeAll") void closeAll();
    else if (action === "rename") setRenaming(tab);
    else {
      showWalkthrough(tab.walkthroughId);
      askForWalkExport(tab.walkthroughId);
    }
  }

  useLayoutEffect(() => {
    const strip = scroller.current;
    if (!strip || typeof ResizeObserver === "undefined") return;
    const measure = () => {
      setOverflowing(strip.scrollWidth > strip.clientWidth + 1);
      setCompactHome(
        drawings.length > 0 &&
          (strip.clientWidth < 520 ||
            (drawings.length > 2 && strip.clientWidth < 168 + drawings.length * 180)),
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(strip);
    return () => observer.disconnect();
  }, [drawings.length]);

  // A tab opening or closing, the Home tab narrowing, or the active tab
  // changing (the strip scrolls to show it) moves every tab in one frame;
  // the strip glides there instead (tab-strip-flip.ts). A drag reorder is
  // not a change here: it glides itself. Where the tabs are drawn is read
  // during the render that changes them, before React commits it.
  const activeTab = state.tabs[state.activeIndex];
  const activeKey = activeTab?.kind === "walkthrough" ? activeTab.walkthroughId : "home";
  const activeWalkthroughId = activeTab?.kind === "walkthrough" ? activeTab.walkthroughId : null;
  const tabSetKey = [compactHome ? "c" : "w", activeKey, ...[...drawings].sort()].join("|");
  const flip = useRef<{ key: string; before: TabSnapshot | null }>({ key: tabSetKey, before: null });
  if (flip.current.key !== tabSetKey) {
    flip.current = { key: tabSetKey, before: snapshotTabs(scroller.current) };
  }
  useLayoutEffect(() => {
    const strip = scroller.current;
    const { before } = flip.current;
    flip.current.before = null;
    revealActiveTab(strip);
    playTabFlip(strip, before);

    const active = strip?.querySelector<HTMLElement>('[data-active="true"]');
    if (!strip || !active || typeof ResizeObserver === "undefined") return;
    // Fonts and account controls can change the tab's available space after
    // the initial reveal, so keep it visible when either size changes.
    const observer = new ResizeObserver(() => revealActiveTab(strip));
    observer.observe(strip);
    observer.observe(active);
    return () => observer.disconnect();
  }, [tabSetKey]);

  // A wheel or a swipe takes the strip over: the glide gives way at once.
  useEffect(() => {
    const strip = scroller.current;
    if (!strip) return;
    const stop = () => cancelTabFlip(strip);
    strip.addEventListener("wheel", stop, { passive: true });
    strip.addEventListener("touchstart", stop, { passive: true });
    return () => {
      strip.removeEventListener("wheel", stop);
      strip.removeEventListener("touchstart", stop);
    };
  }, []);

  // Survey's keys (its utils/tabKeys.js): Alt + Shift + ] shows the next open
  // document, Alt + Shift + [ the one before, wrapping round. By key code,
  // since Alt and Shift change what these keys type on a Mac.
  const step = useRef<(by: 1 | -1) => boolean>(() => false);
  useEffect(() => {
    step.current = (by) => {
      if (drawings.length === 0) return false;
      const at = activeWalkthroughId ? drawings.indexOf(activeWalkthroughId) : -1;
      const next = drawings[at === -1 ? (by > 0 ? 0 : drawings.length - 1) : (at + by + drawings.length) % drawings.length]!;
      if (next === activeWalkthroughId) return false;
      showWalkthrough(next);
      return true;
    };
  });
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!event.altKey || !event.shiftKey || event.metaKey || event.ctrlKey) return;
      const by = event.code === "BracketRight" ? 1 : event.code === "BracketLeft" ? -1 : 0;
      if (!by || shouldIgnoreViewerHotkeyTarget(event.target) || modalOpen()) return;
      if (step.current(by)) event.preventDefault();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  function finishReorder(event: DragEndEvent) {
    const { active, over } = event;
    const held = heldTab(event, performance.now() - liftedAt.current);
    liftedAt.current = 0;
    if (held === "open") {
      showWalkthrough(String(active.id));
      return;
    }
    if (held === "menu") {
      // Under the tab, not under the finger that is still leaving the glass.
      const tab = active.rect.current.initial;
      const finger = (event.activatorEvent as TouchEvent).touches[0];
      swallowTrailingClick();
      setMenu({
        walkthroughId: String(active.id),
        at: { x: finger?.clientX ?? tab?.left ?? 0, y: tab?.bottom ?? finger?.clientY ?? 0, returnFocus: null },
      });
      return;
    }
    if (over && active.id !== over.id) {
      flushSync(() => actions.reorderTabs(String(active.id), String(over.id)));
    }
  }

  return (
    <>
    <div
      data-testid="tab-strip"
      // A phone shows no tabs, as Survey's and Plot's: an open walk has Back in
      // its own header (phone-walk-frame.tsx).
      className="viewer-editorial phone:hidden relative flex h-[33px] shrink-0 items-center border-b border-[var(--border-1)] bg-[var(--bg-chrome)] pr-3"
    >
      <div
        ref={scroller}
        className="relative flex h-8 min-w-0 flex-1 items-stretch overflow-x-auto overflow-y-hidden overscroll-x-contain touch-manipulation"
      >
        {noHome ? null : (
          <TabPill
            tab={{ kind: "home" }}
            compactHome={compactHome}
            isActive={state.activeIndex === 0}
            onActivate={() => {
              actions.setActive(0);
              onActivateHome();
            }}
          />
        )}
        <DndContext
          id="walkthrough-tabs"
          sensors={sensors}
          collisionDetection={closestCenter}
          modifiers={[withinTabList]}
          onDragStart={(event) => {
            const at = performance.now();
            liftedAt.current = at;
            watchLostEnd(event, () => liftedAt.current !== at, () => showWalkthrough(String(event.active.id)));
            cancelTabFlip(scroller.current);
          }}
          onDragEnd={finishReorder}
          onDragCancel={() => {
            liftedAt.current = 0;
          }}
        >
          <SortableContext
            items={drawings}
            strategy={horizontalListSortingStrategy}
          >
            <div className="flex min-w-fit flex-1">
              {state.tabs.map(
                (tab, index) =>
                  tab.kind === "walkthrough" && (
                    <TabPill
                      key={tab.walkthroughId}
                      tab={tab}
                      isActive={index === state.activeIndex}
                      onActivate={() => showWalkthrough(tab.walkthroughId)}
                      onClose={noHome && drawings.length < 2 ? undefined : () => actions.closeTab(index)}
                      onOpenMenu={(at) => setMenu({ walkthroughId: tab.walkthroughId, at })}
                      onRename={renameOff.has(tab.walkthroughId) ? undefined : () =>
                        setRenaming({ walkthroughId: tab.walkthroughId, name: tab.name })
                      }
                    />
                  ),
              )}
            </div>
          </SortableContext>
        </DndContext>
      </div>
      {overflowing && openDocuments.length > 0 ? (
        <OpenDocumentsButton
          documents={openDocuments}
          activeId={activeWalkthroughId}
          onPick={showWalkthrough}
          onCloseTab={(walkthroughId) => onCloseTabs([walkthroughId])}
          onCloseAll={() => void closeAll()}
        />
      ) : null}
      {showNightlyBadge ? <NightlyTabBadge /> : null}
    </div>
      {menu && menuTab ? (
        <TabContextMenu
          at={menu.at}
          name={menuTab.name}
          documentCount={drawings.length}
          canRename={!renameOff.has(menuTab.walkthroughId)}
          onAction={(action) => runTabMenu(action, menuTab)}
          onClose={() => setMenu(null)}
        />
      ) : null}
      {confirmDialog}
      {/* On the page itself: a phone's bottom bar stood over its cover. */}
      {renaming ? createPortal(
        <RenameWalkthroughDialog
          initialName={renaming.name}
          onSave={(name) => saveRename(renaming.walkthroughId, name, renaming.name)}
          onClose={() => setRenaming(null)}
        />,
        document.body,
      ) : null}
    </>
  );
}
