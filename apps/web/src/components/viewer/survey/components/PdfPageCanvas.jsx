"use client";
// Extracted from Survey 4f3abfb7 PdfjsViewerContainer's retained page raster.
// Host changes: PDF.js enum adapter, DPR/error props, cache-hit readiness.
import {memo, useRef, useEffect, useLayoutEffect} from 'react';
import {getPageViewBase, pageViewKey, pageViewUprightKey} from '../utils/pageViewDocument.js';
import {classifyRaster, pickRasterSource, resolveWantedRasterScale, thumbRasterScale} from '../utils/pageRasterLod.js';
import {notePageDrawn,pageMounted,pageUnmounted,PAGE_CACHE_KEEP_MOBILE,PAGE_CACHE_KEEP_DESKTOP} from '../utils/pdfPageCacheTrim.js';
const pdfjsLib = {AnnotationMode:{DISABLE:0}};
const BASE_MAX_SCALE=2.5, MOBILE_BASE_MAX_SCALE=1.25, DESKTOP_TILED_BACKDROP_SCALE=2;
const DPR=Math.min(typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1,2);
const MAX_CANVAS_DIM=16384, DESKTOP_MAX_CANVAS_AREA=80*1024*1024, MOBILE_MAX_CANVAS_AREA=3*1024*1024;
const pageCacheKeep=(mobile)=>mobile?PAGE_CACHE_KEEP_MOBILE:PAGE_CACHE_KEEP_DESKTOP;
const postNativePdfDiagnostic=()=>{};
const PAGE_RASTER_CACHE = new Map(); // key -> { canvas, bytes }
let pageRasterCacheBytes = 0;
const PAGE_RASTER_CACHE_MAX_BYTES = 256 * 1024 * 1024;
// The mobile surface caches too. Its rasters are already area-clamped by
// MOBILE_MAX_CANVAS_AREA (~3 MP => ~12 MiB RGBA each) and the cache key folds
// every zoom above MOBILE_BASE_MAX_SCALE into ONE entry per page, so this
// ceiling holds about four pages: more than the mobile mount window can ever
// contain, and far below the WKWebView budget the area clamp exists to protect.
// Without a cache on mobile, every page that scrolled out of the mount window
// had to re-rasterize from scratch on the way back, leaving the page an undrawn
// white slab for up to seconds on a large drawing while its annotations still
// floated on top — the owner's "elements vanish and come back". Desktop never
// showed it precisely because desktop cached.
const MOBILE_PAGE_RASTER_CACHE_MAX_BYTES = 48 * 1024 * 1024;
function pageRasterCacheMaxBytes(isMobileSurface) {
  return isMobileSurface ? MOBILE_PAGE_RASTER_CACHE_MAX_BYTES : PAGE_RASTER_CACHE_MAX_BYTES;
}
function releaseRasterCanvas(canvas) {
  if (!canvas) return;
  canvas.width = 0;
  canvas.height = 0;
}
function pageRasterCacheGet(key) {
  const v = PAGE_RASTER_CACHE.get(key);
  if (v) { PAGE_RASTER_CACHE.delete(key); PAGE_RASTER_CACHE.set(key, v); } // touch = most-recent
  return v ? v.canvas : null;
}
// Owner 2026-10-06 (smooth at every zoom): every bitmap kept for one page,
// at any raster scale, so a zoom change can reuse (or shrink) one instead of
// drawing the page again. `pageId` = `${docKey}:${page view key}:r${rotation}`.
const rasterCacheKey = (pageId, scale) => `${pageId}@${scale.toFixed(5)}`;
function pageRasterCacheCandidates(pageId) {
  const prefix = `${pageId}@`;
  const out = [];
  for (const [key, entry] of PAGE_RASTER_CACHE) {
    if (key.startsWith(prefix) && entry.canvas?.width) out.push({ key, scale: entry.scale, canvas: entry.canvas });
  }
  return out;
}
function pageRasterCacheSet(key, canvas, maxBytes = PAGE_RASTER_CACHE_MAX_BYTES, scale = 0) {
  const bytes = (canvas.width * canvas.height * 4) || 0;
  const existing = PAGE_RASTER_CACHE.get(key);
  if (existing) {
    pageRasterCacheBytes -= existing.bytes;
    PAGE_RASTER_CACHE.delete(key);
    if (existing.canvas !== canvas) releaseRasterCanvas(existing.canvas);
  }
  if (!bytes || bytes > maxBytes) {
    releaseRasterCanvas(canvas);
    return;
  }
  PAGE_RASTER_CACHE.set(key, { canvas, bytes, scale });
  pageRasterCacheBytes += bytes;
  while (pageRasterCacheBytes > maxBytes && PAGE_RASTER_CACHE.size > 0) {
    const oldestKey = PAGE_RASTER_CACHE.keys().next().value;
    const oldest = PAGE_RASTER_CACHE.get(oldestKey);
    PAGE_RASTER_CACHE.delete(oldestKey);
    pageRasterCacheBytes -= oldest.bytes;
    releaseRasterCanvas(oldest.canvas);
  }
}

// Raster-cache namespace of a document. A page view (instant page operations,
// utils/pageViewDocument.js) shares its base document's namespace and names
// each page by what it shows, so a moved page paints from cache at once.
function rasterDocKey(pdf) {
  const base = getPageViewBase(pdf);
  return (base?.fingerprints && base.fingerprints[0]) || base?.fingerprint || 'doc';
}

// Owner 2026-10-07 (far zoom: "maybe a more blurry version ... things need to
// load quick and snappy"): one small bitmap per page (utils/pageRasterLod.js
// thumbnails), kept apart from the raster cache so big draws never push them
// out. `pageId` as in the raster cache.
const PAGE_THUMBS = new Map(); // pageId -> { canvas, scale, bytes }
let pageThumbBytesTotal = 0;
const PAGE_THUMBS_MAX_BYTES = 96 * 1024 * 1024;
// Phone: 32 MB keeps a thumbnail of every page of a ~150-page letter-size
// document (a 120-page file at 24 MB left its last 20 pages white for a
// second after a fling at the farthest zoom).
const MOBILE_PAGE_THUMBS_MAX_BYTES = 32 * 1024 * 1024;
const pageThumbsMaxBytes = (isMobileSurface) => (isMobileSurface ? MOBILE_PAGE_THUMBS_MAX_BYTES : PAGE_THUMBS_MAX_BYTES);
function pageThumbGet(pageId) {
  const entry = PAGE_THUMBS.get(pageId);
  return entry?.canvas?.width ? entry : null;
}
// Keep a thumbnail of `src` (drawn at `srcScale`) for this page, unless one
// at least as sharp is already kept. A sharper source is shrunk to the
// thumbnail scale with one image copy.
function pageThumbOffer(pageId, src, srcScale, thumbScale, maxBytes) {
  if (!src?.width || !(srcScale > 0) || !(thumbScale > 0)) return;
  const existing = PAGE_THUMBS.get(pageId);
  const scale = Math.min(srcScale, thumbScale);
  if (existing && existing.scale >= scale * 0.999) return;
  const k = scale / srcScale;
  const canvas = document.createElement('canvas');
  blitRaster(canvas, src, Math.max(1, Math.floor(src.width * k)), Math.max(1, Math.floor(src.height * k)));
  const bytes = canvas.width * canvas.height * 4;
  if (existing) {
    PAGE_THUMBS.delete(pageId);
    pageThumbBytesTotal -= existing.bytes;
    releaseRasterCanvas(existing.canvas);
  }
  PAGE_THUMBS.set(pageId, { canvas, scale, bytes });
  pageThumbBytesTotal += bytes;
  while (pageThumbBytesTotal > maxBytes && PAGE_THUMBS.size > 1) {
    const oldestKey = PAGE_THUMBS.keys().next().value;
    const oldest = PAGE_THUMBS.get(oldestKey);
    PAGE_THUMBS.delete(oldestKey);
    pageThumbBytesTotal -= oldest.bytes;
    releaseRasterCanvas(oldest.canvas);
  }
}

// --- one mounted page: double-buffered, DPR-correct, cancellable raster -------
// Copy `src` into `dst` at the given size (a straight copy when the sizes
// match, a smooth shrink when smaller).
function blitRaster(dst, src, width = src.width, height = src.height) {
  if (!dst || !src) return;
  if (dst.width !== width) dst.width = width;
  if (dst.height !== height) dst.height = height;
  const ctx = dst.getContext('2d', { alpha: false });
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(src, 0, 0, width, height);
}

// memo: the viewer re-renders every live-zoom frame; a page whose raster inputs
// did not change must not re-render with it (owner 2026-09-30: smooth pinch).
//
// Owner 2026-10-06 ("the PDF gets a little laggy when it's that zoomed out ...
// the rendering needs to be strategic"): a zoom change no longer redraws every
// page on screen (utils/pageRasterLod.js). Zooming out shrinks the sharper
// bitmap already drawn (one image copy, never a redraw); zooming in shows the
// softer one until the sharp draw lands, and that draw waits for the fingers
// to lift (kind 'sharpen' in pageRasterQueue). A page with nothing to show
// draws at once (kind 'fill'). Every bitmap at rest is one bitmap pixel per
// screen pixel.
const PdfPageCanvas = memo(function PdfPageCanvas({ pdf, pageIndex, pageW, pageH, renderScale, rotation, onRaster, isMobileSurface, rasterQueue, devicePixelRatio = DPR, onError }) {
  const canvasRef = useRef(null);
  const taskRef = useRef(null);
  const genRef = useRef(0);
  // The bitmap on the canvas now: { id, scale } (scale = device px per point).
  const shownRef = useRef(null);
  const baseScaleLimit = isMobileSurface ? MOBILE_BASE_MAX_SCALE : BASE_MAX_SCALE;
  const baseScale = Math.min(renderScale, baseScaleLimit);
  const tiled = renderScale > baseScaleLimit;
  const { want } = resolveWantedRasterScale({
    cssScale: tiled && !isMobileSurface ? Math.min(baseScale, DESKTOP_TILED_BACKDROP_SCALE) : baseScale,
    dpr: devicePixelRatio,
    pageW,
    pageH,
    maxArea: isMobileSurface ? MOBILE_MAX_CANVAS_AREA : DESKTOP_MAX_CANVAS_AREA,
    maxDim: MAX_CANVAS_DIM,
  });

  // useLayoutEffect, not useEffect: a mounting <canvas> is 300x150 and empty
  // until something draws into it, and a plain effect runs AFTER the browser has
  // already painted that empty default. During a fast scroll, pages mount and
  // unmount every few frames, so that one post-paint frame was a white flash on
  // every single page — even on a cache hit, where the bitmap was sitting right
  // there. Blitting before paint removes the flash entirely. Only the cache-hit
  // branch below is synchronous; the raster path still returns immediately into
  // an async task, so this costs nothing when there is nothing to blit.
  useLayoutEffect(() => {
    let cancelled = false;
    const myGen = ++genRef.current;
    const done = () => { cancelled = true; };
    const c = canvasRef.current;
    const docKey = rasterDocKey(pdf);
    const pageId = `${docKey}:${pageViewKey(pdf, pageIndex)}:r${rotation}`;
    const maxBytes = pageRasterCacheMaxBytes(isMobileSurface);
    const shown = shownRef.current?.id === pageId ? shownRef.current : null;

    // Effect replay can release the canvas while its shown ref survives.
    // Only a real bitmap can satisfy this zoom without a cache repaint.
    if (shown && c?.width && c?.height && classifyRaster(shown.scale, want) === 'sharp') { onRaster?.(pageIndex, { cached: true }); return done; }

    // Already drawn this page at a usable scale (this zoom, a sharper one, or
    // a softer one)? Paint it back instantly: no re-raster, no "loading"
    // flash on scroll-return.
    const candidates = pageRasterCacheCandidates(pageId);
    if (shown && c?.width) candidates.push({ scale: shown.scale, canvas: c, onCanvas: true });
    const thumb = pageThumbGet(pageId);
    if (thumb) candidates.push({ scale: thumb.scale, canvas: thumb.canvas });
    const pick = pickRasterSource(candidates, want);
    const touch = (use) => { if (use.key) pageRasterCacheGet(use.key); };
    if (pick.action === 'keep') {
      if (!pick.use.onCanvas) {
        touch(pick.use);
        blitRaster(c, pick.use.canvas);
        shownRef.current = { id: pageId, scale: pick.use.scale };
      }
      onRaster?.(pageIndex, { cached: true });
      return done;
    }
    if (pick.action === 'shrink') {
      // Sharper than needed (zoomed out): one smooth image copy down to the
      // exact size a fresh draw would have, instead of a redraw. Not cached:
      // the sharper original stays the cache's copy of this page.
      const quarter = ((rotation % 180) + 180) % 180 !== 0;
      const width = Math.max(1, Math.floor((quarter ? pageH : pageW) * want));
      const height = Math.max(1, Math.floor((quarter ? pageW : pageH) * want));
      if (pick.use.onCanvas) {
        const copy = document.createElement('canvas');
        blitRaster(copy, c);
        blitRaster(c, copy, width, height);
        releaseRasterCanvas(copy);
      } else {
        touch(pick.use);
        blitRaster(c, pick.use.canvas, width, height);
      }
      shownRef.current = { id: pageId, scale: want };
      onRaster?.(pageIndex, { cached: true });
      return done;
    }
    if (pick.action === 'placeholder' && !pick.use.onCanvas) {
      touch(pick.use);
      blitRaster(c, pick.use.canvas);
      shownRef.current = { id: pageId, scale: pick.use.scale };
    }
    if (shownRef.current?.id !== pageId) {
      // A page the user just rotated: turn its upright bitmap now, so the page
      // shows rotated in the same frame; the sharp raster replaces it below.
      const upright = pageViewUprightKey(pdf, pageIndex);
      const uprightCanvas = upright
        ? pickRasterSource(pageRasterCacheCandidates(`${docKey}:${upright.key}:r${rotation}`), want).use?.canvas
        : null;
      if (uprightCanvas && c) {
        const quarter = upright.rotation % 180 !== 0;
        c.width = quarter ? uprightCanvas.height : uprightCanvas.width;
        c.height = quarter ? uprightCanvas.width : uprightCanvas.height;
        const turnCtx = c.getContext('2d', { alpha: false });
        turnCtx.save();
        turnCtx.translate(c.width / 2, c.height / 2);
        turnCtx.rotate((upright.rotation * Math.PI) / 180);
        turnCtx.drawImage(uprightCanvas, -uprightCanvas.width / 2, -uprightCanvas.height / 2);
        turnCtx.restore();
      }
    }
    // A page already showing something only needs sharpening, which waits for
    // a gesture to end; a page showing nothing draws at once.
    const kind = shownRef.current?.id === pageId ? 'sharpen' : 'fill';

    // Owner 2026-10-04: pages draw one at a time, the page on screen first
    // (utils/pageRasterQueue.js). Every mounted page used to start at once,
    // so the page in view shared the CPU with its neighbours and a lighter
    // page 2 often finished before page 1.
    let turn = null;
    (async () => {
      let target = null;
      let targetRetained = false;
      try {
        const page = await pdf.getPage(pageIndex + 1);
        if (cancelled || myGen !== genRef.current) return;
        // Far out a page draws at no less than its thumbnail scale (the cost
        // is the same at any size) and is shrunk to fit: the bitmap kept is
        // then a usable stand-in when zooming back in.
        const thumbScale = thumbRasterScale(pageW, pageH);
        const drawScale = Math.max(want, thumbScale);
        const viewport = page.getViewport({ scale: drawScale, rotation: page.rotate + rotation });

        let t0 = 0;
        for (;;) {
          turn = rasterQueue
            ? rasterQueue.request(pageIndex, {
              kind,
              // A page on screen asked for the turn: stop this off-screen draw;
              // the loop below asks again and starts over later.
              onPreempt: () => { try { taskRef.current?.cancel(); } catch { /* noop */ } },
            })
            : null;
          if (turn) await turn.ready;
          if (cancelled || myGen !== genRef.current) return;
          // A page on screen took the turn before this draw began: give it
          // way now (there is no task yet for onPreempt to stop) and ask again.
          if (turn && !turn.claim()) { turn.release(); continue; }

          // Keep the previous bitmap visible until the replacement is complete.
          // Mobile uses a lower raster ceiling and releases this staging canvas
          // immediately after the atomic copy, avoiding both blank frames and
          // unbounded WKWebView memory spikes during rapid pinch gestures.
          target = document.createElement('canvas');
          if (!target) return;
          target.width = Math.max(1, Math.floor(viewport.width));
          target.height = Math.max(1, Math.floor(viewport.height));
          const ctx = target.getContext('2d', { alpha: false });

          if (taskRef.current) { try { taskRef.current.cancel(); } catch { /* noop */ } }
          t0 = performance.now();
          // Draw the PAGE ONLY — do not bake annotation appearance into the raster.
          // The app reconstructs imported markups as its own editable SVG objects
          // (matching the Pdfjs path, which hides the engine's native markup
          // layer); baking here would double them and make erase leave baked pixels.
          const task = page.render({ canvasContext: ctx, viewport, annotationMode: pdfjsLib.AnnotationMode.DISABLE });
          // Each slice of the draw goes through the turn: a sharpen draw pauses
          // while a gesture is moving the page and resumes after it.
          const myTurn = turn;
          task.onContinue = (resume) => (myTurn ? myTurn.continue(resume) : requestAnimationFrame(resume));
          taskRef.current = task;
          try {
            await task.promise;
          } catch (e) {
            if (e?.name === 'RenderingCancelledException') {
              const preempted = Boolean(turn?.preempted);
              turn?.release();
              releaseRasterCanvas(target);
              target = null;
              if (preempted && !cancelled && myGen === genRef.current) continue;
              return;
            }
            throw e;
          }
          break;
        }
        turn?.release();
        if (cancelled || myGen !== genRef.current) return;

        const canvas = canvasRef.current;
        if (!canvas) return;
        if (drawScale > want * 1.001) {
          const quarter = ((rotation % 180) + 180) % 180 !== 0;
          blitRaster(
            canvas,
            target,
            Math.max(1, Math.floor((quarter ? pageH : pageW) * want)),
            Math.max(1, Math.floor((quarter ? pageW : pageH) * want)),
          );
        } else {
          blitRaster(canvas, target);
        }
        shownRef.current = { id: pageId, scale: want };
        // Keep the rendered bitmap so a scroll-return repaints instantly on
        // EVERY surface. Mobile used to release it here, which is why a page
        // leaving the mount window came back as an undrawn white canvas; the
        // byte ceiling is surface-aware instead.
        pageThumbOffer(pageId, target, drawScale, thumbScale, pageThumbsMaxBytes(isMobileSurface));
        pageRasterCacheSet(rasterCacheKey(pageId, drawScale), target, maxBytes, drawScale);
        targetRetained = true;
        // Let pdf.js forget pages drawn long ago (utils/pdfPageCacheTrim.js).
        notePageDrawn(pdf, pageIndex, pageCacheKeep(isMobileSurface));
        onRaster?.(pageIndex, { ms: Math.round(performance.now() - t0), clamped: tiled });
      } catch (error) {
        onError?.(error);
        postNativePdfDiagnostic('raster-error', {
          name: error?.name || 'Error',
          message: String(error?.message || 'PDF raster failed').slice(0, 180),
          page: pageIndex + 1,
        });
        /* a page may unmount mid-render; never throw out of the engine */
      } finally {
        turn?.release();
        if (target && !targetRetained) releaseRasterCanvas(target);
      }
    })();
    return () => {
      cancelled = true;
      if (taskRef.current) { try { taskRef.current.cancel(); } catch { /* noop */ } }
      turn?.release();
    };
  }, [pdf, pageIndex, pageW, pageH, want, rotation, tiled, onRaster, isMobileSurface, rasterQueue, devicePixelRatio, onError]);

  // Hand the page bitmap back when the page leaves the mount window. React
  // clears canvasRef BEFORE this cleanup runs, so the element is captured at
  // mount: reading canvasRef.current here released nothing, and every page
  // that scrolled away kept its full bitmap until a garbage collection (iOS
  // collects canvases late and caps their total memory). Crash hunt 2026-10-07.
  useEffect(() => {
    const el = canvasRef.current;
    return () => releaseRasterCanvas(el);
  }, []);
  // A page on screen keeps its pdf.js data (utils/pdfPageCacheTrim.js).
  useEffect(() => {
    pageMounted(pdf, pageIndex);
    return () => pageUnmounted(pdf, pageIndex, pageCacheKeep(isMobileSurface));
  }, [pdf, pageIndex, isMobileSurface]);

  return (
    // The class names this canvas as the page surface for the shared page
    // probes (viewerShared hasPdfjsPdfSurface, measurePdfjsPageScale, hit
    // tests). Without it the surface probe, run for every mounted page on
    // every viewer render, searched every annotation node of the page and
    // never found one (owner 2026-10-06, smooth zoom on marked drawings).
    <canvas
      ref={canvasRef}
      className="survey-pdfjs-page-canvas"
      style={{ display: 'block', width: '100%', height: '100%', background: '#fff', boxShadow: '0 2px 14px rgba(0,0,0,0.45)' }}
    />
  );
});


export default PdfPageCanvas;
