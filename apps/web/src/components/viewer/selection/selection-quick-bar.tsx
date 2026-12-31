"use client";

/**
 * Survey's quick bar under a picked mark (Survey src/components/
 * SelectionQuickBar.jsx and .css): how many marks, the colour, Line (width,
 * see-through and style), then what the kind of mark takes (Start and end for
 * an open line, Fill for a closed shape, the words' colour, font, size, bold
 * and align for text), then Comment, Duplicate, Delete, Expand menu and More.
 * What a pick shows is decided in quick-bar-pick.ts. Survey's own rule
 * (selectionQuickBar.js) puts it just over the mark, on the side away from the
 * rotate grabber, else under it, else beside it. It is gone while the mark is
 * being dragged and while Shift is held to pick more marks.
 *
 * On a phone (the screen's short side under 600 px) the bar holds Comment,
 * Duplicate, Delete and More, sized for a finger, as Survey's phone bar
 * does ('phone-mark-more'). Where the rest goes:
 *  - Walkthru's own marks: colour and line on the tool bar's style row (the
 *    StrokeStyleFlyout); More (or a long press) opens the mark menu, which
 *    holds Edit text, Properties and the rest.
 *  - A PDF's own mark: the style row has nothing for it, so
 *    its menu (More or a long press, imported-shape-menu.tsx) holds
 *    "Color…", which opens a colour sheet.
 * It keeps clear of the chrome laid over the page there (the pinned bar, the
 * rail, a sheet).
 */

import { Fragment, useCallback, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { importedLineLabels, type ImportedLineStyle } from "@/lib/imported-shape-line-style";
import { createPortal } from "react-dom";
import { overThePage } from "@/lib/over-the-page";
import { useWheelThrough } from "@/lib/wheel-through";
import { watchLightPopover } from "@/vendor/survey-viewer/src/components/dismissRules";
import { ColourCluster, EndingsCard, LineEndsSample, PillChevron, type ColourChange, type ColourChangeMeta } from "../markup-style-controls";
import { ColourDots } from "../colour-pick";
import { MaskedToolIcon } from "../masked-tool-icon";
import { usePropertiesPanelOpen } from "../properties-panel/properties-panel-store";
import { FILL_QUICK_COLOURS, FILL_QUICK_COLOUR_NAMES } from "@/vendor/survey-viewer/src/utils/quickStylePresets";
import type { ArrowheadStyle } from "@/lib/annotation-mutation";
import type { HatchPattern } from "@/lib/markup-geometry/hatch";
import { TEXT_FONTS, type TextAlign } from "@/lib/text-format";
import { pagePxToPt, ptToPagePx } from "../markup-units";
import type { WalkthroughStrokeStylePatch } from "@/lib/walkthrough-events";
import { standingParts } from "@/lib/standing-parts";
import { followFrames, onCameraMove } from "@/lib/follow-frames";
import { besideSidePanels, leastOverDockedPanel, occludedViewerBounds, pinnedToolsRect, placeHangingPopover, viewerBounds } from "@/lib/keep-on-screen";
import { usePhoneLayout } from "@/lib/phone-layout";
import { phoneFootInset } from "@/lib/phone-foot-inset";
import { DOCKED_BAR_GAP, dockedBarPosition, isSelectionBarDocked, useSelectionBarDocked } from "@/vendor/survey-viewer/src/utils/selectionBarDock";
import { authorChipText, type AuthorGroup } from "./mark-authors";
import { bindSelectionToolbar, isResizeGrabber, keepGrabberRoom, placeSelectionMenu, protectedSelection, selectionParts, type ScreenBox } from "./clear-menu-placement";
import { getMoveModifierHeld } from "./move-modifier";
import {
  computeSelectionQuickBarPosition,
  fitSelectionQuickBar,
  leastOverPanel,
  overTheRails,
  selectionKeepOut,
  stepFontSize,
} from "@/vendor/survey-viewer/src/utils/selectionQuickBar.js";
import TextAlignGrid, { TextAlignGlyph } from "@/vendor/survey-viewer/src/components/TextAlignGrid";
import useCoarsePointer from "@/vendor/survey-viewer/src/hooks/useCoarsePointer";
import { useMenuFocus } from "@/vendor/survey-viewer/src/hooks/useMenuFocus";
import { ownPressOnly } from "@/vendor/survey-viewer/src/utils/ownPress";
import { textAlignButtonLabel } from "@/vendor/survey-viewer/src/utils/textAlignGrid";
import { leavingProps, useExitPresence } from "../use-exit-presence";
import { shouldIgnoreViewerHotkeyTarget } from "../viewer-hotkeys";
import { longPressMayArm } from "../touch-long-press";
import "./selection-quick-bar.css";
import { QUICK_BAR_MARGIN_PX as MARGIN_PX } from "./quick-bar-margin";
import { liftScaleChipOverBar } from "./phone-bar-chip";
import { MeasurementCard, type MeasureChanges, type PickedMeasure } from "./measurement-card";
import { ACTION_GLYPHS } from "@/components/ui/action-icons";

const QUICK_BAR_WIDTHS = [1, 2, 3, 4, 6, 8] as const;
const QUICK_BAR_OPACITIES = [25, 50, 75, 100] as const;
type NativeLineStyle = NonNullable<WalkthroughStrokeStylePatch["lineStyle"]>;
export type QuickBarStylePatch<S extends ImportedLineStyle = NativeLineStyle> = Omit<WalkthroughStrokeStylePatch, "lineStyle"> & {
  lineStyle?: S;
  /** The words' own colour; `color` is the line round them. */
  textColor?: string;
};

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
  /** False on a pick of several when only some of them can be filled. */
  fillEach?: boolean;
  /** The line pattern over its fill; left out on a mark that can't hold one. */
  hatch?: HatchPattern | "none";
  /** The least the line's opacity can go to; 0 for a text box's line. */
  minOpacity?: number;
  /** The two ends of an open line. */
  ends?: { start: ArrowheadStyle; end: ArrowheadStyle };
  /** The words of a text box or a callout. */
  text?: { color: string; sizePt: number; fontFamily: string; bold: boolean; textAlign: TextAlign; verticalAlign: "top" | "middle" | "bottom"; canMoveUpDown?: boolean };
  /** On a pick of several: what the marks don't agree on. */
  mixed?: { color?: boolean; opacity?: boolean; width?: boolean; lineStyle?: boolean; fill?: boolean; hatch?: boolean; align?: boolean };
  /** Line styles this mark can take; none hides the style rows. */
  lineStyles: readonly S[];
  /** A mark on a PDF's own words takes a colour and no line. */
  colourOnly?: boolean;
  /** False on a measurement: its width and style are on the style row. */
  lineCard?: boolean;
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

function LineSample({ style, width = 24 }: { style: ImportedLineStyle; width?: number }) {
  const d = lineIcons[style];
  return (
    <svg width={width} height={width / 2} viewBox="0 0 24 12" fill="none" aria-hidden="true">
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
  play: <path d="M8 5.5V18.5L18.5 12Z" fill="currentColor" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />,
  stop: (
    <rect x="7.5" y="7.5" width="9" height="9" rx="1" fill="currentColor" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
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
  minus: <path d="M5 12H19" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />,
  plus: <path d="M12 5V19M5 12H19" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />,
  more: (
    <g fill="currentColor">
      <circle cx="12" cy="5" r="1.5" />
      <circle cx="12" cy="12" r="1.5" />
      <circle cx="12" cy="19" r="1.5" />
    </g>
  ),
};

/** The bar's cards, by the button that opens each. */
type Card = "Who made these marks" | "Line" | "Start and end" | "Fill" | "Text color" | "Font" | "Text alignment";

const NO_AUTHORS: readonly AuthorGroup[] = [];

/** The rotate grabbers of a pick and the point each turns about. */
function turnGrabbers(frame: Element, parts: Element[]) {
  const box = frame.getBoundingClientRect();
  const centre = { x: (box.left + box.right) / 2, y: (box.top + box.bottom) / 2 };
  const handles = parts
    .filter((part) => part.matches('[data-selection-handle="rotate"], [data-pdf-imported-annotation-rotation-handle]'))
    .map((part) => ({ rect: part.getBoundingClientRect(), centre, pill: true }));
  // The dot over a Length's words turns them round their own middle, and no
  // degree box opens beside it (Survey).
  const words = parts.find((part) => part.matches('[data-selection-handle="dim-caption"]'))?.getBoundingClientRect();
  const turn = parts.find((part) => part.matches('[data-selection-handle="dim-caption-turn"]'));
  // A Counter pin turns about its own middle, and has no degree box either.
  const pin = parts.find((part) => part.matches("[data-counter-rotate-grabber]"));
  if (pin) handles.push({ rect: pin.getBoundingClientRect(), centre, pill: false });
  if (words && turn) {
    handles.push({
      rect: turn.getBoundingClientRect(),
      centre: { x: (words.left + words.right) / 2, y: (words.top + words.bottom) / 2 },
      pill: false,
    });
  }
  return { handles };
}

export function SelectionQuickBar<S extends ImportedLineStyle = NativeLineStyle>({
  frameRef,
  visible,
  mark,
  count = 1,
  measure,
  onMeasure,
  link,
  audio,
  authors = NO_AUTHORS,
  onStyle,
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
  /** The picked measurement, or the first of a pick of nothing else. */
  measure?: PickedMeasure | null;
  onMeasure?: (changes: MeasureChanges) => void;
  /** The one picked hyperlink: where it goes, and its card. */
  link?: { goTo: string; onFollow?: () => void; onEdit?: () => void };
  /** The one picked audio note. */
  audio?: { playing: boolean; onPlay: () => void };
  /** Who made the picked marks, for the chip that leads the bar. */
  authors?: readonly AuthorGroup[];
  onStyle?: (patch: QuickBarStylePatch<S>, meta?: ColourChangeMeta) => void;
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
  // bar does ('phone-mark-more'), so the mark's menu (Properties, Edit text,
  // and for a PDF's own shape Color…) stays one tap away; a pick with
  // nothing to offer draws no empty pill.
  // While the Properties panel is open the style buttons live there and the bar
  // keeps its actions, as in Survey.
  const panelOpen = usePropertiesPanelOpen();
  const panelHoldsStyle = Boolean(onProperties && panelOpen && !phone);
  const style = mark && !mark.locked && onStyle && !phone && !panelHoldsStyle ? { mark, onStyle } : null;
  const showStyle = Boolean(style);
  const showComment = Boolean(onComment);
  const showRotate = Boolean(!mark?.locked && onRotate && !phone);
  // A copy leaves the locked mark as it is (Survey).
  const showDuplicate = Boolean(onDuplicate);
  const showDelete = Boolean(!mark?.locked && onDelete);
  const showProperties = Boolean(onProperties && !panelHoldsStyle && !phone);
  const showMore = Boolean(onMore);
  const actionsBefore = showComment || showRotate || showDuplicate || showDelete;
  const showMeasure = Boolean(measure && onMeasure && !mark?.locked);
  const chipText = phone ? "" : authorChipText(authors);
  const docked = useSelectionBarDocked();
  const hasAny = showStyle || showMeasure || Boolean(link || audio) || actionsBefore || showProperties || showMore;
  const hasAnyRef = useRef(hasAny);
  hasAnyRef.current = hasAny;
  const touchPress = useRef(false);
  const barRef = useRef<HTMLDivElement | null>(null);
  const wheelBar = useWheelThrough(barRef);
  const touchScreen = useCoarsePointer();
  const [place, setPlace] = useState<{ left: number; top: number; side: "above" | "below" } | null>(null);
  const [openCard, setOpenCard] = useState<Card | null>(null);
  const [measureOpen, setMeasureOpen] = useState(false);
  const closeMeasure = useCallback(() => setMeasureOpen(false), []);
  // The card goes with its measurement: another pick starts with it shut.
  const measureId = showMeasure && visible ? measure?.id : undefined;
  useLayoutEffect(() => setMeasureOpen(false), [measureId]);
  // A card whose button has gone (another kind of mark picked) goes with it.
  const card: Card | null =
    openCard &&
    visible &&
    (openCard === "Who made these marks" ? chipText : style && {
      Line: !style.mark.colourOnly && style.mark.lineCard !== false,
      "Start and end": Boolean(style.mark.ends),
      Fill: style.mark.fillable && style.mark.fillEach !== false,
      "Text color": Boolean(style.mark.text),
      Font: Boolean(style.mark.text),
      "Text alignment": Boolean(style.mark.text),
    }[openCard])
      ? openCard
      : null;
  const cardRef = useRef<HTMLDivElement | null>(null);
  // A closed card stays for its exit, unless its bar has gone too.
  const [, cardLeaving] = useExitPresence(card !== null);
  const [lastCard, setLastCard] = useState<Card | null>(null);
  if (card && card !== lastCard) setLastCard(card);
  const shownCard = card ?? (cardLeaving && visible && !measureOpen ? lastCard : null);
  // The alignment card moves its own focus with all four arrows.
  useMenuFocus(cardRef, card === "Text alignment", { arrows: false });
  // KAL-793: a card opens away from the mark, flips to the other side
  // of the bar when only that side has room under the top bars, and scrolls
  // when neither does. It also slides sideways to stay in the viewer.
  const [cardPlace, setCardPlace] = useState<{ side: "above" | "below"; left: number; top: number; maxHeight: number | null; hidden?: boolean }>({
    side: "below",
    left: 0, top: 0, hidden: true,
    maxHeight: null,
  });

  // Shift picks more marks, so the bar steps aside and never covers the next
  // one (Survey #1655). Not while its own card or a field has the keyboard.
  const shiftHeldRef = useRef(false);
  const cardOpenRef = useRef(false);
  const measureOpenRef = useRef(false);
  useLayoutEffect(() => { cardOpenRef.current = card !== null || measureOpen; measureOpenRef.current = measureOpen; }, [card, measureOpen]);
  useLayoutEffect(() => {
    if (!visible) return;
    const onDown = (event: KeyboardEvent) => {
      const focused = document.activeElement;
      if (event.key !== "Shift" || cardOpenRef.current || barRef.current?.contains(focused) || shouldIgnoreViewerHotkeyTarget(focused)) return;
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

  // What the phone's bar was last fitted to; a new render may hold other buttons.
  const fittedRoomRef = useRef<number | null>(null);
  useLayoutEffect(() => { fittedRoomRef.current = null; });

  // The frame moves with zoom and scroll, which fire no event the bar could
  // hear, so it follows the frame while anything moves.
  useLayoutEffect(() => {
    if (!visible) return;
    let stopCamera = () => {};
    let current: Element | null = null;
    let parts: Element[] | null = null;
    const grabberRoom: ScreenBox = { left: 0, top: 0, right: 0, bottom: 0 };
    const observer = new MutationObserver(() => { parts = null; });
    // Someone else moved the mark, or an undo did.
    const moved = new MutationObserver(() => follower.wake());
    const position = () => {
      // The phone's Measurement drawer covers the mark. The bar stands still
      // behind it: stepping aside for it took the drawer away too.
      if (phoneRef.current && measureOpenRef.current) return;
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
          moved.disconnect();
          moved.observe(target, { attributes: true, childList: true, subtree: true });
          stopCamera();
          stopCamera = onCameraMove(target, () => {
            follower.wake();
            position();
          });
          bindSelectionToolbar(bar, target);
        }
        parts ??= selectionParts(target);
        const area = phoneRef.current ? occludedViewerBounds(target) : viewerBounds(target);
        // A bar too wide for the page area gives up parts, as Survey's: who
        // made the mark first, then Duplicate, the count and Delete. Beside an
        // open panel in a narrow window it lay over the panel.
        const clearArea = phoneRef.current ? area : besideSidePanels(area, 0);
        const room = clearArea.right - clearArea.left - 2 * MARGIN_PX;
        if (fittedRoomRef.current !== room) {
          if (phoneRef.current || bar.dataset.tight || bar.offsetWidth > room) fitSelectionQuickBar(bar, room);
          fittedRoomRef.current = room;
        }
        const width = bar.offsetWidth;
        const height = bar.offsetHeight;
        const beside = phoneRef.current ? area : besideSidePanels(area, width + 2 * MARGIN_PX);
        // Too wide for the room beside a panel, it lies over as little of the
        // panel as it can (as Survey's): over the middle it hid the page buttons.
        const needed = width + 2 * MARGIN_PX + 1;
        const bounds = phoneRef.current || room >= width ? beside
          : overTheRails(leastOverDockedPanel(leastOverPanel(area, clearArea, needed), needed, window.innerWidth), needed - 1, window.innerWidth);
        const bare = parts.filter((part) => !isResizeGrabber(part));
        const rect = keepGrabberRoom(protectedSelection(target, area, parts),
          bare.length < parts.length ? protectedSelection(target, area, bare) : null, grabberRoom, getMoveModifierHeld());
        // No room beside the full properties panel: it holds the same settings,
        // so the bar steps aside rather than lie over it (as Survey's).
        const behindPanel = !phoneRef.current && beside.left === area.left && beside.right === area.right
          && standingParts(".properties-panel").some((panel) => (panel as HTMLElement).offsetWidth > 0);
        if (behindPanel || (!rect && target.getBoundingClientRect().width)) {
          if (bar.dataset.visible !== "false") bar.dataset.visible = "false";
          setPlace(null);
        } else {
          let clear: { left: number; top: number } | null;
          let side: "above" | "below" = "above";
          if (phoneRef.current) {
            // KAL-962: on a phone the bar is fixed at the foot of the page area,
            // centred, as Drawboard's and Survey's phone bars are; it stands on
            // native's pinned tools bar when that floats there.
            clear = {
              left: Math.round(Math.max(bounds.left, (bounds.left + bounds.right - width) / 2)),
              top: Math.round(Math.max(bounds.top + MARGIN_PX, bounds.bottom - phoneFootInset() - DOCKED_BAR_GAP - height)),
            };
          } else if (isSelectionBarDocked()) {
            clear = shiftHeldRef.current ? null : dockedBarPosition(bounds, width, height);
          } else {
            const spot = shiftHeldRef.current ? null : computeSelectionQuickBarPosition({
              selectionRect: rect ?? target.getBoundingClientRect(),
              ...selectionKeepOut(turnGrabbers(target, parts)),
              avoid: [pinnedToolsRect()],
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
            if (phoneRef.current) liftScaleChipOverBar(bar, clear.top);
          }
          setPlace((previous) => !clear ? null :
            previous && previous.left === clear.left && previous.top === clear.top && previous.side === side
              ? previous
              : { left: clear.left, top: clear.top, side },
          );
        }
      }
    };
    const follower = followFrames(position);
    // The bar's own width: its settings load, or a card changes them.
    const size = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(follower.wake);
    if (barRef.current) size?.observe(barRef.current);
    position();
    return () => {
      observer.disconnect();
      moved.disconnect();
      stopCamera();
      size?.disconnect();
      follower.stop();
    };
  }, [docked, frameRef, visible]);

  useLayoutEffect(() => {
    if (!card) return;
    const updateCardPlace = () => {
      const element = cardRef.current;
      const target = frameRef.current;
      const bar = barRef.current;
      if (!element || !target || !bar) return;
      const lastMax = element.style.maxHeight;
      element.style.maxHeight = "none";
      const height = element.scrollHeight;
      element.style.maxHeight = lastMax;
      const barRect = bar.getBoundingClientRect();
      const width = element.offsetWidth;
      const next = placeHangingPopover({
        barRect,
        width,
        height,
        preferred: place?.side === "above" ? "above" : "below",
        align: card === "Who made these marks" ? "start" : "centre",
        bounds: phoneRef.current ? occludedViewerBounds(target) : viewerBounds(target),
      });
      // Clear of the turn grabber and its degree box too, as Survey: beside the mark, not under it.
      const { keepOut } = selectionKeepOut(turnGrabbers(target, selectionParts(target)));
      const clear = placeSelectionMenu(target, { width, height }, next, { extra: [barRect, ...keepOut], scrollable: true });
      if (!clear) {
        setCardPlace(p => p.hidden ? p : { ...p, hidden: true });
        return;
      }
      const { left, top } = clear;
      const maxHeight = clear.height < height ? clear.height : null;
      setCardPlace(p => !p.hidden && p.left === left && p.top === top && p.maxHeight === maxHeight && p.side === next.side
        ? p : { left, top, maxHeight, side: next.side });
    };
    updateCardPlace();
    // A card's height can change while it is open.
    const size = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(updateCardPlace);
    if (cardRef.current) size?.observe(cardRef.current);
    window.addEventListener("resize", updateCardPlace);
    return () => {
      size?.disconnect();
      window.removeEventListener("resize", updateCardPlace);
    };
  }, [card, place?.left, place?.top, place?.side, mark?.lineStyles.length, frameRef]);

  useLayoutEffect(() => {
    if (!card) return;
    const opener = () => barRef.current?.querySelector<HTMLElement>(`[data-quick-bar-card="${card}"]`);
    return watchLightPopover({
      contains: (target: Element) =>
        Boolean(cardRef.current?.contains(target) || target.closest?.("[data-quick-bar-card]")),
      close: (_event: Event, reason: string) => {
        setOpenCard(null);
        if (reason === "escape") opener()?.focus({ preventScroll: true });
      },
    });
  }, [card]);

  if (typeof document === "undefined") return null;
  const shown = visible && place !== null && hasAny;
  const tipSide = place?.side === "above" ? "above" : "below";
  const tip = (label: string, side: string) => ({ "data-tip": label, "data-tip-side": side });
  // A finger's bigger buttons keep the bigger icons, as Survey's.
  const big = phone || touchScreen;
  const iconSize = big ? 18 : 16;
  const sampleSize = big ? "h-[20px] w-[20px]" : "h-[18px] w-[18px]";
  const button = (
    label: string,
    icon: ReactNode,
    onActivate: (element: HTMLButtonElement, touch: boolean) => void,
    { pressed }: { pressed?: boolean } = {},
  ) => (
    <button
      type="button"
      data-selection-quick-duplicate={label === "Duplicate" ? "" : undefined}
      data-selection-quick-delete={label === "Delete" ? "" : undefined}
      data-selection-quick-more={label === "More" ? "" : undefined}
      className={`selection-quick-bar__button${pressed ? " is-open" : ""}`}
      aria-label={label}
      aria-pressed={pressed}
      data-tip={label}
      data-tip-side={tipSide}
      onPointerDown={(event) => { touchPress.current = longPressMayArm(event.pointerType); event.stopPropagation(); }}
      onClick={(event) => onActivate(event.currentTarget, event.detail > 0 && touchPress.current)}
    >
      {typeof icon === "string" ? (
        <svg width={iconSize} height={iconSize} viewBox="0 0 24 24" fill="none" aria-hidden="true">
          {ICONS[icon]}
        </svg>
      ) : icon}
    </button>
  );
  const cardButton = (
    name: Card,
    face: ReactNode,
    { label = name, hint = label, look = "" }: { label?: string; hint?: string; look?: string } = {},
  ) => (
    <button
      type="button"
      className={`selection-quick-bar__button${look}${card === name ? " is-open" : ""}`}
      data-quick-bar-card={name}
      aria-label={label}
      aria-haspopup="dialog"
      aria-expanded={card === name}
      data-tip={card === name ? undefined : hint}
      data-tip-side={tipSide}
      onClick={() => { setMeasureOpen(false); setOpenCard(card === name ? null : name); }}
    >
      {face}
    </button>
  );

  const groups: { key: string; node: ReactNode }[] = [];
  if (chipText && hasAny) {
    groups.push({
      key: "author",
      node: (
        <div className="selection-quick-bar__group">
          <button
            type="button"
            className="selection-quick-bar__author"
            data-selection-author-chip=""
            data-quick-bar-card="Who made these marks"
            aria-haspopup="dialog"
            aria-expanded={card === "Who made these marks"}
            data-tip={card === "Who made these marks" ? undefined : "Who made these marks"}
            data-tip-side={tipSide}
            onClick={() => setOpenCard(card === "Who made these marks" ? null : "Who made these marks")}
          >
            {chipText}
          </button>
        </div>
      ),
    });
  }
  if ((phone || count > 1) && hasAny) {
    // KAL-962: Drawboard's phone bar leads with how many marks are picked.
    groups.push({
      key: "count",
      node: (
        <span
          className="selection-quick-bar__count"
          role="status"
          aria-label={count === 1 ? "1 mark picked" : `${count} marks picked`}
        >
          {count}
        </span>
      ),
    });
  }
  if (style) {
    const { mark: look, onStyle: write } = style;
    const { mixed, ends, text } = look;
    groups.push({
      key: "colour",
      node: (
        <div className="selection-quick-bar__group" data-annotation-color-trigger="">
          <ColourCluster
            tool={look.tool}
            color={look.color}
            opacity={look.opacity}
            minOpacity={look.minOpacity}
            mixed={Boolean(mixed?.color || (look.fillable && mixed?.fill))}
            fillColor={look.fillable ? look.fillColor : undefined}
            fillOpacity={look.fillable ? look.fillOpacity : undefined}
            hasFill={look.fillable}
            swatch={look.fillable}
            lineStyle={look.lineStyle}
            onChange={(change: ColourChange, meta) => {
              const patch: QuickBarStylePatch<S> = {};
              if (change.color) patch.color = change.color.toLowerCase();
              if (change.opacity !== undefined) patch.opacity = change.opacity;
              if (change.fillColor !== undefined) patch.fillColor = change.fillColor;
              if (change.fillOpacity !== undefined) patch.fillOpacity = change.fillOpacity;
              write(patch, meta);
            }}
          />
        </div>
      ),
    });
    if (!look.colourOnly && look.lineCard !== false) {
      groups.push({
        key: "line",
        node: cardButton("Line", <LineSample style={mixed?.lineStyle ? "solid" : look.lineStyle ?? "solid"} width={big ? 20 : 18} />),
      });
    }
    if (ends) {
      groups.push({
        key: "ends",
        node: cardButton("Start and end", <LineEndsSample start={ends.start} end={ends.end} width={26} height={16} />, {
          look: " selection-quick-bar__button--wide",
        }),
      });
    }
    if (look.fillable && look.fillEach !== false) {
      const none = noFill(look);
      groups.push({
        key: "fill",
        node: cardButton(
          "Fill",
          <span
            className={`selection-quick-bar__fill${mixed?.fill ? " is-mixed" : none ? " is-none" : ""}`}
            style={none || mixed?.fill ? undefined : { background: look.fillColor }}
            aria-hidden="true"
          />,
        ),
      });
    }
    if (text) {
      const size = Math.round(text.sizePt);
      groups.push({
        key: "text",
        node: (
          <div className="selection-quick-bar__group" role="group" aria-label="Text">
            {cardButton(
              "Text color",
              <span className="selection-quick-bar__text-colour" aria-hidden="true">
                <span className="selection-quick-bar__text-colour-letter">A</span>
                <span className="selection-quick-bar__text-colour-bar" style={{ background: text.color }} />
              </span>,
            )}
            {cardButton(
              "Font",
              <>
                <span className="selection-quick-bar__font-name" style={{ fontFamily: text.fontFamily }}>{text.fontFamily}</span>
                <PillChevron size={14} />
              </>,
              { label: `Font ${text.fontFamily}`, look: " selection-quick-bar__button--font" },
            )}
            {button("Smaller text", "minus", () => write({ fontSizePx: ptToPagePx(stepFontSize(size, -1)) }))}
            <span className="selection-quick-bar__size" role="img" aria-label={`Text size ${size} pt`}>{size}</span>
            {button("Larger text", "plus", () => write({ fontSizePx: ptToPagePx(stepFontSize(size, 1)) }))}
            {button(
              "Bold",
              <MaskedToolIcon src="/survey-icons/tools/format-bold.svg" className={big ? "h-[18px] w-[18px]" : "h-[16px] w-[16px]"} />,
              () => write({ textFormat: { bold: !text.bold } }),
              { pressed: text.bold },
            )}
            {cardButton(
              "Text alignment",
              <TextAlignGlyph textAlign={text.textAlign} verticalAlign={text.verticalAlign} mixed={mixed?.align} size={iconSize} />,
              { label: textAlignButtonLabel(text.textAlign, text.verticalAlign, mixed?.align), hint: "Text alignment" },
            )}
          </div>
        ),
      });
    }
  }
  if (showMeasure) {
    groups.push({
      key: "measure",
      node: (
        <span className="selection-quick-bar__group" data-selection-quick-measure="">
          <button
            type="button"
            className={`selection-quick-bar__button${measureOpen ? " is-open" : ""}`}
            aria-label="Measurement"
            aria-haspopup="dialog"
            aria-expanded={measureOpen}
            data-tip={measureOpen ? undefined : "Measurement"}
            data-tip-side={tipSide}
            onClick={() => { setOpenCard(null); setMeasureOpen((open) => !open); }}
          >
            <MaskedToolIcon src="/survey-icons/tools/measure-scale.svg" className={sampleSize} />
          </button>
        </span>
      ),
    });
  }
  if (link) {
    groups.push({
      key: "link",
      node: (
        <span className="selection-quick-bar__group" data-selection-quick-link="">
          {link.onFollow ? (
            <button
              type="button"
              className="selection-quick-bar__button selection-quick-bar__button--text"
              aria-label={link.goTo}
              data-tip={link.goTo}
              data-tip-side={tipSide}
              data-selection-quick-goto=""
              onClick={link.onFollow}
            >
              {link.goTo}
            </button>
          ) : null}
          {link.onEdit
            ? button("Link", <MaskedToolIcon src="/survey-icons/tools/hyperlink.svg" className={sampleSize} />, link.onEdit)
            : null}
        </span>
      ),
    });
  }
  if (audio) {
    groups.push({
      key: "audio",
      node: (
        <span className="selection-quick-bar__group" data-selection-quick-audio="">
          {button(audio.playing ? "Stop audio note" : "Play audio note", audio.playing ? "stop" : "play", audio.onPlay)}
        </span>
      ),
    });
  }
  if (actionsBefore) {
    groups.push({
      key: "actions",
      node: (
        <div className="selection-quick-bar__group">
          {showComment && onComment ? button("Comment", "comment", onComment) : null}
          {showRotate && onRotate ? button("Edit rotation", "rotate", onRotate) : null}
          {showDuplicate && onDuplicate ? button("Duplicate", "duplicate", onDuplicate) : null}
          {showDelete && onDelete ? button("Delete", "trash", onDelete) : null}
        </div>
      ),
    });
  }
  // SUITE-RULES "One icon for one thing": the word is Expand menu.
  if (showProperties && onProperties) groups.push({ key: "expand", node: button("Expand menu", "expandMenu", onProperties) });
  if (showMore && onMore) {
    groups.push({
      key: "more",
      node: button("More", "more", (element, touch) => {
        const rect = element.getBoundingClientRect();
        // A phone's bar stands at the foot, with no room for a menu under it: it
        // opens from the button's far side, as Survey's does.
        onMore(phoneRef.current ? { x: rect.right + 4, y: rect.top, touch } : { x: rect.left, y: rect.bottom + 4, touch });
      }),
    });
  }

  return (
    <>
      {createPortal(
        <div
          ref={wheelBar}
          className="selection-quick-bar"
          {...ownPressOnly}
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
          {groups.map((group, index) => (
            <Fragment key={group.key}>
              {index > 0 ? <span className="selection-quick-bar__divider" aria-hidden="true" /> : null}
              {group.node}
            </Fragment>
          ))}
        </div>,
        overThePage(),
      )}
      {measureOpen && shown && place && measure && onMeasure ? (
        <MeasurementCard barRef={barRef} place={place} measure={measure} onPatch={onMeasure} onClose={closeMeasure} />
      ) : null}
      {shownCard
        ? createPortal(
            <div
              key={shownCard}
              ref={cardRef}
              className="selection-quick-bar__popover"
              data-survey-part=""
              data-card={shownCard}
              {...leavingProps(card === null)}
              data-side={cardPlace.side}
              style={{
                position: "fixed",
                left: cardPlace.left,
                top: cardPlace.top,
                bottom: "auto",
                translate: "none",
                visibility: cardPlace.hidden ? "hidden" : undefined,
                maxHeight: cardPlace.maxHeight ?? undefined,
                overflowY: cardPlace.maxHeight ? "auto" : undefined,
              }}
              role="dialog"
              aria-label={shownCard}
              onPointerDown={(event) => event.stopPropagation()}
              onClick={(event) => event.stopPropagation()}
              onContextMenu={(event) => event.preventDefault()}
            >
              {shownCard === "Who made these marks" ? <AuthorsCard authors={authors} /> : null}
              {shownCard === "Line" && style ? <LineCard {...style} /> : null}
              {shownCard === "Start and end" && style?.mark.ends ? (
                <EndingsCard
                  start={style.mark.ends.start}
                  end={style.mark.ends.end}
                  onChange={(side, head) => style.onStyle(side === "start" ? { startArrowhead: head } : { endArrowhead: head })}
                />
              ) : null}
              {shownCard === "Fill" && style ? <FillCard {...style} /> : null}
              {shownCard === "Text color" && style?.mark.text ? (
                <div className="selection-quick-bar__fill-row">
                  {/* The fill's colours: white words read on a dark fill. */}
                  <ColourDots
                    value={style.mark.text.color}
                    title="Text color"
                    colours={FILL_QUICK_COLOURS}
                    names={FILL_QUICK_COLOUR_NAMES}
                    onPick={(hex) => style.onStyle({ textColor: hex.toLowerCase() })}
                  />
                </div>
              ) : null}
              {shownCard === "Text alignment" && style?.mark.text ? (
                <TextAlignGrid
                  textAlign={style.mark.text.textAlign}
                  verticalAlign={style.mark.text.verticalAlign}
                  mixed={style.mark.mixed?.align}
                  canMoveUpDown={style.mark.text.canMoveUpDown}
                  tip={tip}
                  onPick={(align) => {
                    style.onStyle({ textFormat: align });
                    setOpenCard(null);
                  }}
                />
              ) : null}
              {shownCard === "Font" && style?.mark.text ? (
                <div className="selection-quick-bar__fonts" role="menu" aria-label="Font">
                  {TEXT_FONTS.map((font) => (
                    <button
                      key={font.value}
                      type="button"
                      role="menuitemradio"
                      aria-checked={font.value === style.mark.text?.fontFamily}
                      className="selection-quick-bar__font-option"
                      style={{ fontFamily: font.css }}
                      onClick={() => {
                        style.onStyle({ textFormat: { fontFamily: font.value } });
                        setOpenCard(null);
                      }}
                    >
                      {font.label}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>,
            document.body,
          )
        : null}
    </>
  );
}

type CardProps<S extends ImportedLineStyle> = { mark: QuickBarMark<S>; onStyle: (patch: QuickBarStylePatch<S>) => void };

const noFill = (mark: Pick<QuickBarMark, "fillColor" | "fillOpacity">) =>
  !mark.fillColor || mark.fillColor === "none" || mark.fillOpacity === 0;

/** The pick by maker, with each mark's date and layer (Survey). */
function AuthorsCard({ authors }: { authors: readonly AuthorGroup[] }) {
  return (
    <table>
      <thead><tr><th scope="col">Author</th><th scope="col">Date</th><th scope="col">Layer</th></tr></thead>
      {authors.map((group) => (
        <tbody key={group.authorId || "unknown"}>
          {group.marks.map((mark, index) => (
            <tr key={index}>
              <td>{index === 0 ? `${group.label}${group.marks.length > 1 ? ` (${group.marks.length})` : ""}` : ""}</td>
              <td>{mark.date || "—"}</td>
              <td>{mark.layer || "—"}</td>
            </tr>
          ))}
        </tbody>
      ))}
    </table>
  );
}

/** Survey's Fill card: no fill, white and the three quick colours. */
function FillCard<S extends ImportedLineStyle>({ mark, onStyle }: CardProps<S>) {
  const none = !mark.mixed?.fill && noFill(mark);
  return (
    <div className="selection-quick-bar__fill-row">
      <button
        type="button"
        className={`selection-quick-bar__fill is-none${none ? " is-current" : ""}`}
        aria-label="No fill"
        aria-pressed={none}
        data-tip="No fill"
        data-tip-side="below"
        onClick={() => onStyle({ fillColor: "none" })}
      />
      <ColourDots
        value={none || mark.mixed?.fill ? null : (mark.fillColor ?? null)}
        title="Fill color"
        colours={FILL_QUICK_COLOURS}
        names={FILL_QUICK_COLOUR_NAMES}
        onPick={(hex) =>
          onStyle({ fillColor: hex.toLowerCase(), fillOpacity: noFill(mark) ? 1 : mark.fillOpacity ?? 1 })
        }
      />
    </div>
  );
}

/** Survey's Line card: how wide, how see-through, and which style. */
function LineCard<S extends ImportedLineStyle>({ mark, onStyle }: CardProps<S>) {
  return (
    <>
      <div className="selection-quick-bar__widths" role="group" aria-label="Line width">
        {QUICK_BAR_WIDTHS.map((width) => {
          const current = !mark.mixed?.width && pagePxToPt(mark.widthPx) === width;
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
          const current = !mark.mixed?.opacity && Math.round(mark.opacity * 100) === value;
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
            const current = !mark.mixed?.lineStyle && (mark.lineStyle ?? "solid") === style;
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
    </>
  );
}
