"use client";

/**
 * Survey's small menu over words picked with Text Select (Survey src/
 * components/TextSelectionQuickMenu.jsx): Highlight, Underline, Squiggle and
 * Strike Through, then Copy. It shows once the pick has stopped changing,
 * sits over the words or under them, and goes away on Escape, on a press
 * elsewhere and after one of its actions. Its place is Survey's own rule.
 */

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { overThePage } from "@/lib/over-the-page";
import { ACTION_GLYPHS } from "@/components/ui/action-icons";
import { followFrames, onCameraMove } from "@/lib/follow-frames";
import { occludedViewerBounds, offPinnedTools } from "@/lib/keep-on-screen";
import type { TextMarkupKind } from "@/lib/text-markup";
import { useTooltip } from "@/vendor/survey-viewer/src/components/Tooltip";
import {
  TEXT_SELECTION_QUICK_MENU_MARKS,
  computeTextSelectionQuickMenuPosition,
  copyTextSelection,
  unionClientRects,
} from "@/vendor/survey-viewer/src/utils/textSelectionQuickMenu.js";
import { MaskedToolIcon } from "../masked-tool-icon";
import { useWheelThrough } from "@/lib/wheel-through";
import type { PageTextPick } from "./text-selection-marks";
import { isCoarse, ownRange, type LiveTextPick } from "./use-live-text-pick";
import "./text-selection-quick-menu.css";

const TAP_SLOP_PX = 10;

const ICON: Record<TextMarkupKind, string> = {
  highlight: "/survey-icons/tools/highlight-text.svg",
  underline: "/survey-icons/tools/text-underline.svg",
  squiggly: "/survey-icons/tools/text-squiggly.svg",
  strikeout: "/survey-icons/tools/text-strikeout.svg",
};

export function TextSelectionQuickMenu({
  owner,
  live,
  quiet = false,
  paints,
  activeKinds,
  onMark,
}: {
  owner: string;
  live: LiveTextPick;
  /** Another menu is open on the same words. */
  quiet?: boolean;
  /** The colour each mark will paint. */
  paints: Record<TextMarkupKind, { color: string }>;
  /** The marks that already lie on all of the picked words. */
  activeKinds: (picks: readonly PageTextPick[]) => readonly TextMarkupKind[];
  /** Adds the mark, or takes it off words that have it. */
  onMark: (kind: TextMarkupKind, picks: readonly PageTextPick[]) => void;
}) {
  const [dismissed, setDismissed] = useState("");
  const [pressing, setPressing] = useState(false);
  const [place, setPlace] = useState<ReturnType<typeof computeTextSelectionQuickMenuPosition>>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const wheelMenu = useWheelThrough(menuRef);
  const tip = useTooltip();
  const { picks, key, settled } = live;
  const keyRef = useRef(key);
  useLayoutEffect(() => {
    keyRef.current = key;
  }, [key]);
  // A dismissed menu stays away until the pick changes.
  if (dismissed && dismissed !== key) setDismissed("");
  const visible = settled && !quiet && !pressing && dismissed !== key;

  // A press elsewhere hides it. One that leaves the pick as it was (a click,
  // not a drag) dismisses it. A right click on the words brings it back.
  useEffect(() => {
    let down: { x: number; y: number; key: string; onPage: boolean } | null = null;
    let timer = 0;
    // Two fingers zoom, and a zoom keeps the words and their menu.
    const fingers = new Set<number>();
    const onDown = (event: PointerEvent) => {
      if (event.pointerType === "touch") {
        if (event.isPrimary) fingers.clear();
        fingers.add(event.pointerId);
        if (fingers.size > 1) {
          down = null;
          return;
        }
      }
      if (event.button === 2 || menuRef.current?.contains(event.target as Node)) return;
      const viewer = (event.target as Element | null)?.closest?.("[data-survey-page-engine]");
      down = {
        x: event.clientX,
        y: event.clientY,
        key: keyRef.current,
        onPage: event.button === 0 && !event.shiftKey && Boolean(viewer),
      };
      setPressing(true);
    };
    const onUp = (event: PointerEvent) => {
      const start = down;
      down = null;
      fingers.delete(event.pointerId);
      setPressing(fingers.size > 0);
      if (!start?.key) return;
      const moved = Math.hypot(event.clientX - start.x, event.clientY - start.y) > TAP_SLOP_PX;
      // Cancelled: the browser took the press for a scroll.
      if (moved || event.type !== "pointerup") return;
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        if (!ownRange(owner) || keyRef.current !== start.key) return;
        setDismissed(start.key);
        // A plain click on blank paper, or beside the page, lets the words go
        // as in Survey. A tool bar click keeps them: it marks them.
        if (start.onPage) window.getSelection()?.removeAllRanges();
      }, 60);
    };
    const onContextMenu = (event: MouseEvent) => {
      const layer = (event.target as Element | null)?.closest?.<HTMLElement>("[data-pdf-text-selection-layer]");
      if (!keyRef.current || layer?.dataset.pdfTextSelectionLayer !== owner || !ownRange(owner)) return;
      event.preventDefault();
      event.stopPropagation();
      setPressing(false);
      setDismissed("");
    };
    window.addEventListener("pointerdown", onDown, true);
    window.addEventListener("pointerup", onUp, true);
    window.addEventListener("pointercancel", onUp, true);
    window.addEventListener("contextmenu", onContextMenu, true);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("pointerup", onUp, true);
      window.removeEventListener("pointercancel", onUp, true);
      window.removeEventListener("contextmenu", onContextMenu, true);
    };
  }, [owner]);

  // The first Escape closes only the menu, so Ctrl+C still works; the next
  // one lets the words go (selection-mode.tsx).
  useEffect(() => {
    if (!visible) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopImmediatePropagation();
      setDismissed(keyRef.current);
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [visible]);

  const follow = useCallback(() => {
    const menu = menuRef.current;
    const range = ownRange(owner);
    if (!menu || !range) return;
    const node = range.startContainer;
    const size = { width: menu.offsetWidth, height: menu.offsetHeight };
    const selectionRect = unionClientRects(range.getClientRects());
    const next = offPinnedTools(occludedViewerBounds(node instanceof Element ? node : node.parentElement), size, (bounds) =>
      computeTextSelectionQuickMenuPosition({
        selectionRect,
        bounds,
        menuWidth: size.width,
        menuHeight: size.height,
        pointer: isCoarse() ? "coarse" : "fine",
      }));
    // Before this frame is drawn: by way of React the bar came a frame late.
    if (next) {
      menu.style.left = `${next.left}px`;
      menu.style.top = `${next.top}px`;
    }
    setPlace((was) =>
      was && next && was.left === next.left && was.top === next.top && was.placement === next.placement ? was : next,
    );
  }, [owner]);

  // It follows the words through scrolls and zooms, which move the page by
  // transform and send no event of their own.
  useLayoutEffect(() => {
    if (!visible) return;
    follow();
    const follower = followFrames(follow);
    const start = ownRange(owner)?.startContainer;
    const page = start instanceof Element ? start : start?.parentElement;
    const stopCamera = page ? onCameraMove(page, follower.wake) : () => {};
    document.addEventListener("selectionchange", follower.wake);
    return () => {
      document.removeEventListener("selectionchange", follower.wake);
      stopCamera();
      follower.stop();
    };
  }, [follow, owner, visible]);

  if (key === "") return null;
  const shown = visible && place !== null;
  const active = activeKinds(picks);
  const run = (act: () => void) => {
    setDismissed(key);
    act();
  };
  return createPortal(
    <div
      ref={wheelMenu}
      className="text-selection-quick-menu"
      data-text-selection-quick-menu=""
      data-placement={place?.placement}
      data-visible={shown}
      role="toolbar"
      aria-label="Text selection actions"
      aria-hidden={shown ? undefined : true}
      style={{ left: place?.left ?? 0, top: place?.top ?? 0 }}
      // A press here must not let go of the words it is about to act on.
      onPointerDown={(event) => event.preventDefault()}
      onMouseDown={(event) => event.preventDefault()}
    >
      {TEXT_SELECTION_QUICK_MENU_MARKS.map(({ id, label }) => {
        const on = active.includes(id);
        return (
          <button
            key={id}
            type="button"
            className="text-selection-quick-menu__button"
            aria-label={`${on ? "Remove" : "Add"} ${label.toLowerCase()} on selected text`}
            aria-pressed={on}
            {...tip(on ? `Remove ${label}` : label, "below")}
            onClick={() =>
              run(() => {
                onMark(id, picks);
                // The mark shows in its own colour, not under the pick's blue.
                window.getSelection()?.removeAllRanges();
              })
            }
          >
            <MaskedToolIcon src={ICON[id]} className="h-[18px] w-[18px]" />
            <span aria-hidden="true" className="text-selection-quick-menu__paint" style={{ background: paints[id].color }} />
          </button>
        );
      })}
      <span className="text-selection-quick-menu__divider" aria-hidden="true" />
      <button
        type="button"
        className="text-selection-quick-menu__button"
        aria-label="Copy selected text"
        {...tip("Copy", "below")}
        onClick={() => run(() => void copyTextSelection(window.getSelection()?.toString() ?? ""))}
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          {ACTION_GLYPHS.copy}
        </svg>
      </button>
    </div>,
    overThePage(),
  );
}
