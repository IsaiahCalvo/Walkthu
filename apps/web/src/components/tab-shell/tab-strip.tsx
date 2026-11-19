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
import { AvatarMenu } from "./avatar-menu";
import { TabPill } from "./tab-pill";

type Props = {
  state: TabState;
  actions: TabActions;
  user: { id: string; email: string | null; displayName: string | null };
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
  onActivateHome,
  onActivateWalkthrough,
}: Props) {
  const scroller = useRef<HTMLDivElement>(null);
  const [compactHome, setCompactHome] = useState(false);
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
        drawings.length > 2 && strip.clientWidth < 168 + drawings.length * 180,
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
    const left = active.offsetLeft;
    const right = left + active.offsetWidth;
    if (left < strip.scrollLeft) strip.scrollLeft = left;
    else if (right > strip.scrollLeft + strip.clientWidth)
      strip.scrollLeft = right - strip.clientWidth;
  }, [state.activeIndex, state.tabs]);

  function finishReorder({ active, over }: DragEndEvent) {
    if (over && active.id !== over.id) {
      flushSync(() => actions.reorderTabs(String(active.id), String(over.id)));
    }
  }

  return (
    <div
      data-testid="tab-strip"
      className="viewer-editorial flex h-8 shrink-0 items-center border-b border-[var(--border-1)] bg-[var(--bg-chrome)] pr-3"
    >
      <div
        ref={scroller}
        className="relative flex h-8 min-w-0 flex-1 items-stretch overflow-x-auto"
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
                    />
                  ),
              )}
            </div>
          </SortableContext>
        </DndContext>
      </div>
      <AvatarMenu user={user} />
    </div>
  );
}
