"use client";

import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { dragGlide, useDropGlide } from "@/lib/drag-motion";
import { useRef } from "react";
import type { TabMenuPoint } from "./tab-strip-menus";
import type { TabId } from "./tab-state";

type Props = {
  tab: TabId;
  isActive: boolean;
  onActivate: () => void;
  onClose?: () => void;
  /** Double-click on a walkthrough tab's name renames it. */
  onRename?: () => void;
  /** Right click, the Menu key or Shift+F10 opens the tab's menu there. */
  onOpenMenu?: (at: TabMenuPoint) => void;
  compactHome?: boolean;
};

function tabClass(active: boolean) {
  const base =
    "relative flex h-8 pointer-coarse:h-11 max-md:h-11 items-center border-r border-r-[var(--border-1)] border-t-2 px-[10px] text-[length:var(--kv-size-tab-text)] select-none";
  return active
    ? base +
        " border-t-[var(--accent)] bg-[var(--surface-2)] text-[var(--text-primary)] font-medium"
    : base +
        " border-t-transparent bg-[var(--bg-chrome)] text-[var(--text-muted)] hover:bg-[var(--hover-ground)] [&:active:not(:has([data-tab-close]:active))]:bg-[var(--pressed-ground)] [&:active:not(:has([data-tab-close]:active))]:transition-none";
}

function DrawingTab({
  tab,
  isActive,
  onActivate,
  onClose,
  onRename,
  onOpenMenu,
}: Props & { tab: Extract<TabId, { kind: "walkthrough" }> }) {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    isDragging,
    transform,
    transition,
  } = useSortable({ id: tab.walkthroughId, transition: dragGlide() });
  const glideRef = useDropGlide<HTMLDivElement>(isDragging);
  const name = tab.name || "Walkthrough";
  const keyboardMenuAt = useRef(-Infinity);
  return (
    <div
      ref={(node) => {
        setNodeRef(node);
        glideRef.current = node;
      }}
      data-testid="tab-pill-walkthrough"
      data-walkthrough-id={tab.walkthroughId}
      data-active={isActive}
      data-drag-lifted={isDragging ? "" : undefined}
      className={
        tabClass(isActive) +
        // TouchSensor activates on a 160ms hold; keeping touch-manipulation at
        // rest lets sideways swipes scroll the strip and vertical swipes chain
        // to the page, locking touch-none only once a drag starts (#554).
        // On a phone the active tab keeps room for its name next to the
        // pinned Home tab and the Nightly badge (#714).
        ` min-w-24 max-w-[280px] flex-[1_1_220px] gap-[7px] ${
          isActive ? "pointer-coarse:min-w-[136px] max-md:min-w-[136px]" : ""
        } ${
          isDragging ? "touch-none" : "touch-manipulation"
        } pointer-coarse:gap-0 pointer-coarse:pr-0 max-md:gap-0 max-md:pr-0`
      }
      style={{
        transform: CSS.Translate.toString(transform),
        transition,
        zIndex: isDragging ? 5 : undefined,
      }}
      onMouseDown={(event) => {
        if (event.button === 1) event.preventDefault();
      }}
      onAuxClick={(event) => {
        if (event.button !== 1) return;
        event.preventDefault();
        onClose?.();
      }}
      onContextMenu={(event) => {
        event.preventDefault();
        // The Menu key already opened it; the browser's own contextmenu event
        // that follows is not a second open.
        if (performance.now() - keyboardMenuAt.current < 600) return;
        onOpenMenu?.({ x: event.clientX, y: event.clientY, returnFocus: null });
      }}
    >
      <button
        type="button"
        ref={setActivatorNodeRef}
        {...attributes}
        {...listeners}
        aria-current={isActive ? "page" : undefined}
        // The whole tab takes the hover and the press, not this part of it.
        data-plain-states
        onClick={onActivate}
        onDoubleClick={onRename}
        onKeyDown={(event) => {
          if (event.key === "ContextMenu" || (event.shiftKey && event.key === "F10")) {
            event.preventDefault();
            keyboardMenuAt.current = performance.now();
            const rect = event.currentTarget.getBoundingClientRect();
            onOpenMenu?.({ x: rect.left + 8, y: rect.bottom, returnFocus: event.currentTarget });
            return;
          }
          listeners?.onKeyDown?.(event);
        }}
        className="-mt-[2px] h-[calc(100%+2px)] flex min-w-0 flex-1 cursor-grab items-center pt-[2px] pl-[19px] max-md:pl-1 max-sm:pl-1 text-left active:cursor-grabbing"
      >
        {/* The name alone holds the hint, so it sits right under the words. */}
        <span className="min-w-0 flex-1 truncate" data-tip={name} data-tip-side="below">
          {name}
        </span>
      </button>
      {onClose && (
        <button
          type="button"
          aria-label={`Close ${name}`}
          data-tip="Close tab"
          data-tab-close
          data-plain-states
          data-tip-side="below"
          className="flex shrink-0 items-center justify-center rounded p-[3px] text-[var(--text-3)] transition-colors hover:text-[var(--text-primary)] pointer-coarse:h-11 pointer-coarse:w-11 pointer-coarse:min-h-[44px] pointer-coarse:min-w-[44px] pointer-coarse:p-0 max-md:h-11 max-md:w-11 max-md:min-h-[44px] max-md:min-w-[44px] max-md:p-0"
          onClick={onClose}
        >
          <svg
            width="11"
            height="11"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <path d="M18 6 6 18M6 6l12 12" />
          </svg>
        </button>
      )}
    </div>
  );
}

export function TabPill(props: Props) {
  if (props.tab.kind === "walkthrough")
    return <DrawingTab {...props} tab={props.tab} />;
  return (
    <button
      type="button"
      data-testid="tab-pill-home"
      data-active={props.isActive}
      onClick={props.onActivate}
      aria-label="Home tab"
      aria-current={props.isActive ? "page" : undefined}
      data-tip="Home"
      data-tip-side="below"
      // Pinned at the strip's left edge, so a phone that scrolls the strip to
      // a later walk still shows the way back to Home (#714). Its fill is
      // opaque, so the tabs scroll under it.
      className={
        tabClass(props.isActive) +
        " sticky left-0 z-[2]" +
        (props.compactHome
          ? " w-10 shrink-0 justify-center pointer-coarse:w-11 max-md:w-11"
          : " w-[168px] shrink-0 gap-[7px] max-md:w-auto max-md:px-3")
      }
    >
      <svg
        width="13"
        height="13"
        viewBox="0 0 192 192"
        fill="none"
        stroke="currentColor"
        strokeWidth="12"
        aria-hidden="true"
      >
        <path
          d="M41.733 160.134v-59.2H21.999L96 31.865l74 69.067h-19.733v59.201H110.8v-44.4H81.2v44.4z"
          strokeLinejoin="round"
        />
      </svg>
      {!props.compactHome && <span>Home</span>}
    </button>
  );
}
