"use client";

import { usePhoneBackLayer } from "@/lib/back-layer";
import { useLightPopover } from "@/lib/dismiss-rules";
import { useExitCopyRef } from "@/lib/exit-copy";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { BlankPageDialog } from "./blank-page-dialog";
import { DRAWING_FILE_ACCEPT, DrawingVersionsDialog } from "./drawing-versions-dialog";
import { uploadFloorPlanToWalkthrough } from "@/lib/upload-flow";
import type { AnnotationRecord } from "@/lib/walkthroughs";
import {
  PageLocationDialog,
  type PageLocationValues,
} from "./page-location-dialog";
import { RailIcon, type RailIconName } from "./floor-rail-icons";
import { useTooltip } from "@/vendor/survey-viewer/src/components/Tooltip";
import { placeAnchoredMenu } from "@/vendor/survey-viewer/src/utils/floatingUiGeometry.js";
import type { SheetEntry } from "./floor-rail-model";
import { SheetMarks, useSheetMarks } from "./floor-rail-sheet-marks";
import { PT_PER_PAGE_PX } from "./markup-units";
import type { PageSizePt } from "./stroke-layer/measure-tool";
import { useTouchLongPress, type LongPress } from "./touch-long-press";
import { useDragCursor, useReorderGlide } from "@/lib/drag-motion";
import { reopenRailAfterReload } from "./viewer-session";
import { PaperSweep } from "@/components/skeleton/skeleton";
import { railPageShape, useRailPageShapes } from "./rail-page-shapes";
import { usePhoneWidth } from "./use-phone-width";
import "./phone-pages.css";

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
  // Walkthru #977: the page's own shape from the viewer's PDF geometry comes
  // before its picture, so the box never changes shape when the picture lands.
  const fileShape =
    entry.assetFormat === "pdf"
      ? railPageShape(shapes, entry.floorId, entry.sourcePageIndex ?? entry.pageIndex)
      : undefined;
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
  const imageSrc = entry.blank
    ? undefined
    : entry.assetFormat === "pdf"
      ? thumbnail?.src
      : (entry.signedUrl ?? undefined);

  return (
    <div
      ref={ref}
      className="relative w-full overflow-hidden rounded-[2px] bg-white"
      style={{ paddingBottom: `${ratio * 100}%` }}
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
          <div data-blank-thumbnail className="absolute inset-0" />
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
  ) => void;
  /** Turns a page a quarter clockwise (1) or anticlockwise (-1). */
  onRotatePage?: (key: string, direction: 1 | -1) => void;
  /** Adds a copy of a page, with its nodes and marks, right after it. */
  onCopyPage?: (key: string) => void;
  /** Cut, copy and paste a whole page, from the page's own menu. */
  clipboard?: {
    canPaste: (targetKey: string) => boolean;
    onCut: (key: string) => void;
    onCopy: (key: string) => void;
    onPaste: (targetKey: string, position: "before" | "after") => void;
  };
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
  /** Pages shown now; a walkthrough keeps at least one. */
  visibleCount?: number;
  pending?: boolean;
  error?: string | null;
  onDismissError?: () => void;
};

/**
 * Where a page dragged to `index` of `order` lands, said as the move the
 * page actions take: after the page before it, or before the next one.
 */
export function dropTarget(
  order: string[],
  key: string,
): { targetKey: string; position: "before" | "after" } | null {
  const index = order.indexOf(key);
  if (index < 0 || order.length < 2) return null;
  if (index > 0) return { targetKey: order[index - 1]!, position: "after" };
  return { targetKey: order[1]!, position: "before" };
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

/** `order` with `key` moved before or after `overKey`. */
export function previewMove(
  order: string[],
  key: string,
  overKey: string,
  position: "before" | "after",
): string[] {
  const rest = order.filter((k) => k !== key);
  const at = rest.indexOf(overKey);
  if (at < 0) return order;
  rest.splice(position === "after" ? at + 1 : at, 0, key);
  return rest;
}

// A 1x1 clear picture for the browser's drag image: the page itself lifts
// and moves in the list, so the see-through copy the browser draws by
// default is hidden (suite rules, Drag and drop).
let clearDragImage: HTMLImageElement | null = null;
function hideBrowserDragImage(dataTransfer: DataTransfer) {
  if (typeof Image === "undefined" || typeof dataTransfer.setDragImage !== "function") return;
  if (!clearDragImage) {
    clearDragImage = new Image();
    clearDragImage.src =
      "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
  }
  dataTransfer.setDragImage(clearDragImage, 0, 0);
}
/** `touch`: a finger or pen opened it, so its rows are finger-sized. */
type MenuState = {
  key: string;
  x: number;
  y: number;
  touch?: boolean;
  /** The "…" button it was opened from; absent for a right-click or a hold. */
  button?: HTMLElement;
};

// What a new plan upload takes (the same as Home's and the empty walk's).
const PLAN_FILE_ACCEPT =
  "application/pdf,image/png,image/jpeg,image/heic,image/heif,.vsdx,.pdf,.png,.jpg,.jpeg,.heic";

function SheetPageMenu({
  menu,
  index,
  count,
  disabled,
  onMoveUp,
  onMoveDown,
  onRotate,
  onInsertBlank,
  onCopy,
  onEditLocation,
  onUploadVersion,
  onShowVersions,
  onAddPlanFile,
  onDelete,
  onClose,
}: {
  menu: MenuState;
  index: number;
  count: number;
  disabled: boolean;
  onMoveUp: () => void;
  onMoveDown: () => void;
  /** Absent when the page cannot turn. */
  onRotate?: (direction: 1 | -1) => void;
  /** Absent when blank pages cannot be added here. "pick" opens the size picker. */
  onInsertBlank?: (position: "before" | "after" | "pick") => void;
  /** Absent when the page cannot be copied. */
  onCopy?: () => void;
  /** Absent unless the `suite` flag is on. */
  onEditLocation?: () => void;
  /** Absent when drawing versions are off. */
  onUploadVersion?: () => void;
  onShowVersions?: () => void;
  /** Adds another plan file to the walk as new pages. Absent with versions off. */
  onAddPlanFile?: () => void;
  onDelete: () => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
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
  }, []);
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
        bounds: { left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight },
      });
      el.style.left = `${spot.left}px`;
      el.style.top = `${spot.top}px`;
      el.style.maxHeight = spot.maxHeight == null ? "" : `${spot.maxHeight}px`;
    };
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [menu]);
  // Survey's menu row (13px words, 10px inset, 28px rows); finger-sized on touch.
  const item = `menu-row flex w-full items-center whitespace-nowrap rounded text-left disabled:cursor-not-allowed disabled:text-[var(--disabled-ink)] ${
    menu.touch ? "min-h-[44px] text-[14px]" : "h-7"
  }`;
  const divider = <div className="my-1 h-px bg-[var(--border-1)]" />;
  const row = (
    icon: RailIconName,
    label: string,
    onClick: () => void,
    off = false,
    danger = false,
  ) => (
    <button
      type="button"
      role="menuitem"
      className={`${item} ${danger ? "text-[var(--danger-text)]" : "text-[var(--text-primary)]"}`}
      disabled={disabled || off}
      onClick={onClick}
    >
      <RailIcon name={icon} size={14} color={danger ? "var(--destructive)" : "var(--text-muted)"} />
      {label}
    </button>
  );
  return createPortal(
    <div
      ref={exitRef}
      role="menu"
      aria-label={`Page ${index + 1}`}
      data-sheet-page-menu
      className="fixed z-[1200] overflow-y-auto rounded-md border border-[var(--float-hairline)] bg-[var(--bg-elev-1)] p-1 shadow-[var(--shadow-popover)]"
      data-touch-menu={menu.touch ? "" : undefined}
      style={{ left: menu.x, top: menu.y, minWidth: menu.touch ? 232 : 180, fontFamily: FONT_FAMILY }}
    >
      <div className="px-2.5 pb-[2px] pt-1 text-[11px] font-semibold leading-[14px] text-[var(--text-muted)]">
        Page {index + 1}
      </div>
      {/* Survey's rows, words and order (sidebar/pageMenuItems.js); the plan
          file and location rows are Walkthru's own. */}
      {row("chevronUp", "Move up", onMoveUp, index === 0)}
      {row("chevronDown", "Move down", onMoveDown, index >= count - 1)}
      {onCopy ? (
        <>
          {divider}
          {row("duplicate", "Duplicate", onCopy)}
        </>
      ) : null}
      {onInsertBlank ? (
        <>
          {divider}
          {row("plus", "Blank page above", () => onInsertBlank("before"))}
          {row("plus", "Blank page below", () => onInsertBlank("after"))}
          {row("plus", "Blank page, pick size…", () => onInsertBlank("pick"))}
        </>
      ) : null}
      {onRotate ? (
        <>
          {divider}
          {row("rotateLeft", "Rotate left", () => onRotate(-1))}
          {row("rotateRight", "Rotate right", () => onRotate(1))}
        </>
      ) : null}
      {onUploadVersion || onShowVersions || onAddPlanFile ? (
        <>
          {divider}
          {onUploadVersion ? row("plus", "Upload new version…", onUploadVersion) : null}
          {onShowVersions ? row("copy", "Drawing versions…", onShowVersions) : null}
          {onAddPlanFile ? row("plus", "Add plan file…", onAddPlanFile) : null}
        </>
      ) : null}
      {onEditLocation ? (
        <>
          {divider}
          {row("edit", "Building, Wing, Floor…", onEditLocation)}
        </>
      ) : null}
      {divider}
      {/* A walkthrough keeps at least one page. */}
      {row("trash", "Delete", onDelete, count <= 1, true)}
    </div>,
    document.body,
  );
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
  const [dragKey, setDragKey] = useState<string | null>(null);
  useDragCursor(dragKey !== null);
  // While a page is held, the order the list shows: the held page sits in
  // the gap it would land in and the pages it passed slide aside. After a
  // drop it holds until the saved order arrives, so nothing jumps back.
  const [preview, setPreview] = useState<{ keys: string[]; base: string } | null>(null);
  const [heldAfterDrop, setHeldAfterDrop] = useState(false);
  const listRef = useRef<HTMLDivElement | null>(null);
  const shapes = useRailPageShapes();
  const { marksOf, pageSizes } = useSheetMarks(walkthroughId, isActive);
  // A preview belongs to the order and error it was made from. Once the
  // saved order arrives, or the save fails, it no longer applies.
  const previewBase = `${entries.map((entry) => entry.key).join(" ")}|${pageActions?.error ?? ""}`;
  const previewKeys = preview && preview.base === previewBase ? preview.keys : null;
  const setPreviewKeys = (keys: string[] | null) =>
    setPreview(keys ? { keys, base: previewBase } : null);
  const [menu, setMenu] = useState<MenuState | null>(null);
  const closeMenu = useCallback(() => setMenu(null), []);
  const [blankPicker, setBlankPicker] = useState<{ key: string; index: number } | null>(null);
  const closeBlankPicker = useCallback(() => setBlankPicker(null), []);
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
      const result = await uploadFloorPlanToWalkthrough({
        walkthroughId: versions.walkthroughId,
        floorName: file.name.replace(/\.[^.]+$/, "").slice(0, 80) || `Plan ${fileCount + 1}`,
        levelIndex: fileCount,
        file,
        onProgress: () => {},
      });
      if (!result.ok) {
        setPlanUpload({ state: "failed", reason: result.reason });
        return;
      }
      setPlanUpload(null);
      reopenRailAfterReload(versions.walkthroughId, "sheets");
      versions.onRevised(0);
    },
    [entries, pageActions?.drawingVersions],
  );
  // iPad Safari sends no contextmenu for a held finger: a still hold on a
  // card opens its page menu, like Survey.
  const pressedKeyRef = useRef<string | null>(null);
  const longPress = useTouchLongPress(
    useCallback((press: LongPress) => {
      const key = pressedKeyRef.current;
      if (key) setMenu({ key, x: press.x, y: press.y, touch: true });
    }, []),
  );
  const busy = Boolean(pageActions?.pending);
  const menuIndex = menu ? entries.findIndex((entry) => entry.key === menu.key) : -1;
  const activeIndex = entries.findIndex((entry) => entry.key === activePageKey);
  const addAfterKey = entries[activeIndex >= 0 ? activeIndex : entries.length - 1]?.key ?? null;

  // dragend: a drop in the list was handled by dropHere; anything else
  // (Escape, or let go outside) is a cancel, and the page glides back.
  const endDrag = (dropped: boolean) => {
    setDragKey(null);
    if (!dropped) setPreview(null);
  };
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
  useReorderGlide(listRef, shownEntries.map((entry) => entry.key).join(" "));

  const dropHere = () => {
    const source = dragKey;
    const order = previewKeys;
    setDragKey(null);
    if (!source || !order || !pageActions) {
      setPreviewKeys(null);
      return;
    }
    const before = entries.map((entry) => entry.key);
    if (order.join(" ") === before.join(" ")) {
      setPreviewKeys(null);
      return;
    }
    const target = dropTarget(order, source);
    if (!target) {
      setPreviewKeys(null);
      return;
    }
    setHeldAfterDrop(true);
    pageActions.onMovePage(source, target.targetKey, target.position);
  };

  return (
    <div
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
        <div data-testid="phone-pages-counter" className="phone-pages-counter">
          <span>{activeIndex >= 0 ? activeIndex + 1 : 1}</span>
          <strong>/ {entries.length} {entries.length === 1 ? "page" : "pages"}</strong>
        </div>
      ) : null}
      <div
        ref={listRef}
        data-testid="sheets-list"
        data-phone-pages={isPhone ? "" : undefined}
        className="flex flex-1 flex-col gap-1 overflow-y-auto p-[6px] app-scrollbar"
        onDragOver={(event) => {
          if (!dragKey) return;
          // Anywhere in the list takes the drop, the gaps included.
          event.preventDefault();
          event.dataTransfer.dropEffect = "move";
        }}
        onDrop={(event) => {
          if (!dragKey) return;
          event.preventDefault();
          dropHere();
        }}
      >
        {shownEntries.map((entry) => {
          const isSelected = entry.key === activePageKey;
          const thumbnail =
            editedThumbnails?.[entry.key] ??
            thumbnails[entry.key] ??
            (entry.sourcePageIndex !== undefined
              ? thumbnails[`${entry.floorId}:${entry.sourcePageIndex}`]
              : undefined);
          const ratio = sheetRatio(entry, thumbnail, shapes);
          const card = (
            <button
              key={pageActions ? undefined : entry.key}
              type="button"
              draggable
              data-sheet-key={entry.key}
              onClick={() => {
                // The lift that ends a long press is not a tap.
                if (longPress.consumeClick()) return;
                onJump(entry.floorId, entry.pageIndex);
              }}
              onPointerDown={
                pageActions
                  ? (event) => {
                      pressedKeyRef.current = entry.key;
                      longPress.onPointerDown(event);
                    }
                  : undefined
              }
              onContextMenu={
                pageActions
                  ? (event) => {
                      event.preventDefault();
                      longPress.cancelForNativeMenu();
                      const pointerType = (event.nativeEvent as PointerEvent).pointerType;
                      setMenu({
                        key: entry.key,
                        x: event.clientX,
                        y: event.clientY,
                        touch: pointerType === "touch" || pointerType === "pen",
                      });
                    }
                  : undefined
              }
              onDragStart={
                pageActions
                  ? (event) => {
                      // A held finger can also start a drag on iPad; once the
                      // hold opened the menu, it does not.
                      if (busy || menu) {
                        event.preventDefault();
                        return;
                      }
                      event.dataTransfer.effectAllowed = "move";
                      event.dataTransfer.setData("text/plain", entry.key);
                      hideBrowserDragImage(event.dataTransfer);
                      setHeldAfterDrop(false);
                      setDragKey(entry.key);
                      setPreviewKeys(entries.map((item) => item.key));
                    }
                  : undefined
              }
              onDragEnd={
                pageActions
                  ? (event) => endDrag(event.dataTransfer?.dropEffect === "move")
                  : undefined
              }
              data-drag-lifted={dragKey === entry.key ? "" : undefined}
              data-page-card=""
              aria-current={isSelected ? "page" : undefined}
              // Survey's page card: a 200px page centred in the panel, a coral
              // frame on the open one, a hairline on the rest (a white page
              // on a white panel needs an edge in light mode).
              className="relative flex w-full cursor-grab justify-center rounded-[4px] p-[5px] text-left active:cursor-grabbing group-hover:bg-[var(--bg-elev-2)]"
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
                  boxShadow: isSelected ? undefined : "0 0 0 1px var(--border-1)",
                  outline: isSelected ? `2px solid ${RAIL_ACCENT}` : undefined,
                  outlineOffset: isSelected ? 1 : undefined,
                }}
              >
              <span data-drag-keep-fill className="absolute right-[6px] top-[6px] z-[1] flex h-5 w-5 items-center justify-center rounded-full bg-[var(--bg-elev-3)] text-[10px] font-semibold text-[var(--text-primary)] shadow-[0_1px_2px_rgba(0,0,0,0.3)]">
                {entry.sheetNumber}
              </span>
              <SheetThumbnail
                entry={entry}
                thumbnail={thumbnail}
                ratio={ratio}
                marks={marksOf(entry.key)}
                paperSize={pageSizes.get(entry.key)}
                onVisible={onThumbnailVisible}
                loadPaperSize={loadPaperSize}
              />
              </span>
            </button>
          );
          if (!pageActions) return card;
          return (
            <div
              key={entry.key}
              data-sheet-card={entry.key}
              data-glide-key={entry.key}
              className="group relative"
              onDragOver={(event) => {
                if (!dragKey || dragKey === entry.key || !previewKeys) return;
                // A page still gliding is drawn short of its slot; moving on
                // it would move straight back.
                if (
                  event.currentTarget
                    .getAnimations?.()
                    .some((glide) => glide.playState === "running")
                )
                  return;
                const rect = event.currentTarget.getBoundingClientRect();
                const position =
                  event.clientY < rect.top + rect.height / 2 ? "before" : "after";
                const next = previewMove(previewKeys, dragKey, entry.key, position);
                if (next.join(" ") !== previewKeys.join(" ")) setPreviewKeys(next);
              }}
            >
              {card}
              {/* The page picture's own box again, over the card, so the button
                  keeps to the picture's corner whatever the page's shape. */}
              <div data-page-more-box="" className="pointer-events-none absolute inset-[5px] z-[2] flex items-center justify-center">
                <div className="relative shrink-0" style={{ width: pictureWidth(ratio), aspectRatio: `${1 / ratio}` }}>
                  <button
                    type="button"
                    aria-label={`Page ${entry.sheetNumber} actions`}
                    {...tip(`Page ${entry.sheetNumber} actions`, "below")}
                    aria-haspopup="menu"
                    data-page-more=""
                    // Survey's round page button (PagesPanel.jsx .pages-panel-more) sits in
                    // the page's own corner and always shows: a 20px dot on a 32px button
                    // at a desk, a 28px dot on a 44px button on a phone (#684).
                    className="group/more pointer-events-auto absolute bottom-0 right-0 z-[2] grid h-8 w-8 place-items-center text-[var(--text-secondary)] hover:bg-transparent active:bg-transparent hover:text-[var(--text-primary)] data-[open=true]:text-[var(--text-primary)] phone:h-11 phone:w-11 phone:text-[var(--text-primary)] pointer-coarse:h-11 pointer-coarse:w-11"
                    data-open={menu?.key === entry.key}
                    onClick={(event) => {
                      const button = event.currentTarget;
                      const rect = button.getBoundingClientRect();
                      setMenu((current) =>
                        current?.key === entry.key
                          ? null
                          : { key: entry.key, x: rect.left, y: rect.bottom, button },
                      );
                    }}
                  >
                    <span className="grid h-5 w-5 place-items-center rounded-full bg-[color-mix(in_srgb,var(--bg-elev-3)_82%,transparent)] shadow-[0_0_0_1px_var(--border-1)] transition-[background-color,box-shadow] duration-[var(--motion-state,150ms)] ease-[cubic-bezier(0.33,1,0.68,1)] group-hover/more:bg-[var(--bg-elev-3)] group-hover/more:shadow-[0_0_0_1px_var(--edge),0_1px_2px_rgba(0,0,0,0.3)] group-active/more:bg-[var(--pressed-2)] group-active/more:duration-0 group-focus-visible/more:shadow-[0_0_0_2px_var(--focus)] group-data-[open=true]/more:bg-[var(--bg-elev-3)] phone:h-7 phone:w-7 phone:bg-[var(--bg-elev-3)] pointer-coarse:h-7 pointer-coarse:w-7 motion-reduce:transition-none">
                      <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden fill="currentColor">
                        <circle cx="5" cy="12" r="1.6" />
                        <circle cx="12" cy="12" r="1.6" />
                        <circle cx="19" cy="12" r="1.6" />
                      </svg>
                    </span>
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
      {isPhone && pageActions?.onInsertBlankPage && addAfterKey ? (
        // Survey's phone page bar (PagesPanel.jsx .mobile-pages-actions): Add
        // puts a blank page of the open page's size after it. Walkthru has
        // no page clipboard or multi-page select, so Paste and Select are
        // not offered here.
        <div role="toolbar" aria-label="Page actions" className="phone-pages-actions">
          <button
            type="button"
            disabled={busy}
            onClick={() => pageActions.onInsertBlankPage?.(addAfterKey, "after")}
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <path d="M12 5v14M5 12h14" />
            </svg>
            <span>Add</span>
          </button>
        </div>
      ) : null}
      {pageActions && menu && menuIndex >= 0 ? (
        <SheetPageMenu
          menu={menu}
          index={menuIndex}
          count={entries.length}
          disabled={busy}
          onClose={closeMenu}
          onMoveUp={() => {
            closeMenu();
            const target = entries[menuIndex - 1];
            if (target) pageActions.onMovePage(menu.key, target.key, "before");
          }}
          onMoveDown={() => {
            closeMenu();
            const target = entries[menuIndex + 1];
            if (target) pageActions.onMovePage(menu.key, target.key, "after");
          }}
          onRotate={
            pageActions.onRotatePage && entries[menuIndex]?.assetFormat === "pdf"
              ? (direction) => {
                  closeMenu();
                  pageActions.onRotatePage?.(menu.key, direction);
                }
              : undefined
          }
          onInsertBlank={
            pageActions.onInsertBlankPage && entries[menuIndex]?.assetFormat === "pdf"
              ? (position) => {
                  closeMenu();
                  if (position === "pick") setBlankPicker({ key: menu.key, index: menuIndex });
                  else pageActions.onInsertBlankPage?.(menu.key, position);
                }
              : undefined
          }
          onCopy={
            pageActions.onCopyPage && entries[menuIndex]?.assetFormat === "pdf"
              ? () => {
                  closeMenu();
                  pageActions.onCopyPage?.(menu.key);
                }
              : undefined
          }
          onEditLocation={
            pageActions.onSavePageLocation
              ? () => {
                  closeMenu();
                  setLocationEditor({ key: menu.key, index: menuIndex });
                }
              : undefined
          }
          onUploadVersion={
            pageActions.drawingVersions && entries[menuIndex]
              ? () => {
                  closeMenu();
                  versionTargetRef.current = {
                    floorId: entries[menuIndex].floorId,
                    index: menuIndex,
                  };
                  versionInputRef.current?.click();
                }
              : undefined
          }
          onShowVersions={
            pageActions.drawingVersions && entries[menuIndex]
              ? () => {
                  closeMenu();
                  setVersionsFor({ floorId: entries[menuIndex].floorId, index: menuIndex, file: null });
                }
              : undefined
          }
          onAddPlanFile={
            pageActions.drawingVersions && planUpload?.state !== "uploading"
              ? () => {
                  closeMenu();
                  planFileInputRef.current?.click();
                }
              : undefined
          }
          onDelete={() => {
            closeMenu();
            pageActions.onDeletePages([menu.key]);
          }}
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
          pageLabel={`Page ${blankPicker.index + 1}`}
          onClose={closeBlankPicker}
          onAdd={(position, size) =>
            pageActions.onInsertBlankPage?.(blankPicker.key, position, size)
          }
        />
      ) : null}
    </div>
  );
}
