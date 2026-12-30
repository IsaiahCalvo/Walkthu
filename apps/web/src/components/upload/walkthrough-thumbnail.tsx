"use client";

import {
  useContext,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type ReactNode,
  type Ref,
  type RefObject,
} from "react";
import {
  loadLiveThumbnail,
  onLiveThumbnailChanged,
  type LiveThumbnail,
} from "@/lib/device-cache/live-thumbnail-cache";
import { loadHomeThumb, storeHomeThumb } from "@/lib/device-cache/home-thumb-cache";
import { FloorPlanThumb, kindForId } from "./floor-plan-thumb";
import { RowPictureHeight, RowPictureMaxWidth } from "./row-picture-height";

type ThumbnailRotation = 0 | 90 | 180 | 270;

type Thumbnail = {
  format: string;
  signedUrl: string | null;
  originalFilename: string | null;
  width: number | null;
  height: number | null;
  rotation?: 90 | 180 | 270;
};

/**
 * Where the picture sits, as Survey's PdfPageThumb draws it (KAL-907):
 *  - row: 30px tall, as wide as the page's shape allows up to 46px;
 *  - preview: the Preview pane's full width at the page's shape, at most
 *    360px tall;
 *  - fill: fills the box it is put in (the grid's cards).
 */
export type ThumbnailVariant = "row" | "preview" | "fill";

export const ROW_PICTURE_HEIGHT = 30;
export const ROW_PICTURE_MAX_WIDTH = 46;

type Picture = { src: string; width: number; height: number };

// ---------------------------------------------------------------------------
// The rendered first pages of PDF plans, by document id (Survey's two tiers:
// memory for this visit, the device cache across reloads). One 1000px render
// is shared by the row and the Preview pane.

const pdfMemory = new Map<string, Picture & { stamp: string }>();
const MAX_MEMORY = 48;

function rememberPdf(id: string, picture: Picture & { stamp: string }) {
  pdfMemory.delete(id);
  pdfMemory.set(id, picture);
  while (pdfMemory.size > MAX_MEMORY) {
    const oldest = pdfMemory.keys().next().value;
    if (oldest === undefined) break;
    pdfMemory.delete(oldest);
  }
}

/** The file a picture was made from: its address without the signature. */
function stampOf(url: string) {
  const at = url.search(/[?#]/);
  return at === -1 ? url : url.slice(0, at);
}

// One render at a time, for the rows near the screen; the Preview pane's goes
// first. A request nobody wants any more by its turn is dropped.
type Job = {
  id: string;
  run: () => Promise<Picture | null>;
  wanted: number;
  priority: boolean;
  started: boolean;
  promise: Promise<Picture | null>;
  resolve: (picture: Picture | null) => void;
};
const jobs = new Map<string, Job>();
let rendering = false;
/** Bumped by the test reset, so a render from before it can't free the queue twice. */
let generation = 0;

function pump() {
  if (rendering) return;
  for (const job of [...jobs.values()]) {
    if (!job.started && job.wanted <= 0) {
      jobs.delete(job.id);
      job.resolve(null);
    }
  }
  const waiting = [...jobs.values()].filter((job) => !job.started);
  const next = waiting.find((job) => job.priority) ?? waiting[0];
  if (!next) return;
  rendering = true;
  next.started = true;
  const startedIn = generation;
  void next
    .run()
    .catch(() => null)
    .then((picture) => {
      if (jobs.get(next.id) === next) jobs.delete(next.id);
      next.resolve(picture);
      if (generation === startedIn) {
        rendering = false;
        pump();
      }
    });
}

function requestPdfRender(
  id: string,
  run: () => Promise<Picture | null>,
  priority: boolean,
): { promise: Promise<Picture | null>; release: () => void } {
  let job = jobs.get(id);
  if (!job) {
    let resolve!: (picture: Picture | null) => void;
    const promise = new Promise<Picture | null>((done) => {
      resolve = done;
    });
    job = { id, run, wanted: 0, priority, started: false, promise, resolve };
    jobs.set(id, job);
  }
  job.wanted += 1;
  if (priority) job.priority = true;
  const held = job;
  queueMicrotask(pump);
  let released = false;
  return {
    promise: held.promise,
    release: () => {
      if (released) return;
      released = true;
      held.wanted -= 1;
      queueMicrotask(pump);
    },
  };
}

/** Test hook: forget every picture, shape and queued render. */
export function resetWalkthroughThumbnailCacheForTests() {
  pdfMemory.clear();
  jobs.clear();
  rendering = false;
  generation += 1;
  aspectMemory.clear();
  aspectsRead = false;
}

// ---------------------------------------------------------------------------
// The page's shape, remembered on this device, so the box a picture lands in
// has its final size before the picture arrives (Survey's thumbnailAspects).

const ASPECT_KEY = "walkthru.home.thumb-aspect.v1";
const MAX_ASPECTS = 400;
const aspectMemory = new Map<string, number>();
let aspectsRead = false;
const aspectListeners = new Set<() => void>();

function readAspects() {
  if (aspectsRead || typeof window === "undefined") return;
  aspectsRead = true;
  try {
    const raw = window.localStorage.getItem(ASPECT_KEY);
    const parsed = raw ? (JSON.parse(raw) as Record<string, unknown>) : null;
    if (parsed && typeof parsed === "object") {
      for (const [id, value] of Object.entries(parsed)) {
        if (typeof value === "number" && value > 0 && Number.isFinite(value)) aspectMemory.set(id, value);
      }
    }
  } catch {
    // Storage blocked: shapes are remembered for this visit only.
  }
}

function rememberAspect(id: string, aspect: number) {
  if (!(aspect > 0) || !Number.isFinite(aspect) || typeof window === "undefined") return;
  readAspects();
  if (Math.abs((aspectMemory.get(id) ?? 0) - aspect) < 0.001) return;
  aspectMemory.delete(id);
  aspectMemory.set(id, aspect);
  while (aspectMemory.size > MAX_ASPECTS) {
    const oldest = aspectMemory.keys().next().value;
    if (oldest === undefined) break;
    aspectMemory.delete(oldest);
  }
  try {
    window.localStorage.setItem(ASPECT_KEY, JSON.stringify(Object.fromEntries(aspectMemory)));
  } catch {
    // Storage full or blocked.
  }
  for (const listener of aspectListeners) listener();
}

function subscribeAspects(listener: () => void) {
  aspectListeners.add(listener);
  return () => {
    aspectListeners.delete(listener);
  };
}

/** The remembered shape; null on the server and in the hydrating render. */
function useRememberedAspect(id: string): number | null {
  return useSyncExternalStore(
    subscribeAspects,
    () => {
      readAspects();
      return aspectMemory.get(id) ?? null;
    },
    () => null,
  );
}

// ---------------------------------------------------------------------------

function isQuarterTurn(rotation: ThumbnailRotation) {
  return rotation === 90 || rotation === 270;
}

/** Width over height as drawn, after the page's turn. */
function drawnAspect(width: number, height: number, rotation: ThumbnailRotation) {
  return isQuarterTurn(rotation) ? height / width : width / height;
}

/** US Letter portrait until a page's own shape is known, as Survey starts. */
const DEFAULT_ASPECT = 612 / 792;
/** A plan sheet laid flat (ARCH D, 36 x 24): the shape of a walkthrough
 * with no plan picture. */
export const SHEET_ASPECT = 3 / 2;

function rotatedImageStyle(rotation: ThumbnailRotation): CSSProperties | undefined {
  if (!rotation) return undefined;
  if (isQuarterTurn(rotation)) {
    return {
      position: "absolute",
      top: "50%",
      left: "50%",
      width: "100cqh",
      height: "100cqw",
      maxWidth: "none",
      maxHeight: "none",
      transform: `translate(-50%, -50%) rotate(${rotation}deg)`,
    };
  }
  return { transform: `rotate(${rotation}deg)` };
}

/**
 * The picture the viewer last made of this walkthrough on this device, with
 * nodes and markup. Null until loaded, so the server render still matches.
 */
function useLiveThumbnail(walkthroughId: string) {
  const [live, setLive] = useState<LiveThumbnail | null>(null);
  useEffect(() => {
    let cancelled = false;
    const load = () => {
      void loadLiveThumbnail(walkthroughId).then((next) => {
        if (!cancelled && next) setLive(next);
      });
    };
    load();
    const stop = onLiveThumbnailChanged((changedId) => {
      if (changedId === walkthroughId) load();
    });
    return () => {
      cancelled = true;
      stop();
    };
  }, [walkthroughId]);
  return live;
}

/** Scroll boxes found in this round of effects, by each box passed on the way. */
let foundScrollBoxes: Map<HTMLElement, HTMLElement | null> | null = null;

/** The box Home scrolls in. The 320px margin below only counts from the
 * observer's own root, so a list inside a scrolling box needs that box.
 *
 * Reading a style inside a row that is off the screen makes the browser work the
 * list out again, for every row that asks: with 900 files, Home's list took
 * 2 seconds more to come back after a search. So the rows of one draw share
 * one answer, and a row's own boxes, which never scroll, are not asked. */
function scrollBoxOf(node: HTMLElement): HTMLElement | null {
  if (!foundScrollBoxes) {
    foundScrollBoxes = new Map();
    queueMicrotask(() => {
      foundScrollBoxes = null;
    });
  }
  const passed: HTMLElement[] = [];
  let found: HTMLElement | null = null;
  const row = node.closest<HTMLElement>("[data-home-row]") ?? node;
  for (let box = row.parentElement; box && box !== document.body; box = box.parentElement) {
    const known = foundScrollBoxes.get(box);
    if (known !== undefined) {
      found = known;
      break;
    }
    passed.push(box);
    if (/auto|scroll/.test(getComputedStyle(box).overflowY)) {
      found = box;
      break;
    }
  }
  for (const box of passed) foundScrollBoxes.set(box, found);
  return found;
}

/** True while the box is near the screen (within 320px), when Survey's rows
 * start their render; always true where IntersectionObserver is missing.
 * With `stay`, it stays true from the first time. */
function useNearViewport(ref: RefObject<HTMLElement | null>, always: boolean, stay = false) {
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    if (always) return;
    const node = ref.current;
    if (!node || typeof IntersectionObserver === "undefined") {
      queueMicrotask(() => setSeen(true));
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        const near = Boolean(entries[entries.length - 1]?.isIntersecting);
        if (stay && !near) return;
        setSeen(near);
        if (stay) observer.disconnect();
      },
      { root: scrollBoxOf(node), rootMargin: "320px 0px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [ref, always, stay]);
  return always || seen;
}

export function WalkthroughThumbnail({
  walkthroughId,
  thumbnail,
  variant = "fill",
  priority = false,
}: {
  walkthroughId: string;
  thumbnail?: Thumbnail;
  variant?: ThumbnailVariant;
  /** The Preview pane's picture: its render goes ahead of the rows'. */
  priority?: boolean;
}) {
  const live = useLiveThumbnail(walkthroughId);
  const serverRotation = thumbnail?.rotation;
  const usableLive =
    live && (!serverRotation || live.rotation !== undefined) ? live : null;
  if (usableLive) {
    return (
      <Frame variant={variant} aspect={usableLive.width / usableLive.height} loaded>
        {/* Data URL made on this device by the viewer. */}
        <img
          data-live-thumbnail="true"
          data-thumbnail-rotation={usableLive.rotation || undefined}
          src={usableLive.src}
          alt=""
          className={IMAGE_CLASS[variant]}
          draggable={false}
        />
      </Frame>
    );
  }
  return (
    <ServerThumbnail
      walkthroughId={walkthroughId}
      thumbnail={thumbnail}
      variant={variant}
      priority={priority}
    />
  );
}

const IMAGE_CLASS: Record<ThumbnailVariant, string> = {
  row: "block h-full w-full object-contain",
  preview:
    "block h-auto max-h-full w-auto max-w-full rounded-[2px] border border-[var(--rule)] object-contain",
  fill: "block h-auto max-h-full w-auto max-w-full rounded-[2px] border border-[var(--rule)] bg-white object-contain",
};

/**
 * The box a picture lands in, at the page's shape from the first paint, so
 * nothing moves when the picture arrives.
 */
function Frame({
  variant,
  aspect,
  loaded,
  blank = false,
  rotation = 0,
  hostRef,
  children,
}: {
  variant: ThumbnailVariant;
  /** Width over height, as drawn. */
  aspect: number;
  loaded: boolean;
  /** No picture to draw: a plain white page, as Survey's stand-in sheet
   * (KAL-907 round 3), never a dark box round a line drawing. */
  blank?: boolean;
  rotation?: ThumbnailRotation;
  hostRef?: Ref<HTMLDivElement>;
  children?: ReactNode;
}) {
  const turnBox: CSSProperties = isQuarterTurn(rotation) ? { containerType: "size" } : {};
  const rowHeight = useContext(RowPictureHeight);
  const rowMaxWidth = useContext(RowPictureMaxWidth);
  if (variant === "row") {
    // Survey's row picture: 30px tall at the page's shape, at most 46px wide
    // (the list size's height, and that plus 16px); a wide sheet shrinks to
    // keep its shape.
    const width = Math.min(rowMaxWidth ?? rowHeight + 16, rowHeight * aspect);
    return (
      <div
        ref={hostRef}
        data-thumbnail-frame="row"
        data-loaded={loaded ? "true" : undefined}
        data-blank={blank ? "true" : undefined}
        // Survey's PdfPageThumb row box: a 1px line and 2px corners round
        // the page, which fits inside it (object-fit: contain) on the panel
        // (--surface-1); loading, raised-1 with the same line (round 5,
        // W37). No picture: Survey's stand-in sheet (.home-row-sheet).
        className={`relative flex flex-none items-center justify-center overflow-hidden rounded-[2px] border border-[var(--border)]${blank ? " home-row-sheet" : ""}`}
        style={{
          width: Math.round(width),
          height: Math.round(width / aspect),
          ...(blank ? {} : { background: loaded ? "var(--surface-1)" : "var(--surface-2)" }),
          ...turnBox,
        }}
      >
        {children}
      </div>
    );
  }
  if (variant === "preview") {
    // The page at its own shape across the pane, at most 360px tall; on a
    // short pane the picture shrinks inside, keeping its shape.
    return (
      <div className="flex max-h-[360px] min-h-0 shrink flex-col" data-thumbnail-frame="preview">
        <div
          ref={hostRef}
          data-loaded={loaded ? "true" : undefined}
          data-blank={blank ? "true" : undefined}
          // Survey's frame: the page itself, a 1px line and 2px corners, no
          // backdrop; while it loads, a raised-1 box with the same line.
          className={`relative flex min-h-0 w-full shrink items-center justify-center ${
            loaded ? "" : blank
              ? "overflow-hidden rounded-[2px] border border-[var(--rule)] bg-white"
              : "rounded-[2px] border border-[var(--rule)] bg-[var(--surface-2)]"
          }`}
          style={{ aspectRatio: `${aspect} / 1`, ...turnBox }}
        >
          {children}
        </div>
      </div>
    );
  }
  return (
    <div
      ref={hostRef}
      data-thumbnail-frame="fill"
      data-loaded={loaded ? "true" : undefined}
      // Survey's tile picture (homeLibrary.css, PdfPageThumb, round 5 W49):
      // a dark area with the page at its own shape in the middle, a 1px
      // line and 2px corners, never white edge to edge.
      className="relative flex h-full w-full items-center justify-center overflow-hidden p-2"
      style={{ background: "var(--surface-1)", ...turnBox }}
    >
      {blank ? (
        <div className="relative flex h-full max-w-full items-center justify-center overflow-hidden rounded-[2px] border border-[var(--rule)] bg-white" style={{ aspectRatio: `${aspect} / 1` }}>
          {children}
        </div>
      ) : children}
    </div>
  );
}

function ServerThumbnail({
  walkthroughId,
  thumbnail,
  variant,
  priority,
}: {
  walkthroughId: string;
  thumbnail?: Thumbnail;
  variant: ThumbnailVariant;
  priority: boolean;
}) {
  const format = thumbnail?.format?.toLowerCase() ?? "";
  const url = thumbnail?.signedUrl ?? null;
  const rotation: ThumbnailRotation = thumbnail?.rotation ?? 0;
  const known =
    thumbnail?.width && thumbnail.height && thumbnail.width > 0 && thumbnail.height > 0
      ? drawnAspect(thumbnail.width, thumbnail.height, rotation)
      : null;

  if (url && format === "pdf") {
    return (
      <PdfThumbnail
        walkthroughId={walkthroughId}
        url={url}
        knownAspect={known}
        rotation={rotation}
        variant={variant}
        priority={priority}
      />
    );
  }

  if (url && ["png", "jpeg", "jpg", "webp"].includes(format)) {
    return (
      <ImageThumbnail
        walkthroughId={walkthroughId}
        url={url}
        knownAspect={known}
        rotation={rotation}
        variant={variant}
        priority={priority}
      />
    );
  }

  // No plan picture: a plan sheet's shape (landscape, 3:2), so the row's
  // box is Survey's thumbnail box (45 x 30 in the medium list), not a
  // portrait sliver beside the name.
  return (
    <Frame variant={variant} aspect={variant === "fill" ? 4 / 3 : SHEET_ASPECT} loaded={false} blank>
      <NoPicture variant={variant} walkthroughId={walkthroughId} />
    </Frame>
  );
}

/** What stands in for a picture that isn't there or didn't load. */
function NoPicture({ variant, walkthroughId }: { variant: ThumbnailVariant; walkthroughId: string }) {
  if (variant === "row") return null;
  return (
    <span className="flex h-full w-full items-center justify-center" style={{ color: "rgba(20, 20, 20, 0.28)" }}>
      <FloorPlanThumb kind={kindForId(walkthroughId)} className="h-[82%] w-[72%]" />
    </span>
  );
}

function PdfThumbnail({
  walkthroughId,
  url,
  knownAspect,
  rotation,
  variant,
  priority,
}: {
  walkthroughId: string;
  url: string;
  knownAspect: number | null;
  rotation: ThumbnailRotation;
  variant: ThumbnailVariant;
  priority: boolean;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const stamp = stampOf(url);
  // Match the server render first, then show the kept picture.
  const [picture, setPicture] = useState<Picture | null>(null);
  // The file whose picture could not be drawn (no connection, a lost file).
  const [failedStamp, setFailedStamp] = useState<string | null>(null);
  const near = useNearViewport(hostRef, priority);
  const remembered = useRememberedAspect(walkthroughId);

  useEffect(() => {
    let cancelled = false;
    let release: (() => void) | null = null;
    const show = (next: Picture) => {
      if (!cancelled) setPicture({ src: next.src, width: next.width, height: next.height });
    };

    queueMicrotask(() => {
      if (cancelled) return;
      const inMemory = pdfMemory.get(walkthroughId);
      if (inMemory && inMemory.stamp === stamp) {
        show(inMemory);
        return;
      }
      if (!near) return;
      void (async () => {
        const kept = await loadHomeThumb(walkthroughId);
        if (cancelled) return;
        if (kept && kept.stamp === stamp) {
          rememberPdf(walkthroughId, kept);
          show(kept);
          return;
        }
        // A picture of an older file stays up until the new one is drawn.
        if (kept) show(kept);
        const request = requestPdfRender(
          walkthroughId,
          async () => {
            const { renderPdfThumbnail } = await import("./pdf-thumbnail-renderer");
            const rendered = await renderPdfThumbnail(url, () => {});
            if (!rendered) return null;
            const made = { src: rendered.dataUrl, width: rendered.width, height: rendered.height };
            rememberPdf(walkthroughId, { ...made, stamp });
            rememberAspect(walkthroughId, drawnAspect(made.width, made.height, rotation));
            void storeHomeThumb(walkthroughId, { ...made, stamp });
            return made;
          },
          priority,
        );
        release = request.release;
        if (cancelled) {
          request.release();
          return;
        }
        const made = await request.promise;
        if (made) show(made);
        else if (!cancelled && !kept) setFailedStamp(stamp);
      })();
    });

    return () => {
      cancelled = true;
      release?.();
    };
  }, [walkthroughId, stamp, url, near, priority, rotation]);

  const aspect = picture
    ? drawnAspect(picture.width, picture.height, rotation)
    : knownAspect ?? remembered ?? DEFAULT_ASPECT;
  if (!picture && failedStamp === stamp) {
    return (
      <Frame variant={variant} aspect={aspect} loaded={false} blank hostRef={hostRef}>
        <NoPicture variant={variant} walkthroughId={walkthroughId} />
      </Frame>
    );
  }
  return (
    <Frame variant={variant} aspect={aspect} loaded={Boolean(picture)} rotation={rotation} hostRef={hostRef}>
      {picture ? (
        // Made on this device from the plan's first page.
        <img
          src={picture.src}
          alt=""
          data-thumbnail-rotation={rotation || undefined}
          className={isQuarterTurn(rotation) ? "object-contain" : IMAGE_CLASS[variant]}
          style={rotatedImageStyle(rotation)}
          draggable={false}
        />
      ) : null}
    </Frame>
  );
}

function ImageThumbnail({
  walkthroughId,
  url,
  knownAspect,
  rotation,
  variant,
  priority,
}: {
  walkthroughId: string;
  url: string;
  knownAspect: number | null;
  rotation: ThumbnailRotation;
  variant: ThumbnailVariant;
  priority: boolean;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const near = useNearViewport(hostRef, priority, true);
  const remembered = useRememberedAspect(walkthroughId);
  const [natural, setNatural] = useState<number | null>(null);
  const [loaded, setLoaded] = useState(false);
  // The address that would not load (no connection, or it has expired).
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const aspect = knownAspect ?? natural ?? remembered ?? DEFAULT_ASPECT;
  if (failedUrl === url) {
    return (
      <Frame variant={variant} aspect={aspect} loaded={false} blank hostRef={hostRef}>
        <NoPicture variant={variant} walkthroughId={walkthroughId} />
      </Frame>
    );
  }
  return (
    <Frame variant={variant} aspect={aspect} loaded={loaded} rotation={rotation} hostRef={hostRef}>
      {/* Raw <img> is intentional: these are short-lived Supabase signed URLs.
          next/image can cache a URL after the storage signature expires. */}
      <img
        // Each picture is one database check. loading="lazy" alone let Chrome
        // fetch 47 of Home's 50 at once, since it counts far past the screen
        // (KAL-982), so the address waits until the row is near.
        src={near ? url : undefined}
        alt=""
        data-thumbnail-rotation={rotation || undefined}
        // Home lists 50 walks; only the cards on screen should fetch at
        // first, and not ahead of the app's own code (#853).
        loading="lazy"
        decoding="async"
        className={isQuarterTurn(rotation) ? "object-contain" : IMAGE_CLASS[variant]}
        style={rotatedImageStyle(rotation)}
        draggable={false}
        onError={() => setFailedUrl(url)}
        onLoad={(event) => {
          const img = event.currentTarget;
          setLoaded(true);
          if (img.naturalWidth > 0 && img.naturalHeight > 0) {
            const shape = drawnAspect(img.naturalWidth, img.naturalHeight, rotation);
            if (knownAspect === null) setNatural(shape);
            rememberAspect(walkthroughId, shape);
          }
        }}
      />
    </Frame>
  );
}
