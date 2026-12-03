"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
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
import { renameWalkthroughAction } from "@/app/actions/walkthrough-management-actions";
import { RenameWalkthroughDialog } from "@/components/upload/home/rename-walkthrough-dialog";
import { orUnreachable } from "@/lib/server-reach";
import {
  announceWalkthroughRename,
  listenForWalkthroughRenamesInOtherTabs,
} from "@/lib/walkthrough-rename-sync";
import { AvatarMenu } from "./avatar-menu";
import { TabPill } from "./tab-pill";
import { NightlyTabBadge } from "@/components/nightly/nightly-brand";
import { webReleaseChannel } from "@/lib/release-channel";

type Props = {
  state: TabState;
  actions: TabActions;
  user: { id: string; email: string | null; displayName: string | null };
  isNightly?: boolean;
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
  user,
  isNightly,
  onActivateHome,
  onActivateWalkthrough,
}: Props) {
  const showNightlyBadge = isNightly ?? webReleaseChannel() === "nightly";
  const scroller = useRef<HTMLDivElement>(null);
  const [compactHome, setCompactHome] = useState(false);
  const [renaming, setRenaming] = useState<{ walkthroughId: string; name: string } | null>(
    null,
  );
  async function saveRename(
    walkthroughId: string,
    name: string,
    expectedName: string,
  ): Promise<string | null> {
    const result = await orUnreachable(
      renameWalkthroughAction({ walkthroughId, name, expectedName }),
    );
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
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 160, tolerance: 5 },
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
  const drawings = state.tabs.flatMap((tab) =>
    tab.kind === "walkthrough" ? [tab.walkthroughId] : [],
  );

  useLayoutEffect(() => {
    const strip = scroller.current;
    if (!strip || typeof ResizeObserver === "undefined") return;
    const measure = () =>
      setCompactHome(
        drawings.length > 0 &&
          (strip.clientWidth < 520 ||
            (drawings.length > 2 && strip.clientWidth < 168 + drawings.length * 180)),
      );
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(strip);
    return () => observer.disconnect();
  }, [drawings.length]);

  useEffect(() => {
    const strip = scroller.current;
    const active = strip?.querySelector<HTMLElement>('[data-active="true"]');
    if (!strip || !active) return;
    const reveal = () => {
      const left = active.offsetLeft;
      const right = left + active.offsetWidth;
      if (left < strip.scrollLeft) strip.scrollLeft = left;
      else if (right > strip.scrollLeft + strip.clientWidth)
        strip.scrollLeft = right - strip.clientWidth;
    };
    reveal();
    if (typeof ResizeObserver === "undefined") return;
    // The active tab can still grow, or the strip shrink, after this runs (the
    // font loads, the account menu fills in). Keep the active tab whole in
    // view then too, so the Nightly badge never sits over its end (#642).
    const observer = new ResizeObserver(reveal);
    observer.observe(strip);
    observer.observe(active);
    return () => observer.disconnect();
  }, [state.activeIndex, state.tabs, compactHome]);

  function finishReorder({ active, over }: DragEndEvent) {
    if (over && active.id !== over.id) {
      flushSync(() => actions.reorderTabs(String(active.id), String(over.id)));
    }
  }

  return (
    <div
      data-testid="tab-strip"
      className="viewer-editorial flex h-8 shrink-0 items-center border-b border-[var(--border-1)] bg-[var(--bg-chrome)] pr-3 pointer-coarse:h-11 pointer-coarse:pr-1 max-md:h-11 max-md:pr-1"
    >
      <div
        ref={scroller}
        className="relative flex h-8 min-w-0 flex-1 items-stretch overflow-x-auto overflow-y-hidden overscroll-x-contain touch-manipulation pointer-coarse:h-11 max-md:h-11"
      >
        <TabPill
          tab={{ kind: "home" }}
          compactHome={compactHome}
          isActive={state.activeIndex === 0}
          onActivate={() => {
            actions.setActive(0);
            onActivateHome();
          }}
        />
        <DndContext
          id="walkthrough-tabs"
          sensors={sensors}
          collisionDetection={closestCenter}
          modifiers={[withinTabList]}
          onDragEnd={finishReorder}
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
                      onActivate={() => {
                        actions.setActive(index);
                        onActivateWalkthrough(tab.walkthroughId, index);
                      }}
                      onClose={() => actions.closeTab(index)}
                      onRename={() =>
                        setRenaming({ walkthroughId: tab.walkthroughId, name: tab.name })
                      }
                    />
                  ),
              )}
            </div>
          </SortableContext>
        </DndContext>
      </div>
      {showNightlyBadge ? <NightlyTabBadge /> : null}
      <AvatarMenu
        user={user}
        onOpenSettings={() => {
          actions.setActive(0);
        }}
      />
      {renaming ? (
        <RenameWalkthroughDialog
          initialName={renaming.name}
          onSave={(name) => saveRename(renaming.walkthroughId, name, renaming.name)}
          onClose={() => setRenaming(null)}
        />
      ) : null}
    </div>
  );
}
