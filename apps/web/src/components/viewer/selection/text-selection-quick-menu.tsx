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
import { ACTION_GLYPHS } from "@/components/ui/action-icons";
import { occludedViewerBounds } from "@/lib/keep-on-screen";
import type { TextMarkupKind } from "@/lib/text-markup";
import { useTooltip } from "@/vendor/survey-viewer/src/components/Tooltip";
import {
  TEXT_SELECTION_QUICK_MENU_MARKS,
  computeTextSelectionQuickMenuPosition,
  copyTextSelection,
  unionClientRects,
} from "@/vendor/survey-viewer/src/utils/textSelectionQuickMenu.js";
import { MaskedToolIcon } from "../masked-tool-icon";
import { pickedTextByPage, type PageTextPick } from "./text-selection-marks";
import "./text-selection-quick-menu.css";

const SETTLE_MS_FINE = 120;
const SETTLE_MS_COARSE = 320;
const TAP_SLOP_PX = 10;

const ICON: Record<TextMarkupKind, string> = {
  highlight: "/survey-icons/tools/highlight-text.svg",
  underline: "/survey-icons/tools/text-underline.svg",
  squiggly: "/survey-icons/tools/text-squiggly.svg",
  strikeout: "/survey-icons/tools/text-strikeout.svg",
};

const isCoarse = () => Boolean(window.matchMedia?.("(pointer: coarse)")?.matches);

/** The live selection, when it is in this walk's own text layers. */
function ownRange(owner: string): Range | null {
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0 || selection.isCollapsed) return null;
  const range = selection.getRangeAt(0);
  const layerOf = (node: Node) =>
    (node instanceof Element ? node : node.parentElement)?.closest<HTMLElement>("[data-pdf-text-selection-layer]");
  const layer = layerOf(range.startContainer) ?? layerOf(range.endContainer);
  return layer?.dataset.pdfTextSelectionLayer === owner ? range : null;
}

const keyOf = (picks: readonly PageTextPick[]) =>
  picks
    .map(({ pageKey, rects }) => `${pageKey}:${rects.map((r) => [r.left, r.top, r.right, r.bottom].map((n) => n.toFixed(4))).join(";")}`)
    .join("|");

export function TextSelectionQuickMenu({
  owner,
  colors,
  activeKinds,
  onMark,
}: {
  owner: string;
  /** The colour each mark will paint. */
  colors: Record<TextMarkupKind, string>;
  /** The marks that already lie on all of the picked words. */
  activeKinds: (picks: readonly PageTextPick[]) => readonly TextMarkupKind[];
  /** Adds the mark, or takes it off words that have it. */
  onMark: (kind: TextMarkupKind, picks: readonly PageTextPick[]) => void;
}) {
  const [picks, setPicks] = useState<readonly PageTextPick[]>([]);
  const [settled, setSettled] = useState("");
  const [dismissed, setDismissed] = useState("");
  const [pressing, setPressing] = useState(false);
  const [place, setPlace] = useState<ReturnType<typeof computeTextSelectionQuickMenuPosition>>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const tip = useTooltip();
  const key = keyOf(picks);
  const keyRef = useRef(key);
  useLayoutEffect(() => {
    keyRef.current = key;
  }, [key]);
  const visible = key !== "" && settled === key && !pressing && dismissed !== key;

  // Reads the pick once it has stopped changing for a beat.
  useEffect(() => {
    let timer = 0;
    const read = () => {
      const range = ownRange(owner);
      const next = range ? pickedTextByPage(range, owner) : [];
      setPicks(next);
      setSettled(keyOf(next));
      // A dismissed menu stays away until the pick changes.
      setDismissed((was) => (was && was !== keyOf(next) ? "" : was));
    };
    const onChange = () => {
      window.clearTimeout(timer);
      setSettled("");
      timer = window.setTimeout(read, isCoarse() ? SETTLE_MS_COARSE : SETTLE_MS_FINE);
    };
    document.addEventListener("selectionchange", onChange);
    onChange();
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("selectionchange", onChange);
    };
  }, [owner]);

  // A press elsewhere hides it. One that leaves the pick as it was (a click,
  // not a drag) dismisses it. A right click on the words brings it back.
  useEffect(() => {
    let down: { x: number; y: number; key: string } | null = null;
    let timer = 0;
    const onDown = (event: PointerEvent) => {
      if (event.button === 2 || menuRef.current?.contains(event.target as Node)) return;
      down = { x: event.clientX, y: event.clientY, key: keyRef.current };
      setPressing(true);
    };
    const onUp = (event: PointerEvent) => {
      const start = down;
      down = null;
      setPressing(false);
      if (!start?.key) return;
      const moved =
        event.type === "pointerup" && Math.hypot(event.clientX - start.x, event.clientY - start.y) > TAP_SLOP_PX;
      if (moved) return;
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        if (ownRange(owner) && keyRef.current === start.key) setDismissed(start.key);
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
    const next = computeTextSelectionQuickMenuPosition({
      selectionRect: unionClientRects(range.getClientRects()),
      bounds: occludedViewerBounds(node instanceof Element ? node : node.parentElement),
      menuWidth: menu.offsetWidth,
      menuHeight: menu.offsetHeight,
      pointer: isCoarse() ? "coarse" : "fine",
    });
    setPlace((was) =>
      was && next && was.left === next.left && was.top === next.top && was.placement === next.placement ? was : next,
    );
  }, [owner]);

  // It follows the words through scrolls and zooms, which move the page by
  // transform and send no event of their own.
  useLayoutEffect(() => {
    if (!visible) return;
    let frame = 0;
    const tick = () => {
      follow();
      frame = window.requestAnimationFrame(tick);
    };
    tick();
    return () => window.cancelAnimationFrame(frame);
  }, [follow, visible]);

  if (key === "") return null;
  const shown = visible && place !== null;
  const active = activeKinds(picks);
  const run = (act: () => void) => {
    setDismissed(key);
    act();
  };
  return createPortal(
    <div
      ref={menuRef}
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
            <span aria-hidden="true" className="text-selection-quick-menu__paint" style={{ background: colors[id] }} />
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
    document.body,
  );
}
