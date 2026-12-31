"use client";

import { usePhoneBackLayer } from "@/lib/back-layer";
import { useLightPopover } from "@/lib/dismiss-rules";
import { useExitCopyRef } from "@/lib/exit-copy";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { BlankPageDialog } from "./blank-page-dialog";
import { PagePaperPicture } from "./page-paper-picture";
import { TemplatePageDialog, addTemplatePage } from "./template-page-dialog";
import { DRAWING_FILE_ACCEPT, DrawingVersionsDialog } from "./drawing-versions-dialog";
import { addPlanToWalk } from "@/lib/plans-cut-short";
import type { AnnotationRecord } from "@/lib/walkthroughs";
import {
  PageLocationDialog,
  type PageLocationValues,
} from "./page-location-dialog";
import { RailIcon, type RailIconName } from "./floor-rail-icons";
import { useTooltip } from "@/vendor/survey-viewer/src/components/Tooltip";
import { placeAnchoredMenu } from "@/vendor/survey-viewer/src/utils/floatingUiGeometry.js";
import type { SheetEntry } from "./floor-rail-model";
import type { PageClipboard } from "./use-sheet-page-actions";
import { SheetMarks, useSheetMarks } from "./floor-rail-sheet-marks";
import { PT_PER_PAGE_PX } from "./markup-units";
import type { PageSizePt } from "./stroke-layer/measure-tool";
import { DRAG_GLIDE_EASING, DRAG_GLIDE_MS, dragGlide, useDragCursor } from "@/lib/drag-motion";
import { CALM_LIST_AUTO_SCROLL } from "@/vendor/survey-viewer/src/reorder/dragAutoScroll.js";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MeasuringStrategy,
  MouseSensor,
  TouchSensor,
  closestCenter,
  defaultDropAnimationSideEffects,
  useSensor,
  useSensors,
  type CollisionDetection,
  type Announcements,
  type DragEndEvent,
  type DragStartEvent,
  type Modifier,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  rectSortingStrategy,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { reopenRailAfterReload } from "./viewer-session";
import { dispatchWalkthroughEvent } from "@/lib/walkthrough-events";
import { PaperSweep } from "@/components/skeleton/skeleton";
import { railPageShape, useRailPageShapes } from "./rail-page-shapes";
import { usePhoneWidth } from "./use-phone-width";
import { heldTab, watchLostEnd } from "../tab-shell/held-tab";
import "./phone-pages.css";
import "./pages-panel.css";

const FONT_FAMILY =
  "var(--font-geist-sans), system-ui, sans-serif";
const RAIL_ACCENT = "var(--accent)";

export type SheetThumbnailRecord = {
  src: string;
  width: number;
  height: number;
};

/** Height over width of a page as it is drawn, turned pages included. */
function sheetRatio(
  entry: SheetEntry,
  thumbnail: SheetThumbnailRecord | undefined,
  shapes: ReturnType<typeof useRailPageShapes>,
) {
  const rotation = entry.rotation ?? 0;
  const quarterTurn = rotation === 90 || rotation === 270;
  // A blank page of a picked size has its own shape.
  const picked =
    entry.blank && entry.widthPt && entry.heightPt
      ? { width: entry.widthPt, height: entry.heightPt }
      : null;
  // Walkthru #977: the page's own shape from the viewer comes
  // before its picture, so the box never changes shape when the picture lands.
  const fileShape = railPageShape(shapes, entry.floorId, entry.sourcePageIndex ?? entry.pageIndex);
  const shape = picked ?? fileShape ?? thumbnail;
  if (!shape?.width || !shape.height) return quarterTurn ? 1 / 1.29 : 1.29;
  return quarterTurn ? shape.width / shape.height : shape.height / shape.width;
}

/** Survey's thumbnail box (sidebar/pageThumbnailBox.js): every page fits one
 * square, at most 200px, so a page turned on its side is no taller than a
 * letter page. */
function pictureWidth(ratio: number) {
  return `calc(min(100%, 200px) * ${Number(Math.min(1, 1 / ratio).toFixed(5))})`;
}

function SheetThumbnail({
  entry,
  thumbnail,
  ratio,
  marks,
  paperSize,
  onVisible,
  loadPaperSize,
}: {
  entry: SheetEntry;
  /** Height over width. */
  ratio: number;
  thumbnail: SheetThumbnailRecord | undefined;
  marks: readonly AnnotationRecord[] | undefined;
  paperSize: PageSizePt | undefined;
  onVisible: (entry: SheetEntry) => void;
  loadPaperSize: ((entry: SheetEntry) => Promise<PageSizePt | null>) | undefined;
}) {
  // An image plan's paper is the image itself.
  const [imageSize, setImageSize] = useState<PageSizePt | null>(null);
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    if (typeof IntersectionObserver !== "function") {
      onVisible(entry);
      return;
    }
    const observer = new IntersectionObserver(
      (observed) => {
        if (observed.some((item) => item.isIntersecting)) {
          onVisible(entry);
          observer.disconnect();
        }
      },
      { rootMargin: "220px 0px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [entry, onVisible]);

  // A turned page shows its thumbnail turned the same way.
  const rotation = entry.rotation ?? 0;
  const quarterTurn = rotation === 90 || rotation === 270;
  const paperWidth = entry.widthPt ?? paperSize?.width ?? 612;
  const imageSrc = entry.blank
    ? undefined
    : entry.assetFormat === "pdf"
      ? thumbnail?.src
      : (entry.signedUrl ?? undefined);

  return (
    <div
      ref={ref}
      className="relative w-full overflow-hidden rounded-[2px] bg-white"
      // The page's own edge, as Survey's: white paper on the light panel had none.
      style={{ paddingBottom: `${ratio * 100}%`, boxShadow: "0 0 0 1px var(--border-1), 0 1px 3px rgba(0, 0, 0, 0.12)" }}
    >
      <div
        data-thumbnail-rotation={rotation || undefined}
        className={rotation ? "absolute left-1/2 top-1/2" : "absolute inset-0"}
        style={
          rotation
            ? {
                // Before the turn the picture is as wide as the box is tall.
                width: quarterTurn ? `${ratio * 100}%` : "100%",
                height: quarterTurn ? `${100 / ratio}%` : "100%",
                transform: `translate(-50%, -50%) rotate(${rotation}deg)`,
              }
            : undefined
        }
      >
        {imageSrc ? (
          <img
            src={imageSrc}
            alt={entry.title}
            className="absolute inset-0 block h-full w-full object-contain"
            onLoad={
              entry.assetFormat === "pdf"
                ? undefined
                : ({ currentTarget: { naturalWidth, naturalHeight } }) =>
                    setImageSize({ width: naturalWidth * PT_PER_PAGE_PX, height: naturalHeight * PT_PER_PAGE_PX })
            }
            draggable={false}
          />
        ) : entry.blank ? (
          <div data-blank-thumbnail className="absolute inset-0">
            {entry.paper ? <PagePaperPicture paper={entry.paper} width={paperWidth} height={paperWidth * (quarterTurn ? 1 / ratio : ratio)} /> : null}
          </div>
        ) : (
          // Survey (owner 2026-10-01): no "Loading..." words. A page not drawn
          // yet is the plain white paper in its own shape with a faint still
          // tint (KAL-850); its picture lands in it a moment later.
          <PaperSweep />
        )}
        {marks?.length && (imageSrc || entry.blank) ? (
          <SheetMarks entry={entry} marks={marks} size={paperSize ?? imageSize} loadSize={loadPaperSize} />
        ) : null}
      </div>
    </div>
  );
}

export type SheetPageActions = {
  /** Moves a page before or after another. */
  onMovePage: (key: string, targetKey: string, position: "before" | "after") => void;
  /** Deletes pages from view (Undo brings them back). */
  onDeletePages: (keys: string[]) => void;
  /**
   * Adds an empty page before or after this one: this page's size, or the
   * size picked in points.
   */
  onInsertBlankPage?: (
    key: string,
    position: "before" | "after",
    size?: { widthPt: number; heightPt: number },
    paper?: string,
  ) => void;
  /** False where a page's lines can't be saved yet: no Template page then. */
  canInsertTemplatePage?: boolean;
  /** Turns a page a quarter clockwise (1) or anticlockwise (-1). */
  onRotatePage?: (key: string, direction: 1 | -1) => void;
  /** Adds a copy of a page, with its nodes and marks, right after it. */
  onCopyPage?: (key: string) => void;
  /** Moves a page one place up (-1) or down (1). */
  onStepPage?: (key: string, step: 1 | -1) => void;
  /** A page's Building, Wing and Floor (KAL-587); only with the `suite` flag. */
  pageLocationFor?: (key: string) => PageLocationValues | null;
  onSavePageLocation?: (
    key: string,
    values: PageLocationValues,
  ) => Promise<{ ok: true } | { ok: false; reason: string }>;
  /**
   * Drawing revisions (KAL-600): upload a new version of the page's drawing
   * and see older ones. `onRevised` runs once the new file is current.
   */
  drawingVersions?: { walkthroughId: string; onRevised: (version: number) => void };
  /** Several pages at once, each one Undo step. The copies' keys come back. */
  onMovePages?: (keys: string[], targetKey: string, position: "before" | "after") => Promise<boolean>;
  onRotatePages?: (keys: string[], direction: 1 | -1) => void;
  onDuplicatePages?: (keys: string[]) => Promise<string[]>;
  /** Turns a page back the way the file has it. */
  onResetPage?: (key: string) => void;
  isPageTurned?: (key: string) => boolean;
  /** The page clipboard: Cut moves the pages on Paste, Copy adds copies. */
  pageClipboard?: PageClipboard | null;
  onCutPages?: (keys: string[]) => void;
  onCopyPages?: (keys: string[]) => void;
  /** The pasted pages' keys come back. */
  onPastePages?: (targetKey: string, position: "before" | "after") => Promise<string[]>;
  /** Pages shown now; a walkthrough keeps at least one. */
  visibleCount?: number;
  pending?: boolean;
  error?: string | null;
  onDismissError?: () => void;
};

/**
 * Where the carried pages land, said as the move the page actions take:
 * after the page before them, or before the next one.
 */
export function dropTarget(
  order: string[],
  carried: readonly string[],
): { targetKey: string; position: "before" | "after" } | null {
  const first = order.indexOf(carried[0] ?? "");
  if (first < 0 || order.length <= carried.length) return null;
  if (first > 0) return { targetKey: order[first - 1]!, position: "after" };
  return { targetKey: order[carried.length]!, position: "before" };
}

/**
 * The order after `active` is dropped on `over`. The other carried pages come
 * with it as one block, in their own order (Survey's PagesPanel).
 */
export function dropOrder(order: string[], active: string, over: string, carried: readonly string[]): string[] {
  const from = order.indexOf(active);
  const to = order.indexOf(over);
  if (from < 0 || to < 0) return order;
  const moved = arrayMove(order, from, to);
  if (carried.length < 2) return moved;
  const riders = new Set(carried.filter((key) => key !== active));
  return moved
    .filter((key) => !riders.has(key))
    .flatMap((key) => (key === active ? order.filter((page) => carried.includes(page)) : [key]));
}

function orderEntries(entries: SheetEntry[], keys: string[] | null): SheetEntry[] {
  if (!keys) return entries;
  const byKey = new Map(entries.map((entry) => [entry.key, entry]));
  const shown = keys.flatMap((key) => {
    const entry = byKey.get(key);
    return entry ? [entry] : [];
  });
  return shown.length === entries.length ? shown : entries;
}

/** A finger held this long on a page lifts it (Survey's PAGE_DRAG_TOUCH_DELAY_MS). */
const TOUCH_LIFT_MS = 300;
/** Phone: a second tap on a page this soon opens its menu (Survey's PAGE_DOUBLE_TAP_MS). */
const DOUBLE_TAP_MS = 320;
/** Above the phone sheet, below the page menu. */
const DRAG_OVERLAY_Z = 1190;
const PAGE_DRAG_MEASURING = { droppable: { strategy: MeasuringStrategy.WhileDragging, frequency: 100 } };
const KEEP_IN_COLUMN: Modifier[] = [({ transform }) => ({ ...transform, x: 0 })];
const ANY_WAY: Modifier[] = [];

/** One page card of the strip; the whole card is what you drag. */
function SortablePage({
  id,
  fixed,
  children,
}: {
  id: string;
  fixed: boolean;
  children: (sortable: ReturnType<typeof useSortable>) => ReactNode;
}) {
  const sortable = useSortable({
    id,
    disabled: fixed,
    attributes: { roleDescription: "page" },
    transition: dragGlide(),
    // A drop lands at once: the cards are in their new order already.
    animateLayoutChanges: () => false,
  });
  return children(sortable);
}

/** `touch`: a finger or pen opened it, so its rows are finger-sized. */
type MenuState = {
  key: string;
  /** Several picked pages the menu acts on. */
  keys?: string[];
  x: number;
  y: number;
  touch?: boolean;
  /** The "…" button it was opened from; absent for a right-click or a hold. */
  button?: HTMLElement;
};

// What a new plan upload takes (the same as Home's and the empty walk's).
const PLAN_FILE_ACCEPT =
  "application/pdf,image/png,image/jpeg,image/webp,image/heic,image/heif,.vsdx,.pdf,.png,.jpg,.jpeg,.webp,.heic";

type MenuRow = {
  icon: RailIconName;
  label: string;
  onClick?: () => void;
  off?: boolean;
  danger?: boolean;
  /** The phone's More row: these take the menu's place, under a row that goes back. */
  more?: MenuRow[][];
};

/** The half of a swapped row that is not in use: faded, and out of reach. */
const awayWhen = (away: boolean) => (away ? { "data-away": "", "aria-hidden": true, inert: true } : {});

function SheetPageMenu({
  menu,
  title,
  groups,
  disabled,
  onClose,
  phone,
}: {
  menu: MenuState;
  /** "Page 2", or "3 pages". */
  title: string;
  groups: MenuRow[][];
  disabled: boolean;
  onClose: () => void;
  phone: boolean;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [inMore, setInMore] = useState(false);
  const more = inMore ? groups.flat().find((row) => row.more)?.more : undefined;
  // What had focus when the menu opened (the page's options button), so Escape
  // can give focus back to it (Walkthru tester, Dec 8: focus fell to the page
  // body). Read once, at the first render: the effect below moves focus into
  // the menu, and React's development double run would read the menu row.
  const [opener] = useState(() =>
    document.activeElement instanceof HTMLElement ? document.activeElement : null,
  );
  // The shared dismiss rules (lib/dismiss-rules.ts): a press outside closes
  // the menu and still does its job; Escape closes only the topmost thing
  // and gives focus back to the page's options button.
  useLightPopover(true, {
    refs: [ref],
    close: (reason) => {
      onClose();
      if (reason !== "escape") return;
      if (opener?.isConnected && opener !== document.body && !ref.current?.contains(opener)) {
        opener.focus({ preventScroll: true });
      }
    },
  });
  usePhoneBackLayer(true, onClose);
  useEffect(() => {
    ref.current?.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus();
  }, [inMore]);
  const exitRef = useExitCopyRef("menu", ref);

  // Survey's own placing: beside the page from its "…" button, else at the
  // press, always whole on the screen.
  useLayoutEffect(() => {
    const place = () => {
      const el = ref.current;
      if (!el) return;
      el.style.maxHeight = "none";
      const box = el.getBoundingClientRect();
      const from = menu.button?.isConnected ? menu.button : null;
      const card = from?.closest("[data-sheet-card]") ?? null;
      const spot = placeAnchoredMenu({
        anchor: from ? from.getBoundingClientRect() : { left: menu.x, top: menu.y },
        avoid: (card ? card.getBoundingClientRect() : null) as null,
        width: box.width,
        height: box.height,
        // On a phone, between the top bar and the bottom one, as Survey's.
        bounds: {
          left: 0,
          top: (phone && document.querySelector(".mobile-pdf-header")?.getBoundingClientRect().bottom) || 0,
          right: window.innerWidth,
          bottom:
            (phone && document.querySelector(".mobile-pdf-dock")?.getBoundingClientRect().top) || window.innerHeight,
        },
      });
      el.style.left = `${spot.left}px`;
      el.style.top = `${spot.top}px`;
      el.style.maxHeight = spot.maxHeight == null ? "" : `${spot.maxHeight}px`;
    };
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [menu, inMore, phone]);
  // Survey's menu row (13px words, 10px inset, 28px rows); finger-sized on touch.
  // On a phone, its phone row: 15px words and 16px icons in the words' own colour.
  const item = `menu-row flex w-full items-center whitespace-nowrap rounded text-left disabled:cursor-not-allowed disabled:text-[var(--disabled-ink)] ${
    phone ? "min-h-[44px] gap-3! px-3! text-[15px] leading-5" : menu.touch ? "min-h-[44px] text-[14px]" : "h-7"
  }`;
  const iconSize = phone ? 16 : 14;
  const iconColor = phone ? "currentColor" : "var(--text-muted)";
  return createPortal(
    <div
      ref={exitRef}
      role="menu"
      aria-label={title}
      data-sheet-page-menu
      className={`fixed z-[1200] overflow-y-auto rounded-md border border-[var(--float-hairline)] bg-[var(--bg-elev-1)] shadow-[var(--shadow-popover)] ${phone ? "p-1.5" : "p-1"}`}
      data-touch-menu={menu.touch ? "" : undefined}
      style={{ left: menu.x, top: menu.y, minWidth: phone ? 188 : menu.touch ? 232 : 180, fontFamily: FONT_FAMILY }}
    >
      {more ? (
        <button type="button" role="menuitem" className={`${item} text-[var(--text-primary)]`} onClick={() => setInMore(false)}>
          <RailIcon name="chevronLeft" size={iconSize} color={iconColor} />
          {title}
        </button>
      ) : (
        <div className={`text-[var(--text-muted)] ${phone ? "px-1.5 py-1 text-[12px] font-semibold leading-4" : "px-2.5 pb-[2px] pt-1 text-[11px] font-semibold leading-[14px]"}`}>
          {title}
        </div>
      )}
      {(more ?? groups)
        .filter((group) => group.length > 0)
        .map((group) => (
          <div key={group[0]!.label} role="none">
            <div className="my-1 h-px bg-[var(--border-1)]" />
            {group.map(({ icon, label, onClick, off = false, danger = false, more: opens }) => (
              <button
                key={label}
                type="button"
                role="menuitem"
                aria-haspopup={opens ? "menu" : undefined}
                className={`${item} ${danger ? "text-[var(--danger-text)]" : "text-[var(--text-primary)]"}`}
                disabled={disabled || off}
                onClick={opens ? () => setInMore(true) : onClick}
              >
                <RailIcon name={icon} size={iconSize} color={danger && !disabled && !off ? "var(--destructive)" : phone || !danger ? iconColor : "currentColor"} />
                {label}
                {opens ? (
                  <span className="ml-auto grid place-items-center pl-3">
                    <RailIcon name="chevronRight" size={iconSize} color="var(--text-muted)" />
                  </span>
                ) : null}
              </button>
            ))}
          </div>
        ))}
    </div>,
    document.body,
  );
}

/** "Page 2", "Pages 2 and 3" by their place in the list. */
function pageWords(order: string[], keys: readonly string[]) {
  const numbers = keys.map((key) => order.indexOf(key) + 1).sort((a, b) => a - b);
  return numbers.length === 1
    ? `Page ${numbers[0]}`
    : `Pages ${numbers.slice(0, -1).join(", ")} and ${numbers[numbers.length - 1]}`;
}

export function SheetsPanel({
  entries,
  activePageKey,
  walkthroughId,
  isActive = true,
  thumbnails,
  editedThumbnails,
  loadPaperSize,
  onThumbnailVisible,
  onJump,
  pageActions,
}: {
  entries: SheetEntry[];
  activePageKey: string | null;
  /** The walk whose marks the pictures show. */
  walkthroughId?: string;
  isActive?: boolean;
  thumbnails: Record<string, SheetThumbnailRecord>;
  /** Pictures of pages whose PDF marks were changed, by the page shown. */
  editedThumbnails?: Record<string, SheetThumbnailRecord>;
  loadPaperSize?: (entry: SheetEntry) => Promise<PageSizePt | null>;
  onThumbnailVisible: (entry: SheetEntry) => void;
  onJump: (floorId: string, pageIndex: number) => void;
  pageActions?: SheetPageActions;
}) {
  const isPhone = usePhoneWidth();
  const tip = useTooltip();
  // The cards are made the first time the panel shows, and stay from then on:
  // a set of 1,500 pages must not be drawn for a list nobody has opened.
  const [everShown, setEverShown] = useState(isActive);
  if (isActive && !everShown) setEverShown(true);
  // The page being carried, and every page that comes with it.
  const [drag, setDrag] = useState<{ key: string; carried: string[] } | null>(null);
  useDragCursor(drag !== null);
  // After a drop the list shows the new order at once and holds it until the
  // saved order arrives, so nothing jumps back.
  const [preview, setPreview] = useState<{ keys: string[]; base: string } | null>(null);
  const [heldAfterDrop, setHeldAfterDrop] = useState(false);
  // A drop that moves pages lands at once; only a cancelled drag glides back.
  const [dropGlides, setDropGlides] = useState(true);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const shapes = useRailPageShapes();
  const { marksOf, pageSizes } = useSheetMarks(walkthroughId, isActive);
  // A preview belongs to the order and error it was made from. Once the
  // saved order arrives, or the save fails, it no longer applies.
  const previewBase = `${entries.map((entry) => entry.key).join(" ")}|${pageActions?.error ?? ""}`;
  const previewKeys = preview && preview.base === previewBase ? preview.keys : null;
  // Gone for good then: an Undo brings the old order back, and must show it.
  if (preview && !previewKeys) setPreview(null);
  const setPreviewKeys = (keys: string[] | null) =>
    setPreview(keys ? { keys, base: previewBase } : null);
  const [menu, setMenu] = useState<MenuState | null>(null);
  const closeMenu = useCallback(() => setMenu(null), []);
  const [blankPicker, setBlankPicker] = useState<{ key: string; index: number } | null>(null);
  const closeBlankPicker = useCallback(() => setBlankPicker(null), []);
  const [templatePicker, setTemplatePicker] = useState<string | null>(null);
  const closeTemplatePicker = useCallback(() => setTemplatePicker(null), []);
  const [locationEditor, setLocationEditor] = useState<{ key: string; index: number } | null>(
    null,
  );
  const closeLocationEditor = useCallback(() => setLocationEditor(null), []);
  const [versionsFor, setVersionsFor] = useState<
    { floorId: string; index: number; file: File | null } | null
  >(null);
  const closeVersions = useCallback(() => setVersionsFor(null), []);
  // The menu's click picks the file directly, so browsers allow the picker.
  const versionInputRef = useRef<HTMLInputElement | null>(null);
  const versionTargetRef = useRef<{ floorId: string; index: number } | null>(null);
  // A new version replaces a whole file, every page of it. Another floor's
  // plan is a new file, added after the walk's last pages (Walkthu #345).
  const planFileInputRef = useRef<HTMLInputElement | null>(null);
  const [planUpload, setPlanUpload] = useState<
    { state: "uploading" } | { state: "failed"; reason: string } | null
  >(null);
  const drawingVersions = pageActions?.drawingVersions;
  const addPlanFile = useCallback(
    async (file: File) => {
      const versions = pageActions?.drawingVersions;
      if (!versions) return;
      const fileCount = new Set(entries.map((entry) => entry.floorId)).size;
      setPlanUpload({ state: "uploading" });
      const result = await addPlanToWalk({
        walkthroughId: versions.walkthroughId,
        floorName: file.name.replace(/\.[^.]+$/, "").slice(0, 80) || `Plan ${fileCount + 1}`,
        levelIndex: fileCount,
        file,
      });
      if (!result.ok) {
        setPlanUpload({ state: "failed", reason: result.reason });
        return;
      }
      setPlanUpload(null);
      dispatchWalkthroughEvent("walkthrough.content.reload", { walkthroughId: versions.walkthroughId });
    },
    [entries, pageActions?.drawingVersions],
  );
  const busy = Boolean(pageActions?.pending);
  const menuIndex = menu ? entries.findIndex((entry) => entry.key === menu.key) : -1;
  const order = entries.map((entry) => entry.key);
  const activeIndex = entries.findIndex((entry) => entry.key === activePageKey);
  const addAfterKey = entries[activeIndex >= 0 ? activeIndex : entries.length - 1]?.key ?? null;

  // The save settled but no new order came: show the real order again.
  useEffect(() => {
    if (!heldAfterDrop || busy) return;
    const timer = window.setTimeout(() => {
      setHeldAfterDrop(false);
      setPreview(null);
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [busy, heldAfterDrop]);

  const shownEntries = orderEntries(entries, previewKeys);

  // ---- Picking pages, as Survey (sidebar/PagesPanel.jsx): a click picks the
  // page and goes to it, Ctrl/Cmd+click adds or takes away a page, Shift+click
  // picks the run, Ctrl/Cmd+A every page, Escape goes back to the open one.
  // One picked page follows the open page as you scroll; a page you clicked
  // stays picked until you move the plan yourself.
  const [picking, setPicking] = useState<{
    keys: string[];
    anchor: string | null;
    held: boolean;
    open: string | null;
  }>({ keys: [], anchor: null, held: false, open: activePageKey });
  // A phone has no Ctrl or Shift: Select in the bar under the pages turns taps
  // into ticks, as Survey's and Drawboard's do (KAL-1065).
  const [selectOn, setSelectOn] = useState(false);
  const selecting = isPhone && selectOn && Boolean(pageActions);
  if (picking.open !== activePageKey) {
    const follows = !selecting && picking.keys.length < 2 && !picking.held;
    setPicking({
      ...picking,
      open: activePageKey,
      ...(follows ? { keys: activePageKey ? [activePageKey] : [], anchor: activePageKey } : {}),
    });
  }
  const pickedLive = order.filter((key) => picking.keys.includes(key));
  const picked = pickedLive.length || selecting ? pickedLive : activePageKey ? [activePageKey] : [];
  const pick = (keys: string[], anchor: string | null = keys[keys.length - 1] ?? null, held = false) =>
    setPicking((current) => ({ ...current, keys, anchor, held }));
  useEffect(() => {
    const release = (event: Event) => {
      if (event.target instanceof Node && event.type !== "wheel" && panelRef.current?.contains(event.target)) return;
      setPicking((current) => (current.held ? { ...current, held: false } : current));
    };
    const kinds = ["wheel", "touchmove", "keydown", "pointerdown"] as const;
    for (const kind of kinds) window.addEventListener(kind, release, { capture: true, passive: true });
    return () => {
      for (const kind of kinds) window.removeEventListener(kind, release, { capture: true });
    };
  }, []);
  // The keys are the strip's while its last press was in it.
  const inUseRef = useRef(false);
  const keysRef = useRef<(event: KeyboardEvent) => void>(() => {});
  useEffect(() => {
    keysRef.current = (event) => {
      const panel = panelRef.current;
      if (!pageActions || isPhone || !panel?.getClientRects().length) return;
      if (!inUseRef.current && !panel.contains(document.activeElement)) return;
      const at = event.target;
      if (at instanceof HTMLElement && (at.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(at.tagName))) return;
      if ((event.metaKey || event.ctrlKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === "a") {
        event.preventDefault();
        event.stopImmediatePropagation();
        pick(order, order[0] ?? null);
      } else if (event.key === "Escape" && !drag && !menu && picked.length > 1) {
        event.preventDefault();
        event.stopImmediatePropagation();
        pick(activePageKey ? [activePageKey] : []);
      }
    };
  });
  useEffect(() => {
    const onPress = (event: PointerEvent) => {
      inUseRef.current = event.target instanceof Node && Boolean(panelRef.current?.contains(event.target));
    };
    const onKey = (event: KeyboardEvent) => keysRef.current(event);
    window.addEventListener("pointerdown", onPress, true);
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("pointerdown", onPress, true);
      window.removeEventListener("keydown", onKey, true);
    };
  }, []);

  const openMenu = (key: string, at: Omit<MenuState, "key" | "keys">) => {
    const several = picked.length > 1 && picked.includes(key);
    // In a phone's Select mode the ticks stay: the menu is this page's alone.
    if (!several && !selecting) pick([key]);
    setMenu({ ...at, key, ...(several ? { keys: picked } : {}) });
  };
  const lastTapRef = useRef<{ key: string; at: number } | null>(null);
  const clickPage = (entry: SheetEntry, event: React.MouseEvent<HTMLElement>) => {
    const { key } = entry;
    if (selecting || (pageActions && !isPhone && (event.metaKey || event.ctrlKey))) {
      pick(picked.includes(key) ? picked.filter((page) => page !== key) : [...picked, key], key);
      return;
    }
    if (pageActions && !isPhone && event.shiftKey) {
      const anchor = picking.anchor && order.includes(picking.anchor) ? picking.anchor : (activePageKey ?? key);
      const ends = [order.indexOf(anchor), order.indexOf(key)].sort((a, b) => a - b);
      pick(order.slice(Math.max(0, ends[0]!), ends[1]! + 1), anchor);
      return;
    }
    if (pageActions && isPhone) {
      // The first tap goes to the page at once; a second one opens its menu.
      const now = event.timeStamp;
      const last = lastTapRef.current;
      lastTapRef.current = { key, at: now };
      const button = event.currentTarget
        .closest("[data-sheet-card]")
        ?.querySelector<HTMLElement>("[data-page-more]");
      if (last?.key === key && now - last.at <= DOUBLE_TAP_MS && button) {
        lastTapRef.current = null;
        const rect = button.getBoundingClientRect();
        openMenu(key, { x: rect.left, y: rect.bottom, touch: true, button });
        return;
      }
    }
    pick([key], key, true);
    onJump(entry.floorId, entry.pageIndex);
  };

  const allPicked = selecting && pickedLive.length === order.length;
  const leaveSelect = () => {
    setSelectOn(false);
    pick(activePageKey ? [activePageKey] : []);
  };
  // Android's Back ends Select first, as on Home; the next one shuts the sheet.
  usePhoneBackLayer(selecting && isActive, leaveSelect);
  const pickedArePdf = entries.every((entry) => !pickedLive.includes(entry.key) || entry.assetFormat === "pdf");
  const actOnPicked = (act: "copy" | "duplicate" | "delete") => {
    if (act === "copy") pageActions?.onCopyPages?.(pickedLive);
    else if (act === "delete") pageActions?.onDeletePages(pickedLive);
    else void pageActions?.onDuplicatePages?.(pickedLive).then((made) => made.length && pick(made));
  };

  // ---- Drag to a new place, as Survey: the page's own picture lifts and
  // follows the pointer, the gap it will land in moves through the strip, and
  // a page of a picked few carries them all.
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: TOUCH_LIFT_MS, tolerance: 5 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
      // Enter opens the page; Space lifts it.
      keyboardCodes: { start: ["Space"], cancel: ["Escape"], end: ["Space", "Enter"] },
    }),
  );
  const liftedAt = useRef(0);
  const openPage = (key: string) => {
    const entry = entries.find((page) => page.key === key);
    if (entry) onJump(entry.floorId, entry.pageIndex);
  };
  const startDrag = (event: DragStartEvent) => {
    const { active } = event;
    const at = performance.now();
    liftedAt.current = at;
    watchLostEnd(event, () => liftedAt.current !== at, () => {
      endDrag();
      openPage(String(active.id));
    });
    const key = String(active.id);
    const several = picked.length > 1 && picked.includes(key);
    if (!several && !isPhone) pick([key], key, true);
    setMenu(null);
    setHeldAfterDrop(false);
    setDropGlides(true);
    setDrag({ key, carried: several ? picked : [key] });
    document.body.classList.add("drag-rearrange-dragging");
  };
  const endDrag = () => {
    liftedAt.current = 0;
    setDrag(null);
    document.body.classList.remove("drag-rearrange-dragging");
  };
  useEffect(() => () => document.body.classList.remove("drag-rearrange-dragging"), []);
  const dropPages = (event: DragEndEvent) => {
    const { active, over } = event;
    const held = drag;
    const liftedFor = performance.now() - liftedAt.current;
    endDrag();
    // From the lift on the page hears no click: a slow tap still opens it.
    if (heldTab(event, liftedFor, TOUCH_LIFT_MS) === "open") {
      openPage(String(active.id));
      return;
    }
    if (!held || !over || !pageActions) return;
    const next = dropOrder(order, String(active.id), String(over.id), held.carried);
    if (next.join(" ") === order.join(" ")) return;
    const target = dropTarget(next, order.filter((key) => held.carried.includes(key)));
    if (!target) return;
    setDropGlides(false);
    setPreviewKeys(next);
    setHeldAfterDrop(true);
    if (held.carried.length > 1 && pageActions.onMovePages) {
      void pageActions.onMovePages(held.carried, target.targetKey, target.position);
    } else {
      pageActions.onMovePage(held.key, target.targetKey, target.position);
    }
  };
  // What a screen reader hears.
  const announcements: Announcements = {
    onDragStart: ({ active }) => `Picked up ${pageWords(order, [String(active.id)])}.`,
    onDragOver: ({ active, over }) =>
      over ? `${pageWords(order, [String(active.id)])} is over place ${order.indexOf(String(over.id)) + 1}.` : undefined,
    onDragEnd: ({ active, over }) => {
      const key = String(active.id);
      const carried = drag?.carried ?? [key];
      const next = over ? dropOrder(order, key, String(over.id), carried) : order;
      const words = pageWords(order, carried);
      return next.join(" ") === order.join(" ")
        ? `${words} stayed where ${carried.length === 1 ? "it was" : "they were"}.`
        : `${words} moved to place ${Math.min(...carried.map((held) => next.indexOf(held))) + 1}.`;
    },
    onDragCancel: ({ active }) => `${pageWords(order, [String(active.id)])} went back to its place.`,
  };
  // Let go outside the strip: no slot, so the page glides back.
  const collisions = useCallback<CollisionDetection>((args) => {
    const box = listRef.current?.getBoundingClientRect();
    const point = args.pointerCoordinates;
    if (box && point && (point.x < box.left || point.x > box.right || point.y < box.top || point.y > box.bottom)) {
      return [];
    }
    return closestCenter(args);
  }, []);
  const dropAnimation = useMemo(
    () =>
      dropGlides && dragGlide()
        ? {
            duration: DRAG_GLIDE_MS,
            easing: DRAG_GLIDE_EASING,
            sideEffects: defaultDropAnimationSideEffects({ styles: { active: { opacity: "0" } } }),
          }
        : null,
    [dropGlides],
  );

  const thumbnailOf = (entry: SheetEntry) =>
    editedThumbnails?.[entry.key] ??
    thumbnails[entry.key] ??
    (entry.sourcePageIndex !== undefined ? thumbnails[`${entry.floorId}:${entry.sourcePageIndex}`] : undefined);
  const pictureOf = (entry: SheetEntry) => {
    const thumbnail = thumbnailOf(entry);
    return (
      <SheetThumbnail
        entry={entry}
        thumbnail={thumbnail}
        ratio={sheetRatio(entry, thumbnail, shapes)}
        marks={marksOf(entry.key)}
        paperSize={pageSizes.get(entry.key)}
        onVisible={onThumbnailVisible}
        loadPaperSize={loadPaperSize}
      />
    );
  };
  const lifted = drag ? entries.find((entry) => entry.key === drag.key) : undefined;

  // ---- The page menu, in Survey's rows, words and order
  // (sidebar/pageMenuItems.js). The size picker, the plan file and the
  // location rows are Walkthru's own.
  const menuGroups = (): MenuRow[][] => {
    if (!menu || !pageActions || menuIndex < 0) return [];
    const { key } = menu;
    const keys = menu.keys ?? [key];
    const several = keys.length > 1;
    const { onCutPages, onCopyPages, onPastePages, onDuplicatePages, onCopyPage, onInsertBlankPage } = pageActions;
    const { onRotatePage, onRotatePages, onResetPage, onSavePageLocation, drawingVersions: versions } = pageActions;
    // A photo has one page and no file of its own to turn, copy or add to.
    const isPdf = entries.every((entry) => !keys.includes(entry.key) || entry.assetFormat === "pdf");
    const entry = entries[menuIndex]!;
    const run = (act: () => void) => () => {
      closeMenu();
      act();
    };
    const clipboard = pageActions.pageClipboard;
    // Pasting a cut page onto itself would do nothing.
    const pasteOff = !clipboard || (clipboard.type === "cut" && !several && clipboard.keys.join() === key);
    const paste = (position: "before" | "after") =>
      run(() => {
        const target = position === "before" ? keys[0]! : keys[keys.length - 1]!;
        void onPastePages?.(target, position).then((made) => made.length && pick(made));
      });
    const turn = (direction: 1 | -1) =>
      run(() => (several ? onRotatePages?.(keys, direction) : onRotatePage?.(key, direction)));
    // Desktop: drag a page, or lift it with Space and use the arrows.
    const move: MenuRow[] = isPhone && !several
      ? [
          {
            icon: "chevronUp",
            label: "Move up",
            off: menuIndex === 0,
            onClick: run(() => pageActions.onMovePage(key, order[menuIndex - 1]!, "before")),
          },
          {
            icon: "chevronDown",
            label: "Move down",
            off: menuIndex >= entries.length - 1,
            onClick: run(() => pageActions.onMovePage(key, order[menuIndex + 1]!, "after")),
          },
        ]
      : [];
    const copies: MenuRow[] = [
      ...(onCutPages ? [{ icon: "cut" as const, label: "Cut", onClick: run(() => onCutPages(keys)) }] : []),
      ...(onCopyPages && isPdf
        ? [{ icon: "copy" as const, label: "Copy", onClick: run(() => onCopyPages(keys)) }]
        : []),
      ...(onPastePages
        ? [
            { icon: "paste" as const, label: "Paste above", off: pasteOff, onClick: paste("before") },
            { icon: "paste" as const, label: "Paste below", off: pasteOff, onClick: paste("after") },
          ]
        : []),
      ...(isPdf && (several ? onDuplicatePages : onCopyPage)
        ? [
            {
              icon: "duplicate" as const,
              label: "Duplicate",
              onClick: run(() => {
                if (several) void onDuplicatePages?.(keys).then((made) => made.length && pick(made));
                else onCopyPage?.(key);
              }),
            },
          ]
        : []),
    ];
    const blanks: MenuRow[] = !several && onInsertBlankPage && isPdf
      ? [
          { icon: "pageAbove", label: "Blank page above", onClick: run(() => onInsertBlankPage(key, "before")) },
          { icon: "pageBelow", label: "Blank page below", onClick: run(() => onInsertBlankPage(key, "after")) },
          {
            icon: "pageSize",
            label: "Blank page, pick size…",
            onClick: run(() => setBlankPicker({ key, index: menuIndex })),
          },
          ...(pageActions.canInsertTemplatePage
            ? [{ icon: "pageTemplate" as const, label: "Template page below", onClick: run(() => setTemplatePicker(key)) }]
            : []),
        ]
      : [];
    const turns: MenuRow[] = isPdf && (several ? onRotatePages : onRotatePage)
      ? [
          { icon: "rotateLeft", label: "Rotate left", onClick: turn(-1) },
          { icon: "rotateRight", label: "Rotate right", onClick: turn(1) },
        ]
      : [];
    const reset: MenuRow[] = turns.length > 0 && !several && onResetPage
      ? [{ icon: "reset", label: "Reset", off: !pageActions.isPageTurned?.(key), onClick: run(() => onResetPage(key)) }]
      : [];
    const files: MenuRow[] = !several && versions
      ? [
          {
            icon: "upload",
            label: "Upload new version…",
            onClick: run(() => {
              versionTargetRef.current = { floorId: entry.floorId, index: menuIndex };
              versionInputRef.current?.click();
            }),
          },
          {
            icon: "fileVersions",
            label: "Drawing versions…",
            onClick: run(() => setVersionsFor({ floorId: entry.floorId, index: menuIndex, file: null })),
          },
          ...(planUpload?.state !== "uploading"
            ? [
                {
                  icon: "filePlus" as const,
                  label: "Add plan file…",
                  onClick: run(() => planFileInputRef.current?.click()),
                },
              ]
            : []),
        ]
      : [];
    const place: MenuRow[] = !several && onSavePageLocation
      ? [
          {
            icon: "edit",
            label: "Building, Wing, Floor…",
            onClick: run(() => setLocationEditor({ key, index: menuIndex })),
          },
        ]
      : [];
    const remove: MenuRow[] = [
      {
        icon: "trash",
        label: "Delete",
        danger: true,
        // A walkthrough keeps at least one page.
        off: entries.length <= keys.length,
        onClick: run(() => pageActions.onDeletePages(keys)),
      },
    ];
    if (!isPhone || several) return [move, copies, blanks, [...turns, ...reset], files, place, remove];
    // Survey's short phone menu (buildPageMenuItems, compact): the less used
    // rows sit under More, so Delete shows on a 375x667 phone.
    const more = [blanks, reset, files, place, move];
    // Select turns taps into ticks, with this page ticked first.
    const select: MenuRow[] = [
      {
        icon: "listChecks",
        label: "Select",
        onClick: run(() => {
          setSelectOn(true);
          pick([key]);
        }),
      },
    ];
    return [selecting ? [] : select, copies, [...turns, { icon: "moreHorizontal", label: "More", more }], remove];
  };

  return (
    <div
      ref={panelRef}
      // On a phone the panel takes the sheet's own fill, as Survey's, so the
      // sheet shows no second edge under the list.
      className="flex h-full flex-col bg-[var(--bg-chrome)] phone:bg-transparent"
      style={{ fontFamily: FONT_FAMILY }}
    >
      {planUpload ? (
        <div
          role={planUpload.state === "failed" ? "alert" : "status"}
          className="mx-[6px] mt-[6px] flex items-start gap-2 rounded border border-[var(--border-1)] bg-[var(--bg-elev-2)] px-2 py-[6px] text-[11px] text-[var(--text-primary)]"
        >
          <span className="flex-1">
            {planUpload.state === "uploading"
              ? "Adding the plan file…"
              : `Could not add the plan file. ${planUpload.reason}`}
          </span>
          {planUpload.state === "failed" ? (
            <button
              type="button"
              aria-label="Dismiss"
              className="shrink-0 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              onClick={() => setPlanUpload(null)}
            >
              <RailIcon name="close" size={12} color="currentColor" />
            </button>
          ) : null}
        </div>
      ) : null}
      {pageActions?.error ? (
        <div
          role="alert"
          className="mx-[6px] mt-[6px] flex items-start gap-2 rounded border border-[var(--destructive)] bg-[var(--destructive-bg)] px-2 py-[6px] text-[11px] text-[var(--text-primary)]"
        >
          <span className="flex-1">{pageActions.error}</span>
          {pageActions.onDismissError ? (
            <button
              type="button"
              aria-label="Dismiss"
              className="shrink-0 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              onClick={pageActions.onDismissError}
            >
              <RailIcon name="close" size={12} color="currentColor" />
            </button>
          ) : null}
        </div>
      ) : null}
      {isPhone ? (
        // Survey's phone Pages (PagesPanel.jsx .mobile-pages-counter): the
        // open page's number in a box, then how many pages there are.
        // Select swaps it for "Select all | 3 selected | Done".
        <div className="phone-pages-swap">
          <div data-testid="phone-pages-counter" className="phone-pages-counter" {...awayWhen(selecting)}>
            <span>{activeIndex >= 0 ? activeIndex + 1 : 1}</span>
            <strong>/ {entries.length} {entries.length === 1 ? "page" : "pages"}</strong>
          </div>
          {pageActions ? (
            <div className="phone-pages-counter is-selecting" {...awayWhen(!selecting)}>
              <button type="button" onClick={() => pick(allPicked ? [] : order, null)}>
                {allPicked ? "Select none" : "Select all"}
              </button>
              <strong aria-live="polite">{pickedLive.length} selected</strong>
              <button type="button" onClick={leaveSelect}>Done</button>
            </div>
          ) : null}
        </div>
      ) : null}
      <DndContext
        sensors={sensors}
        collisionDetection={collisions}
        modifiers={isPhone ? ANY_WAY : KEEP_IN_COLUMN}
        autoScroll={CALM_LIST_AUTO_SCROLL}
        measuring={PAGE_DRAG_MEASURING}
        accessibility={{ announcements }}
        onDragStart={startDrag}
        onDragEnd={dropPages}
        onDragCancel={endDrag}
      >
        <SortableContext
          items={shownEntries.map((entry) => entry.key)}
          strategy={isPhone ? rectSortingStrategy : verticalListSortingStrategy}
        >
          <div
            ref={listRef}
            data-testid="sheets-list"
            data-phone-pages={isPhone ? "" : undefined}
            className="flex flex-1 flex-col gap-1 overflow-y-auto p-[6px] app-scrollbar"
          >
            {(everShown ? shownEntries : []).map((entry, slot) => {
              const isOpen = entry.key === activePageKey;
              const isPicked = selecting || !isPhone ? picked.includes(entry.key) : isOpen;
              const framed = selecting ? isPicked : isOpen;
              // The number this slot shows: a dropped page has its new one at once.
              const number = previewKeys ? slot + 1 : entry.sheetNumber;
              const ratio = sheetRatio(entry, thumbnailOf(entry), shapes);
              return (
                <SortablePage key={entry.key} id={entry.key} fixed={!pageActions || busy}>
                  {({ setNodeRef, setActivatorNodeRef, attributes, listeners, transform, transition, isDragging }) => (
                    <div
                      ref={setNodeRef}
                      {...listeners}
                      onMouseDown={(event) => {
                        listeners?.onMouseDown?.(event);
                        // A press never takes the viewer's keys with it.
                        if (event.button === 0) event.preventDefault();
                      }}
                      data-sheet-card={entry.key}
                      data-drag-placeholder={isDragging ? "" : undefined}
                      data-drag-rider={
                        drag && drag.carried.includes(entry.key) && drag.key !== entry.key ? "" : undefined
                      }
                      className="group relative"
                      style={{
                        transform: CSS.Translate.toString(transform),
                        transition,
                        // The picture's own height and the card's 5px round it.
                        containIntrinsicHeight: `auto ${200 * Math.min(1, ratio) + 10}px`,
                      }}
                    >
                      <button
                        ref={setActivatorNodeRef}
                        type="button"
                        aria-label={`Page ${number}`}
                        aria-roledescription={pageActions ? attributes["aria-roledescription"] : undefined}
                        aria-describedby={pageActions ? attributes["aria-describedby"] : undefined}
                        aria-current={isOpen ? "page" : undefined}
                        aria-pressed={selecting ? isPicked : undefined}
                        data-selected={isPicked ? "" : undefined}
                        data-picked-row={isPicked && !isPhone && (picked.length > 1 || !isOpen) ? "" : undefined}
                        data-sheet-key={entry.key}
                        data-page-card=""
                        onClick={(event) => clickPage(entry, event)}
                        onContextMenu={
                          pageActions
                            ? (event) => {
                                event.preventDefault();
                                // On a phone a hold lifts the page; two taps or "..." open its menu.
                                if (isPhone) return;
                                const pointerType = (event.nativeEvent as PointerEvent).pointerType;
                                openMenu(entry.key, {
                                  x: event.clientX,
                                  y: event.clientY,
                                  touch: pointerType === "touch" || pointerType === "pen",
                                });
                              }
                            : undefined
                        }
                        // Survey's page card: a 200px page centred in the panel, a coral
                        // frame on the open one only, a grey row on the pages picked
                        // beside it (pages-panel.css), a hairline on the rest (a white page
                        // on a white panel needs an edge in light mode).
                        className={`relative flex w-full justify-center rounded-[4px] p-[5px] text-left group-hover:bg-[var(--bg-elev-2)] ${
                          menu?.key === entry.key ? "bg-[var(--bg-elev-2)] " : ""
                        }${
                          pageActions ? "cursor-grab active:cursor-grabbing" : ""
                        }`}
                        style={{
                          // No iOS picture callout or text selection on a hold.
                          WebkitTouchCallout: "none",
                          WebkitUserSelect: "none",
                          userSelect: "none",
                        }}
                      >
                        <span
                          data-page-picture=""
                          className="relative block shrink-0 rounded-[2px] transition-shadow duration-[var(--motion-state)] ease-[var(--ease-state)]"
                          style={{
                            width: pictureWidth(ratio),
                            boxShadow: framed ? undefined : "0 0 0 1px var(--border-1)",
                            outline: framed ? `2px solid ${RAIL_ACCENT}` : undefined,
                            outlineOffset: framed ? 1 : undefined,
                          }}
                        >
                          <span className="absolute right-[6px] top-[6px] z-[1] flex h-5 w-5 items-center justify-center rounded-full bg-[var(--bg-elev-3)] text-[10px] font-semibold text-[var(--text-primary)] shadow-[0_1px_2px_rgba(0,0,0,0.3)]">
                            {number}
                          </span>
                          {selecting ? (
                            <span className="phone-page-tick" data-on={isPicked ? "" : undefined} aria-hidden="true">
                              {isPicked ? <RailIcon name="check" size={13} /> : null}
                            </span>
                          ) : null}
                          {pictureOf(entry)}
                        </span>
                      </button>
                      {pageActions ? (
                        // Shown in Select mode too, as Survey's (owner 2026-10-07). The page picture's own box again, over the card, so the button
                        // keeps to the picture's corner whatever the page's shape.
                        <div data-page-more-box="" className="pointer-events-none absolute inset-[5px] z-[2] flex items-center justify-center">
                          <div className="relative shrink-0" style={{ width: pictureWidth(ratio), aspectRatio: `${1 / ratio}` }}>
                            <button
                              type="button"
                              aria-label={`Page ${number} actions`}
                              {...tip(`Page ${number} actions`, "below")}
                              aria-haspopup="menu"
                              data-page-more=""
                              // Survey's round page button (PagesPanel.jsx .pages-panel-more) sits in
                              // the page's own corner and always shows: a 20px dot on a 32px button
                              // at a desk, a 28px dot on a 44px button on a phone (#684).
                              className="group/more pointer-events-auto absolute bottom-0 right-0 z-[2] grid h-8 w-8 place-items-center text-[var(--text-secondary)] hover:bg-transparent active:bg-transparent hover:text-[var(--text-primary)] data-[open=true]:text-[var(--text-primary)] phone:h-11 phone:w-11 phone:text-[var(--text-primary)] pointer-coarse:h-11 pointer-coarse:w-11"
                              data-open={menu ? (menu.keys ?? [menu.key]).includes(entry.key) : false}
                              onMouseDown={(event) => event.stopPropagation()}
                              onTouchStart={(event) => event.stopPropagation()}
                              onKeyDown={(event) => event.stopPropagation()}
                              onClick={(event) => {
                                const button = event.currentTarget;
                                const rect = button.getBoundingClientRect();
                                if (menu?.key === entry.key) setMenu(null);
                                else openMenu(entry.key, { x: rect.left, y: rect.bottom, button });
                              }}
                            >
                              <span className="grid h-5 w-5 place-items-center rounded-full bg-[color-mix(in_srgb,var(--bg-elev-3)_82%,transparent)] shadow-[0_0_0_1px_var(--border-1)] transition-[background-color,box-shadow] duration-[var(--motion-state,150ms)] ease-[cubic-bezier(0.33,1,0.68,1)] group-hover/more:bg-[var(--bg-elev-3)] group-hover/more:shadow-[0_0_0_1px_var(--edge),0_1px_2px_rgba(0,0,0,0.3)] group-active/more:bg-[var(--pressed-2)] group-active/more:duration-0 group-focus-visible/more:shadow-[0_0_0_2px_var(--focus)] group-data-[open=true]/more:bg-[var(--bg-elev-3)] phone:h-7 phone:w-7 phone:bg-[var(--bg-elev-3)] phone:shadow-[0_1px_2px_rgba(0,0,0,0.3)] pointer-coarse:h-7 pointer-coarse:w-7 motion-reduce:transition-none">
                                <svg className="h-[14px] w-[14px] phone:h-[18px] phone:w-[18px]" viewBox="0 0 24 24" aria-hidden fill="currentColor">
                                  <circle cx="5" cy="12" r="1.6" />
                                  <circle cx="12" cy="12" r="1.6" />
                                  <circle cx="19" cy="12" r="1.6" />
                                </svg>
                              </span>
                            </button>
                          </div>
                        </div>
                      ) : null}
                    </div>
                  )}
                </SortablePage>
              );
            })}
          </div>
        </SortableContext>
        {/* The lifted page: its own picture, raised, over everything (the
            phone sheet is moved with a transform, so it hangs on the body). */}
        {typeof document === "undefined"
          ? null
          : createPortal(
              <DragOverlay dropAnimation={dropAnimation} zIndex={DRAG_OVERLAY_Z}>
                {lifted && drag ? (
                  <div data-page-drag="" data-page-drag-count={drag.carried.length}>
                    <div
                      className="relative"
                      style={{ width: pictureWidth(sheetRatio(lifted, thumbnailOf(lifted), shapes)) }}
                    >
                      {drag.carried.length > 2 ? <span aria-hidden data-page-drag-under="2" /> : null}
                      {drag.carried.length > 1 ? <span aria-hidden data-page-drag-under="1" /> : null}
                      <div data-page-drag-sheet="">{pictureOf(lifted)}</div>
                      {drag.carried.length > 1 ? (
                        <span className="pages-drag-count" aria-label={`${drag.carried.length} pages`}>
                          {drag.carried.length}
                        </span>
                      ) : null}
                    </div>
                  </div>
                ) : null}
              </DragOverlay>,
              document.body,
            )}
      </DndContext>
      {isPhone && pageActions?.onInsertBlankPage && addAfterKey ? (
        // Survey's phone page bar (PagesPanel.jsx .mobile-pages-actions): Add
        // puts a blank page of the open page's size after it, Paste the cut or
        // copied pages, Select ticks several to act on together.
        <div className="phone-pages-swap phone-pages-bar">
        <div role="toolbar" aria-label="Page actions" className="phone-pages-actions" {...awayWhen(selecting)}>
          <button
            type="button"
            disabled={busy}
            onClick={() => pageActions.onInsertBlankPage?.(addAfterKey, "after")}
          >
            <RailIcon name="plus" size={14} color="currentColor" />
            <span>Add</span>
          </button>
          {pageActions.onPastePages ? (
            <>
              <i aria-hidden="true" />
              <button
                type="button"
                disabled={busy || !pageActions.pageClipboard}
                onClick={() => void pageActions.onPastePages?.(addAfterKey, "after")}
              >
                <RailIcon name="paste" size={14} color="currentColor" />
                <span>Paste</span>
              </button>
            </>
          ) : null}
          <i aria-hidden="true" />
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setMenu(null);
              setSelectOn(true);
              pick([]);
            }}
          >
            <RailIcon name="listChecks" size={14} color="currentColor" />
            <span>Select</span>
          </button>
        </div>
        <div role="toolbar" aria-label="Selected pages actions" className="phone-pages-actions" {...awayWhen(!selecting)}>
          <button type="button" disabled={busy || !pickedLive.length || !pickedArePdf || !pageActions.onCopyPages} onClick={() => actOnPicked("copy")}>
            <RailIcon name="copy" size={14} color="currentColor" />
            <span>Copy</span>
          </button>
          <i aria-hidden="true" />
          <button type="button" disabled={busy || !pickedLive.length || !pickedArePdf || !pageActions.onDuplicatePages} onClick={() => actOnPicked("duplicate")}>
            <RailIcon name="duplicate" size={14} color="currentColor" />
            <span>Duplicate</span>
          </button>
          <i aria-hidden="true" />
          {/* A walkthrough keeps at least one page. */}
          <button type="button" data-danger="" disabled={busy || !pickedLive.length || pickedLive.length >= entries.length} onClick={() => actOnPicked("delete")}>
            <RailIcon name="trash" size={14} color="currentColor" />
            <span>Delete</span>
          </button>
          <i aria-hidden="true" />
          <button
            type="button"
            aria-haspopup="menu"
            disabled={busy || !pickedLive.length}
            onClick={(event) => {
              const button = event.currentTarget;
              const rect = button.getBoundingClientRect();
              openMenu(pickedLive[0]!, { x: rect.left, y: rect.top, touch: true, button });
            }}
          >
            <RailIcon name="moreHorizontal" size={14} color="currentColor" />
            <span>More</span>
          </button>
        </div>
        </div>
      ) : null}
      {pageActions && menu && menuIndex >= 0 ? (
        <SheetPageMenu
          key={`${menu.key}:${menu.x}:${menu.y}`}
          menu={menu}
          title={menu.keys ? `${menu.keys.length} pages` : `Page ${menuIndex + 1}`}
          groups={menuGroups()}
          disabled={busy}
          phone={isPhone}
          onClose={closeMenu}
        />
      ) : null}
      {pageActions?.drawingVersions ? (
        <input
          ref={versionInputRef}
          type="file"
          aria-label="Choose the new version"
          className="sr-only"
          tabIndex={-1}
          accept={DRAWING_FILE_ACCEPT}
          data-drawing-version-input=""
          onChange={(event) => {
            const file = event.currentTarget.files?.[0];
            const target = versionTargetRef.current;
            event.currentTarget.value = "";
            if (file && target) setVersionsFor({ ...target, file });
          }}
        />
      ) : null}
      {pageActions?.drawingVersions ? (
        <input
          ref={planFileInputRef}
          type="file"
          aria-label="Choose a plan file to add"
          className="sr-only"
          tabIndex={-1}
          accept={PLAN_FILE_ACCEPT}
          data-add-plan-file-input=""
          onChange={(event) => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = "";
            if (file) void addPlanFile(file);
          }}
        />
      ) : null}
      {versionsFor && drawingVersions ? (
        <DrawingVersionsDialog
          walkthroughId={drawingVersions.walkthroughId}
          floorId={versionsFor.floorId}
          pageLabel={`Page ${versionsFor.index + 1}`}
          initialFile={versionsFor.file}
          onRevised={(version) => {
            reopenRailAfterReload(drawingVersions.walkthroughId, "sheets");
            drawingVersions.onRevised(version);
          }}
          onClose={closeVersions}
        />
      ) : null}
      {locationEditor && pageActions?.onSavePageLocation ? (
        <PageLocationDialog
          pageLabel={`Page ${locationEditor.index + 1}`}
          initial={pageActions.pageLocationFor?.(locationEditor.key) ?? null}
          onClose={closeLocationEditor}
          onSave={(values) =>
            pageActions.onSavePageLocation!(locationEditor.key, values)
          }
        />
      ) : null}
      {blankPicker && pageActions?.onInsertBlankPage ? (
        <BlankPageDialog
          onClose={closeBlankPicker}
          onAdd={(position, size) =>
            pageActions.onInsertBlankPage?.(blankPicker.key, position, size)
          }
        />
      ) : null}
      {templatePicker && pageActions?.canInsertTemplatePage ? (
        <TemplatePageDialog
          onClose={closeTemplatePicker}
          onPick={(paper) => void addTemplatePage(pageActions, templatePicker, paper)}
        />
      ) : null}
    </div>
  );
}
