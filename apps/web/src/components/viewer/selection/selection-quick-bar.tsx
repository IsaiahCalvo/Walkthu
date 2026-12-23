"use client";

/**
 * Survey's quick bar under a picked mark (Survey src/components/
 * SelectionQuickBar.jsx and .css): the colour discs, Line (width, see-through
 * and style), Duplicate, Delete, Properties and More. Survey's own rule
 * (selectionQuickBar.js) puts it just over the mark, on the side away from the
 * rotate grabber, else under it, else beside it. It is gone while the mark is
 * being dragged and while Shift is held to pick more marks.
 *
 * On a phone (the screen's short side under 600 px) the bar holds Duplicate,
 * Delete, Properties and More, sized for a finger, as Survey's phone bar
 * does ('phone-mark-more'). Where the rest goes:
 *  - Walkthru's own marks: colour and line on the tool bar's style row (the
 *    StrokeStyleFlyout); More (or a long press) opens the mark menu, which
 *    holds Edit text, Comment and the rest.
 *  - A PDF's own rectangle or ellipse: the style row has nothing for it, so
 *    its menu (More or a long press, imported-shape-menu.tsx) holds
 *    "Color…", which opens a colour sheet, and Comment.
 * It keeps clear of the chrome laid over the page there (the pinned bar, the
 * rail, a sheet).
 */

import { useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { importedLineLabels, type ImportedLineStyle } from "@/lib/imported-shape-line-style";
import { createPortal } from "react-dom";
import { watchLightPopover } from "@/vendor/survey-viewer/src/components/dismissRules";
import { ColourCluster, type ColourChange } from "../markup-style-controls";
import { pagePxToPt, ptToPagePx } from "../markup-units";
import type { WalkthroughStrokeStylePatch } from "@/lib/walkthrough-events";
import { occludedViewerBounds, placeHangingPopover, viewerBounds } from "@/lib/keep-on-screen";
import { usePhoneLayout } from "@/lib/phone-layout";
import { phoneFootInset } from "@/lib/phone-foot-inset";
import { bindSelectionToolbar, placeSelectionMenu, protectedSelection, selectionParts } from "./clear-menu-placement";
import { computeSelectionQuickBarPosition, selectionKeepOut } from "@/vendor/survey-viewer/src/utils/selectionQuickBar.js";
import { shouldIgnoreViewerHotkeyTarget } from "../viewer-hotkeys";
import { longPressMayArm } from "../touch-long-press";
import "./selection-quick-bar.css";
import { ACTION_GLYPHS } from "@/components/ui/action-icons";

const QUICK_BAR_WIDTHS = [1, 2, 3, 4, 6, 8] as const;
const QUICK_BAR_OPACITIES = [25, 50, 75, 100] as const;
const MARGIN_PX = 10;
type NativeLineStyle = NonNullable<WalkthroughStrokeStylePatch["lineStyle"]>;
export type QuickBarStylePatch<S extends ImportedLineStyle> = Omit<WalkthroughStrokeStylePatch, "lineStyle"> & { lineStyle?: S };

export type QuickBarMark<S extends ImportedLineStyle = NativeLineStyle> = {
  tool: string;
  color: string;
  opacity: number;
  widthPx: number;
  lineStyle?: S;
  /** Shapes that can be filled show one swatch with Fill and Border tabs. */
  fillable: boolean;
  fillColor?: string;
  fillOpacity?: number;
  /** Line styles this mark can take; none hides the style rows. */
  lineStyles: readonly S[];
  locked: boolean;
};

const lineIcons: Record<ImportedLineStyle, string> = {
  solid: "M1 6H23",
  dashed: "M1 6H6M9.5 6H14.5M18 6H23",
  dotted: "M1.5 6h0M5.5 6h0M9.5 6h0M13.5 6h0M17.5 6h0M21.5 6h0",
  longDash: "M1 6H9.5M14.5 6H23",
  dashDot: "M1 6H7.5M11 6H11.5M15 6H21.5",
  cloud: "M1 8 Q4 2 7 8 Q10 2 13 8 Q16 2 19 8 Q21 4 23 8",
};

function LineSample({ style }: { style: ImportedLineStyle }) {
  const d = lineIcons[style];
  return (
    <svg width="24" height="12" viewBox="0 0 24 12" fill="none" aria-hidden="true">
      <path d={d} stroke="currentColor" strokeWidth={style === "dotted" ? 2 : 1.5} strokeLinecap="round" />
    </svg>
  );
}

const ICONS: Record<string, ReactNode> = {
  comment: (
    <g stroke="currentColor" strokeWidth="1.5">
      <path d="M4 5.5A1.5 1.5 0 0 1 5.5 4h13A1.5 1.5 0 0 1 20 5.5v9a1.5 1.5 0 0 1-1.5 1.5H10l-4.2 3.4a.5.5 0 0 1-.8-.4V16h0a1 1 0 0 1-1-1V5.5Z" strokeLinejoin="round" />
      <path d="M8 8.5h8M8 11.5h5" strokeLinecap="round" />
    </g>
  ),
  edit: (
    <g stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M11 4H5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h13a2 2 0 0 0 2-2v-6" />
      <path d="M18.5 2.5a2.1 2.1 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5Z" />
    </g>
  ),
  // Duplicate and Delete are the app's one icon set (components/ui/action-icons.tsx),
  // the same glyphs Home's and Templates' menus, bars and swipes draw.
  duplicate: (
    <g stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      {ACTION_GLYPHS.duplicate}
    </g>
  ),
  rotate: (
    <g stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M20 6v5h-5M4 18v-5h5" />
      <path d="M20 11a8 8 0 0 0-13-5M4 13a8 8 0 0 0 13 5" />
    </g>
  ),
  trash: (
    <g stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      {ACTION_GLYPHS.delete}
    </g>
  ),
  expandMenu: (
    <g stroke="currentColor" strokeWidth="1.5">
      <rect x="3.5" y="4.5" width="17" height="15" rx="1.67" />
      <path d="M14 4.5V19.5" />
      <path d="M16.5 9H18M16.5 12H18M16.5 15H18" strokeLinecap="round" />
    </g>
  ),
  more: (
    <g fill="currentColor">
      <circle cx="12" cy="5" r="1.5" />
      <circle cx="12" cy="12" r="1.5" />
      <circle cx="12" cy="19" r="1.5" />
    </g>
  ),
};

/** The rotate grabbers of a pick and the point each turns about. */
function turnGrabbers(frame: Element, parts: Element[]) {
  const box = frame.getBoundingClientRect();
  const centre = { x: (box.left + box.right) / 2, y: (box.top + box.bottom) / 2 };
  return {
    handles: parts
      .filter((part) => part.matches('[data-selection-handle="rotate"], [data-pdf-imported-annotation-rotation-handle]'))
      .map((part) => ({ rect: part.getBoundingClientRect(), centre, pill: true })),
  };
}

export function SelectionQuickBar<S extends ImportedLineStyle = NativeLineStyle>({
  frameRef,
  visible,
  mark,
  count = 1,
  onStyle,
  onEditText,
  onComment,
  onDuplicate,
  onRotate,
  onDelete,
  onProperties,
  onMore,
}: {
  /** The picked mark's frame on the page; the bar follows it. */
  frameRef: RefObject<Element | null>;
  visible: boolean;
  mark?: QuickBarMark<S>;
  /** How many marks the bar acts on. */
  count?: number;
  onStyle?: (patch: QuickBarStylePatch<S>) => void;
  onEditText?: () => void;
  onComment?: () => void;
  onDuplicate?: () => void;
  onRotate?: () => void;
  onDelete?: () => void;
  onProperties?: () => void;
  onMore?: (point: { x: number; y: number; touch: boolean }) => void;
}) {
  const phone = usePhoneLayout();
  const phoneRef = useRef(phone);
  phoneRef.current = phone;
  // What the bar holds for this mark. A phone keeps More, as Survey's phone
  // bar does ('phone-mark-more'), so the mark's menu (Comment, Edit text,
  // and for a PDF's own shape Color…) stays one tap away; a pick with
  // nothing to offer draws no empty pill.
  const showStyle = Boolean(mark && !mark.locked && onStyle && !phone);
  const showComment = Boolean(onComment && !phone);
  const showEditText = Boolean(!mark?.locked && onEditText && !phone);
  const showRotate = Boolean(!mark?.locked && onRotate && !phone);
  const showDuplicate = Boolean(!mark?.locked && onDuplicate);
  const showDelete = Boolean(!mark?.locked && onDelete);
  const showProperties = Boolean(onProperties);
  const showMore = Boolean(onMore);
  const actionsBefore = showComment || showEditText || showRotate || showDuplicate || showDelete;
  const hasAny = showStyle || actionsBefore || showProperties || showMore;
  const hasAnyRef = useRef(hasAny);
  hasAnyRef.current = hasAny;
  const touchPress = useRef(false);
  const barRef = useRef<HTMLDivElement | null>(null);
  const lineRef = useRef<HTMLDivElement | null>(null);
  const [place, setPlace] = useState<{ left: number; top: number; side: "above" | "below" } | null>(null);
  const [lineOpen, setLineOpen] = useState(false);
  const lineCardRef = useRef<HTMLDivElement | null>(null);
  // KAL-793: the Line card opens away from the mark, flips to the other side
  // of the bar when only that side has room under the top bars, and scrolls
  // when neither does. It also slides sideways to stay in the viewer.
  const [linePlace, setLinePlace] = useState<{ side: "above" | "below"; left: number; top: number; maxHeight: number | null; hidden?: boolean }>({
    side: "below",
    left: 0, top: 0, hidden: true,
    maxHeight: null,
  });

  // Shift picks more marks, so the bar steps aside and never covers the next
  // one (Survey #1655). Not while its own card or a field has the keyboard.
  const shiftHeldRef = useRef(false);
  const lineOpenRef = useRef(lineOpen);
  useLayoutEffect(() => { lineOpenRef.current = lineOpen; }, [lineOpen]);
  useLayoutEffect(() => {
    if (!visible) return;
    const onDown = (event: KeyboardEvent) => {
      const focused = document.activeElement;
      if (event.key !== "Shift" || lineOpenRef.current || barRef.current?.contains(focused) || shouldIgnoreViewerHotkeyTarget(focused)) return;
      shiftHeldRef.current = true;
    };
    const release = () => { shiftHeldRef.current = false; };
    const onUp = (event: KeyboardEvent) => { if (event.key === "Shift") release(); };
    window.addEventListener("keydown", onDown, true);
    window.addEventListener("keyup", onUp, true);
    window.addEventListener("blur", release);
    return () => {
      release();
      window.removeEventListener("keydown", onDown, true);
      window.removeEventListener("keyup", onUp, true);
      window.removeEventListener("blur", release);
    };
  }, [visible]);

  // The frame moves with zoom and scroll, which fire no event the bar could
  // hear, so it follows the frame each frame while it shows.
  useLayoutEffect(() => {
    if (!visible) return;
    let frame = 0;
    let current: Element | null = null;
    let parts: Element[] | null = null;
    const observer = new MutationObserver(() => { parts = null; });
    const camera = new MutationObserver(() => position());
    const position = () => {
      const target = frameRef.current;
      const bar = barRef.current;
      if (target && bar) {
        if (target !== current) {
          current = target;
          parts = null;
          observer.disconnect();
          observer.observe(target.closest("[data-page-key]") ?? target, {
            childList: true, subtree: true, attributes: true, attributeFilter: ["data-picked-ink"],
          });
          camera.disconnect();
          for (let node: Element | null = target; node; node = node.parentElement) {
            camera.observe(node, { attributes: true, attributeFilter: ["style", "transform"] });
            if (node.matches('[data-testid="viewer-viewport"]')) break;
          }
          bindSelectionToolbar(bar, target);
        }
        parts ??= selectionParts(target);
        const width = bar.offsetWidth;
        const height = bar.offsetHeight;
        const bounds = phoneRef.current ? occludedViewerBounds(target) : viewerBounds(target);
        const rect = protectedSelection(target, bounds, parts);
        if (!rect && target.getBoundingClientRect().width) {
          if (bar.dataset.visible !== "false") bar.dataset.visible = "false";
          setPlace(null);
        } else {
          const docked = phoneRef.current;
          let clear: { left: number; top: number } | null;
          let side: "above" | "below" = "above";
          if (docked) {
            // KAL-962: on a phone the bar is fixed at the foot of the page area,
            // centred, as Drawboard's and Survey's phone bars are; it stands on
            // native's pinned tools bar when that floats there.
            clear = {
              left: Math.round(Math.max(bounds.left, (bounds.left + bounds.right - width) / 2)),
              top: Math.round(Math.max(bounds.top + MARGIN_PX, bounds.bottom - phoneFootInset() - MARGIN_PX - height)),
            };
          } else {
            const spot = shiftHeldRef.current ? null : computeSelectionQuickBarPosition({
              selectionRect: rect ?? target.getBoundingClientRect(),
              ...selectionKeepOut(turnGrabbers(target, parts)),
              bounds,
              barWidth: width,
              barHeight: height,
            });
            clear = spot;
            if (spot && spot.side !== "above") side = "below";
          }
          // The camera writes its transform directly. Move the bar before paint too.
          const shown = clear && hasAnyRef.current ? "true" : "false";
          if (bar.dataset.visible !== shown) bar.dataset.visible = shown;
          if (clear) {
            const x = clear.left + "px", y = clear.top + "px";
            if (bar.style.left !== x) bar.style.left = x;
            if (bar.style.top !== y) bar.style.top = y;
          }
          setPlace((previous) => !clear ? null :
            previous && previous.left === clear.left && previous.top === clear.top && previous.side === side
              ? previous
              : { left: clear.left, top: clear.top, side },
          );
        }
      }
    };
    const follow = () => {
      position();
      frame = window.requestAnimationFrame(follow);
    };
    follow();
    return () => { observer.disconnect(); camera.disconnect(); window.cancelAnimationFrame(frame); };
  }, [frameRef, visible]);

  useLayoutEffect(() => {
    if (!lineOpen || !visible) return;
    const updateLinePlace = () => {
      const card = lineCardRef.current;
      const host = lineRef.current;
      const target = frameRef.current;
      const bar = barRef.current;
      if (!card || !host || !target || !bar) return;
      const lastMax = card.style.maxHeight;
      card.style.maxHeight = "none";
      const height = card.scrollHeight;
      card.style.maxHeight = lastMax;
      const hostRect = host.getBoundingClientRect();
      const width = card.offsetWidth;
      const next = placeHangingPopover({
        barRect: hostRect,
        width,
        height,
        preferred: place?.side === "above" ? "above" : "below",
        bounds: phoneRef.current ? occludedViewerBounds(target) : viewerBounds(target),
      });
      const clear = placeSelectionMenu(target, { width, height }, next, { extra: [bar.getBoundingClientRect()], scrollable: true });
      if (!clear) {
        setLinePlace(p => p.hidden ? p : { ...p, hidden: true });
        return;
      }
      const { left, top } = clear;
      const maxHeight = clear.height < height ? clear.height : null;
      setLinePlace(p => !p.hidden && p.left === left && p.top === top && p.maxHeight === maxHeight && p.side === next.side
        ? p : { left, top, maxHeight, side: next.side });
    };
    updateLinePlace();
    const bar = barRef.current;
    bar?.addEventListener("scroll", updateLinePlace, { passive: true });
    window.addEventListener("resize", updateLinePlace);
    return () => {
      bar?.removeEventListener("scroll", updateLinePlace);
      window.removeEventListener("resize", updateLinePlace);
    };
  }, [lineOpen, visible, place?.left, place?.top, place?.side, mark?.lineStyles.length, frameRef]);

  useLayoutEffect(() => {
    if (!lineOpen) return;
    return watchLightPopover({
      contains: (target: Element) =>
        Boolean(lineRef.current?.contains(target) || lineCardRef.current?.contains(target)),
      close: (_event: Event, reason: string) => {
        setLineOpen(false);
        if (reason === "escape") lineRef.current?.querySelector("button")?.focus({ preventScroll: true });
      },
    });
  }, [lineOpen]);

  if (typeof document === "undefined") return null;
  const shown = visible && place !== null && hasAny;
  const button = (label: string, icon: string, onActivate: (element: HTMLButtonElement, touch: boolean) => void, tone?: "danger") => (
    <button
      type="button"
      className="selection-quick-bar__button"
      data-tone-text={tone}
      aria-label={label}
      data-tip={label}
      data-tip-side={place?.side === "above" ? "above" : "below"}
      onPointerDown={(event) => { touchPress.current = longPressMayArm(event.pointerType); event.stopPropagation(); }}
      onClick={(event) => onActivate(event.currentTarget, event.detail > 0 && touchPress.current)}
    >
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        {ICONS[icon]}
      </svg>
    </button>
  );

  return (
    <>
      {createPortal(
        <div
          ref={barRef}
          className="selection-quick-bar"
          data-survey-part=""
          data-selection-quick-bar=""
          data-visible={shown ? "true" : "false"}
          data-phone={phone ? "true" : undefined}
          role="toolbar"
          aria-label="Selection actions"
          onPointerDown={(event) => event.stopPropagation()}
          onClick={(event) => event.stopPropagation()}
          onContextMenu={(event) => event.preventDefault()}
        >
          {mark && !mark.locked && onStyle && !phone ? (
            <>
              <div className="selection-quick-bar__group" data-annotation-color-trigger="">
                <ColourCluster
                  tool={mark.tool}
                  color={mark.color}
                  opacity={mark.opacity}
                  fillColor={mark.fillable ? mark.fillColor : undefined}
                  fillOpacity={mark.fillable ? mark.fillOpacity : undefined}
                  hasFill={mark.fillable}
                  swatch={mark.fillable}
                  lineStyle={mark.lineStyle}
                  onChange={(change: ColourChange) => {
                    const patch: QuickBarStylePatch<S> = {};
                    if (change.color) patch.color = change.color.toLowerCase();
                    if (change.opacity !== undefined) patch.opacity = change.opacity;
                    if (change.fillColor !== undefined) patch.fillColor = change.fillColor;
                    if (change.fillOpacity !== undefined) patch.fillOpacity = change.fillOpacity;
                    onStyle(patch);
                  }}
                />
              </div>
              <span className="selection-quick-bar__divider" aria-hidden="true" />
              <div ref={lineRef} className="selection-quick-bar__line-host relative inline-flex">
                <button
                  type="button"
                  className={`selection-quick-bar__button${lineOpen ? " is-open" : ""}`}
                  aria-label="Line"
                  aria-haspopup="dialog"
                  aria-expanded={lineOpen}
                  data-tip={lineOpen ? undefined : "Line"}
                  data-tip-side={place?.side === "above" ? "above" : "below"}
                  onClick={() => setLineOpen((open) => !open)}
                >
                  <LineSample style={mark.lineStyle ?? "solid"} />
                </button>
              </div>
              <span className="selection-quick-bar__divider" aria-hidden="true" />
            </>
          ) : null}
          {(phone || count > 1) && hasAny ? (
            <>
              {/* KAL-962: Drawboard's phone bar leads with how many marks are picked. */}
              <span
                className="selection-quick-bar__count"
                role="status"
                aria-label={count === 1 ? "1 mark picked" : `${count} marks picked`}
              >
                {count}
              </span>
              <span className="selection-quick-bar__divider" aria-hidden="true" />
            </>
          ) : null}
          {showComment && onComment ? button("Comment", "comment", onComment) : null}
          {showEditText && onEditText ? button("Edit text", "edit", onEditText) : null}
          {showRotate && onRotate ? button("Edit rotation", "rotate", onRotate) : null}
          {showDuplicate && onDuplicate ? button("Duplicate", "duplicate", onDuplicate) : null}
          {showDelete && onDelete ? button("Delete", "trash", onDelete, "danger") : null}
          {showProperties && onProperties ? (
            <>
              {actionsBefore ? <span className="selection-quick-bar__divider" aria-hidden="true" /> : null}
              {/* SUITE-RULES "One icon for one thing": the word is Expand menu. */}
              {button("Expand menu", "expandMenu", onProperties)}
            </>
          ) : null}
          {showMore && onMore ? (
            <>
              {actionsBefore || showProperties || showStyle ? <span className="selection-quick-bar__divider" aria-hidden="true" /> : null}
              {button("More", "more", (element, touch) => {
                const rect = element.getBoundingClientRect();
                onMore({ x: rect.left, y: rect.bottom + 4, touch });
              })}
            </>
          ) : null}
        </div>,
        document.body,
      )}
      {mark && !mark.locked && onStyle && lineOpen && visible && !phone
        ? createPortal(
            <div
              ref={lineCardRef}
              className="selection-quick-bar__popover"
              data-survey-part=""
              data-side={linePlace.side}
              style={{
                position: "fixed",
                left: linePlace.left,
                top: linePlace.top,
                bottom: "auto",
                translate: "none",
                visibility: linePlace.hidden ? "hidden" : undefined,
                maxHeight: linePlace.maxHeight ?? undefined,
                overflowY: linePlace.maxHeight ? "auto" : undefined,
              }}
              role="dialog"
              aria-label="Line"
              onPointerDown={(event) => event.stopPropagation()}
              onClick={(event) => event.stopPropagation()}
              onContextMenu={(event) => event.preventDefault()}
            >
              <div className="selection-quick-bar__widths" role="group" aria-label="Line width">
                {QUICK_BAR_WIDTHS.map((width) => {
                  const current = pagePxToPt(mark.widthPx) === width;
                  return (
                    <button
                      key={width}
                      type="button"
                      className={`selection-quick-bar__width${current ? " is-current" : ""}`}
                      aria-label={`Width ${width} pt`}
                      aria-pressed={current}
                      onClick={() => onStyle({ widthPx: ptToPagePx(width) })}
                    >
                      <span className="selection-quick-bar__width-line" aria-hidden="true" style={{ height: Math.min(6, width) }} />
                      <span aria-hidden="true">{width}</span>
                    </button>
                  );
                })}
              </div>
              <div className="selection-quick-bar__opacities" role="group" aria-label="Opacity">
                {QUICK_BAR_OPACITIES.map((value) => {
                  const current = Math.round(mark.opacity * 100) === value;
                  return (
                    <button
                      key={value}
                      type="button"
                      className={`selection-quick-bar__opacity${current ? " is-current" : ""}`}
                      aria-label={`Opacity ${value}%`}
                      aria-pressed={current}
                      onClick={() => onStyle({ opacity: value / 100 })}
                    >
                      <span className="selection-quick-bar__opacity-sample" aria-hidden="true" style={{ opacity: value / 100 }} />
                      <span aria-hidden="true">{value}%</span>
                    </button>
                  );
                })}
              </div>
              {mark.lineStyles.length > 0 ? (
                <div className="selection-quick-bar__styles" role="group" aria-label="Line style">
                  {mark.lineStyles.map((style) => {
                    const current = (mark.lineStyle ?? "solid") === style;
                    return (
                      <button
                        key={style}
                        type="button"
                        className={`selection-quick-bar__style${current ? " is-current" : ""}`}
                        aria-pressed={current}
                        onClick={() => onStyle({ lineStyle: style })}
                      >
                        <LineSample style={style} />
                        <span>{importedLineLabels[style]}</span>
                      </button>
                    );
                  })}
                </div>
              ) : null}
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
