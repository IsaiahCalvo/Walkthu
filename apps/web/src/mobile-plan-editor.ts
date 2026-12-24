import { sheetTextPick } from "./lib/sheet-text-pick";
import { detailCanvas, type Detail } from "./mobile-plan-detail";
import { thickenThinLines } from "./mobile-plan-thin-lines";
import { pdfjs } from "react-pdf";
import "react-pdf/dist/Page/TextLayer.css";
import { pdfjsFontOptions, pdfWorkerUrl } from "./lib/pdfjs-assets";
import { buildPageTextData } from "./components/viewer/floor-rail-pdf";
import { createSnippet } from "./components/viewer/floor-rail-model";
import { searchMatchStarts } from "./components/viewer/search-match-options";
import { annotationOperationRanges, PDF_OP_DEPENDENCY } from "./components/viewer/pdf-imported-annotation-rendering";
import { mapPdfAnnotation, type PdfImportedAnnotation as Shape } from "./components/viewer/pdf-imported-annotations";
import { importedPaintPaths, resolveImportedPaint, savedImportedPaint } from "./components/viewer/selection/imported-mark-paint";
import { importedDashArray } from "./lib/imported-shape-line-style";
import { importedPathKind } from "./lib/imported-mark-shape";
import { dashCap } from "./lib/line-dash";
import { applyImportedPdfAnnotationEdits, importedPdfAnnotationProposal } from "./components/viewer/pdf-imported-annotation-edits";
import { clampImportedAnnotationToPage } from "./components/viewer/pdf-imported-annotation-overlay-model";
import { movedImportedOrder, sortedImportedMarks, type ImportedShapeMove } from "./lib/imported-shape-order";
import { copyOrigin, type CopyScope } from "./lib/imported-copy-origin";
import { parsePersistedImportedPdfAnnotationEdit, validateImportedPdfAnnotationEditProposal } from "./lib/imported-pdf-annotation-edit-contract";

type Sheet = CopyScope & { pageIndex: number; sourcePageIndex: number; rotation?: number };
type Input = {
  liveDetail?: boolean; detail?: Detail; sizeOnly?: boolean; previewOnly?: boolean; url: string; sheet: Sheet; rows: Record<string, unknown>[];
  /** The phone's Thin PDF lines level (KAL-951): thicken the PDF's lines in the picture, in device pixels. */
  thinLines?: string;
};
type SearchInput = {
  id: number; url: string; sources: number[]; query: string; matchCase: boolean; wholeWord: boolean;
};
type Command = "copy" | "cut" | "lock" | "paste" | "undo" | "redo" | "text" | "next" | ImportedShapeMove;
type RecordStep = { before: Shape; after: Shape };
const bridge = window as Window & {
  ReactNativeWebView?: { postMessage(data: string): void };
  searchPages?: (input: SearchInput) => Promise<void>;
  openSheet?: (input: Input) => Promise<void>;
  pdfCommand?: (action: Command) => void;
  confirmEdit?: (revision: number | null) => void;
};
const post = (data: object) => bridge.ReactNativeWebView?.postMessage(JSON.stringify(data));
const paper = document.querySelector("main")!;
const canvas = document.querySelector("canvas")!;
const layer = document.querySelector<HTMLElement>(".textLayer")!;
const ring = document.getElementById("selection")!;
const scale = 96 / 72;
pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
let clipboard: { shape: Shape; source: Sheet } | null = null;
let pdf: Awaited<ReturnType<typeof pdfjs.getDocument>["promise"]> | undefined;
let lastUrl = "";
let cleanup = () => {};
let generation = 0;
// A return to a sheet can resume its own history only if every saved
// revision still matches. Never undo over a collaborator's changes.
const historyByPage = new Map<number, {
  source: number; versions: Map<string, number>; undo: RecordStep[]; redo: RecordStep[];
}>();

// The search WebView lives for one document. Keep text in memory there, so
// typing and duplicate sheets share page reads and never rasterize the plan.
let index: {
  url: string;
  document: ReturnType<typeof pdfjs.getDocument>["promise"];
  pages: Map<number, Promise<string>>;
} | undefined;
bridge.searchPages = async ({ id, url, sources, query, matchCase, wholeWord }) => {
  const attempt = ++generation;
  try {
    if (!index || index.url !== url) {
      if (index) void index.document.then(doc => doc.destroy()).catch(() => {});
      index = { url, document: pdfjs.getDocument({ ...pdfjsFontOptions, url }).promise, pages: new Map() };
    }
    const cache = index.pages;
    const doc = await index.document;
    let failed = 0;
    let hasText = false;
    const hits = [];
    for (const source of new Set(sources)) {
      if (generation !== attempt) return;
      let text: string;
      try {
        if (!cache.has(source)) {
          cache.set(source, doc.getPage(source + 1).then(async page => {
            try { return (await buildPageTextData(page)).text; }
            finally { page.cleanup(); }
          }));
        }
        text = await cache.get(source)!;
      } catch {
        cache.delete(source);
        failed++;
        continue;
      }
      if (text.trim()) hasText = true;
      const starts = searchMatchStarts(text, query, { matchCase, wholeWord });
      if (starts.length) {
        const { snippet } = createSnippet(text, starts[0], starts[0] + query.length);
        hits.push({ source, count: starts.length, snippet });
      }
    }
    if (generation === attempt) post({ id, hits, failed, hasText });
  } catch {
    if (generation === attempt) post({ id, error: true });
  }
};

bridge.openSheet = async ({ url, sheet, rows, previewOnly, sizeOnly, detail, liveDetail, thinLines }) => {
  const attempt = ++generation;
  cleanup();
  bridge.pdfCommand = undefined;
  bridge.confirmEdit = undefined;
  paper.style.visibility = "hidden";
  try {
    if (!pdf || lastUrl !== url) {
      clipboard = null;
      historyByPage.clear();
      await pdf?.destroy();
      pdf = await pdfjs.getDocument({ ...pdfjsFontOptions, url }).promise;
      lastUrl = url;
    }
    const page = await pdf.getPage(sheet.sourcePageIndex + 1);
    if (sizeOnly) {
      // Match the viewer's originalWidth/originalHeight, before CSS scaling.
      const { width, height } = page.getViewport({ scale: 1 });
      if (generation === attempt) post({ pageIndex: sheet.pageIndex, sourcePageIndex: sheet.sourcePageIndex, widthPt: width, heightPt: height });
      page.cleanup();
      return;
    }
    const viewport = page.getViewport({ scale });
    const { width, height } = viewport;
    const crop = previewOnly && detail ? detailCanvas(detail, width, height) : null;
    const ratio = crop?.ratio ?? Math.min(2, 2600 / Math.max(width, height));
    // Live zoom has its own WebView and never redraws editable overlays.
    // Use a single canvas and retain PDF.js resources between adjacent pans.
    const liveCrop = Boolean(crop && liveDetail);
    const bitmap = liveCrop ? canvas : document.createElement("canvas");
    const raster = page.getViewport({ scale: scale * ratio });
    canvas.width = bitmap.width = crop?.width ?? Math.ceil(raster.width);
    canvas.height = bitmap.height = crop?.height ?? Math.ceil(raster.height);
    const raw = await page.getAnnotations({ intent: "display" });
    const shapes = raw.flatMap((item, index) => {
      if (!["Square", "Circle"].includes(item.subtype) || !/^[1-9]\d*R\d*$/.test(item.id)) return [];
      const shape = mapPdfAnnotation(item, index, page, String(sheet.pageIndex), scale);
      return shape ? [shape] : [];
    });
    // Exclude editable shapes only. Other annotations stay on the PDF.
    const ops = shapes.length ? await page.getOperatorList({ intent: "display" }) : { fnArray: [], argsArray: [] };
    const ranges = annotationOperationRanges(ops.fnArray, ops.argsArray);
    const skip = new Uint8Array(ops.fnArray.length);
    for (const shape of shapes) {
      const range = ranges.get(shape.id);
      if (range) skip.fill(1, range.start, range.end + 1);
    }
    await page.render({ canvas: bitmap, viewport: raster,
      transform: crop ? [1, 0, 0, 1, -crop.x, -crop.y] : undefined,
      operationsFilter: shapes.length ? i => !skip[i] || ops.fnArray[i] === PDF_OP_DEPENDENCY : undefined }).promise;
    if (generation !== attempt) return;
    // The phone asks for crops at its screen density (`detail.pixels` across
    // the whole page); the crop may be drawn coarser to bound memory.
    if (crop && detail && thinLines && thinLines !== "off") {
      const picture = bitmap.getContext("2d")!;
      const pixels = picture.getImageData(0, 0, bitmap.width, bitmap.height);
      thickenThinLines(pixels.data, pixels.width, pixels.height, thinLines, crop.ratio * width / detail.pixels);
      picture.putImageData(pixels, 0, 0);
    }
    const edits = rows.map(row => {
      const edit = parsePersistedImportedPdfAnnotationEdit({
        sourceId: row.source_annotation_id, copySourceId: row.copy_source_id ?? undefined,
        copyOrigin: row.copy_origin ?? undefined, style: row.style, rotationDeg: row.rotation_deg,
        box: { leftPct: row.left_pct, topPct: row.top_pct, widthPct: row.width_pct, heightPct: row.height_pct },
        hidden: row.hidden, revision: row.revision, updatedAt: row.updated_at,
      });
      if (!edit) throw new Error("Incomplete edits");
      return edit;
    });
    let marks = applyImportedPdfAnnotationEdits(shapes, edits, width, height);
    let selected: Shape | undefined;
    let reading = false;
    const previous = historyByPage.get(sheet.pageIndex);
    const current = previous && previous.source === sheet.sourcePageIndex &&
      previous.versions.size === edits.length &&
      edits.every(edit => previous.versions.get(edit.sourceId) === edit.revision);
    const undo: RecordStep[] = current ? previous.undo : [];
    const redo: RecordStep[] = current ? previous.redo : [];
    const versions = new Map(edits.map(edit => [edit.sourceId, edit.revision]));
    const ctx = canvas.getContext("2d")!;
    const stack = () => sortedImportedMarks(marks);
    function draw() {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      if (bitmap !== canvas) ctx.drawImage(bitmap, 0, 0);
      if (crop) ctx.translate(-crop.x, -crop.y);
      ctx.scale(ratio, ratio);
      for (const { annotation: item } of stack()) {
        const mark = { ...item, metadata: { ...item.metadata, viewportScale: scale } };
        const paint = resolveImportedPaint(mark);
        const paths = importedPaintPaths(mark, paint);
        ctx.save();
        ctx.translate(mark.left + mark.width / 2, mark.top + mark.height / 2);
        ctx.rotate(mark.rotation * Math.PI / 180);
        ctx.translate(-mark.width / 2, -mark.height / 2);
        if (paint.fillColor !== "none") {
          ctx.fillStyle = paint.fillColor;
          ctx.globalAlpha = paint.fillOpacity;
          ctx.fill(new Path2D(paths.fill));
        }
        ctx.strokeStyle = paint.color;
        ctx.globalAlpha = paint.opacity;
        ctx.lineWidth = paths.strokeWidth;
        ctx.setLineDash(importedDashArray(paint.lineStyle, paths.strokeWidth, scale));
        const kind = importedPathKind(mark.subtype);
        if (kind) {
          ctx.lineJoin = "round";
          ctx.lineCap = dashCap(paint.lineStyle, kind === "polygon");
        }
        ctx.stroke(new Path2D(paths.outline));
        ctx.setLineDash([]);
        ctx.lineCap = "butt";
        ctx.lineJoin = "miter";
        if (paths.heads) ctx.stroke(new Path2D(paths.heads));
        if (paths.solid) {
          ctx.fillStyle = paint.color;
          ctx.fill(new Path2D(paths.solid));
        }
        ctx.restore();
      }
    }
    function report() {
      const ordered = stack();
      const index = ordered.findIndex(entry => entry.annotation === selected);
      ring.hidden = !selected || reading;
      if (selected) Object.assign(ring.style, {
        left: selected.left / width * 100 + "%", top: selected.top / height * 100 + "%",
        width: selected.width / width * 100 + "%", height: selected.height / height * 100 + "%",
        boxSizing: "border-box", transform: "rotate(" + selected.rotation + "deg)",
      });
      const moves = (["forward", "front", "backward", "back"] as const)
        .filter(direction => movedImportedOrder(ordered, index, direction) !== null);
      post({ state: { pageIndex: sheet.pageIndex, textMarks: true, reading, count: ordered.length, index, moves,
        selected: selected && { sourceId: selected.id, subtype: selected.subtype, locked: !!selected.style?.locked },
        canPaste: !!clipboard, canUndo: !!undo.length, canRedo: !!redo.length } });
    }
    function snapshot() {
      // Lossless linework keeps small labels and thin strokes readable.
      // Bound bridge traffic on scanned pages. Older clients only accept JPEG.
      const png = liveCrop ? canvas.toDataURL("image/png") : "";
      const preview = png && png.length <= 4 * 1024 * 1024 ? png : canvas.toDataURL("image/jpeg", crop ? .95 : .85);
      post({ preview, pageIndex: sheet.pageIndex,
        ...(crop && { detail: { width: crop.width, height: crop.height, aspect: crop.aspect } }) });
    }
    function save(step: RecordStep, action: Command) {
      const item = action === "undo" ? step.before : step.after;
      const current = marks.find(entry => entry.id === item.id);
      const proposal = importedPdfAnnotationProposal({ ...item, editRevision: current?.editRevision ?? 0 }, width, height);
      if (validateImportedPdfAnnotationEditProposal(proposal)) {
        post({ error: "This shape can’t be saved." });
        return;
      }
      bridge.confirmEdit = revision => {
        bridge.confirmEdit = undefined;
        if (revision === null) return;
        if (revision !== proposal.expectedRevision + 1) {
          post({ error: "The shape changed. Reload before editing." });
          return;
        }
        versions.set(item.id, revision);
        historyByPage.set(sheet.pageIndex, { source: sheet.sourcePageIndex, versions, undo, redo });
        if (action === "undo") { undo.pop(); redo.push(step); }
        else { if (action === "redo") redo.pop(); else redo.length = 0; undo.push(step); }
        if (undo.length > 100) undo.shift();
        const saved = { ...item, editRevision: revision };
        marks = current ? marks.map(mark => mark === current ? saved : mark) : [...marks, saved];
        selected = saved.hidden ? undefined : saved;
        draw();
        report();
        snapshot();
      };
      post({ proposal, pageIndex: sheet.pageIndex });
    }
    bridge.pdfCommand = action => {
      if (bridge.confirmEdit) return;
      const ordered = stack();
      if (action === "text") {
        reading = !reading;
        paper.classList.toggle("reading", reading);
        window.getSelection()?.removeAllRanges();
      } else if (action === "next") {
        selected = ordered[(ordered.findIndex(entry => entry.annotation === selected) + 1) % ordered.length]?.annotation;
      } else if (action === "undo" || action === "redo") {
        const step = (action === "undo" ? undo : redo).at(-1);
        if (step) return save(step, action);
      } else if (action === "paste" && clipboard) {
        const { shape, source } = clipboard;
        const next = clampImportedAnnotationToPage({
          ...shape, id: "copy:" + crypto.randomUUID(), copySourceId: shape.copySourceId ?? shape.id,
          copyOrigin: copyOrigin({ ...source, pageIndex: source.sourcePageIndex }, shape),
          left: shape.left + 16, top: shape.top + 16, hidden: false, editRevision: 0,
          style: { ...shape.style, ...savedImportedPaint(resolveImportedPaint(shape)), locked: false, order: (ordered.at(-1)?.rank ?? 0) + 1024 },
        }, width, height);
        return save({ before: { ...next, hidden: true }, after: next }, action);
      } else if (selected) {
        const before = selected;
        if (action === "copy" || action === "cut") {
          if (action === "cut" && before.style?.locked) return;
          clipboard = { shape: before, source: sheet };
          if (action === "cut") return save({ before, after: { ...before, hidden: true } }, action);
        } else if (action === "lock") {
          return save({ before, after: { ...before, style: { ...before.style, locked: !before.style?.locked } } }, action);
        } else if (action !== "paste" && !before.style?.locked) {
          const order = movedImportedOrder(ordered, ordered.findIndex(entry => entry.annotation === before), action);
          if (order !== null) return save({ before, after: { ...before, style: { ...before.style, order } } }, action);
        }
      }
      report();
    };
    const angle = sheet.rotation ?? 0;
    const sideways = angle % 180 !== 0;
    const fit = () => {
      const factor = Math.min((innerWidth - 16) / (sideways ? height : width), (innerHeight - 16) / (sideways ? width : height));
      paper.style.width = width * factor + "px";
      paper.style.height = height * factor + "px";
      paper.style.transform = "rotate(" + angle + "deg)";
    };
    paper.classList.remove("reading");
    paper.onclick = event => {
      if (reading || bridge.confirmEdit) return;
      const bounds = paper.getBoundingClientRect();
      const u = (event.clientX - bounds.left) / bounds.width, v = (event.clientY - bounds.top) / bounds.height;
      const [x, y] = angle === 90 ? [v, 1-u] : angle === 180 ? [1-u, 1-v] : angle === 270 ? [1-v, u] : [u, v];
      const tolerance = 9 * width / paper.clientWidth;
      const hits = stack().reverse().filter(({ annotation: mark }) => {
        const dx = x * width - mark.left - mark.width / 2, dy = y * height - mark.top - mark.height / 2;
        const theta = mark.rotation * Math.PI / 180;
        return Math.abs(dx * Math.cos(theta) + dy * Math.sin(theta)) <= mark.width / 2 + tolerance &&
          Math.abs(dy * Math.cos(theta) - dx * Math.sin(theta)) <= mark.height / 2 + tolerance;
      });
      selected = hits[(hits.findIndex(entry => entry.annotation === selected) + 1) % hits.length]?.annotation;
      report();
    };
    draw();
    if (previewOnly) {
      snapshot();
      if (!liveCrop) page.cleanup();
      return;
    }
    fit();
    layer.replaceChildren();
    layer.style.setProperty("--scale-factor", String(scale));
    layer.style.setProperty("--total-scale-factor", String(scale));
    const text = new pdfjs.TextLayer({ textContentSource: page.streamTextContent(), container: layer, viewport });
    await text.render();
    if (generation !== attempt) return;
    const resize = () => {
      fit();
      layer.style.scale = String(paper.clientWidth / width);
    };
    resize();
    window.addEventListener("resize", resize);
    function selectionChanged() {
      if (generation !== attempt || !reading) return;
      const selection = window.getSelection();
      const range = selection?.rangeCount === 1 && !selection.isCollapsed ? selection.getRangeAt(0) : null;
      const bounds = layer.getBoundingClientRect();
      const pick = range && layer.contains(range.commonAncestorContainer) && bounds.width && bounds.height
        ? sheetTextPick(range.toString(), Array.from(range.getClientRects()), bounds, angle)
        : null;
      post({ pageIndex: sheet.pageIndex, pick });
    }
    document.addEventListener("selectionchange", selectionChanged);
    cleanup = () => {
      document.removeEventListener("selectionchange", selectionChanged);
      window.removeEventListener("resize", resize);
      page.cleanup();
    };
    paper.style.visibility = "visible";
    report();
    if (edits.length) snapshot();
  } catch {
    if (attempt === generation) post({ error: "Couldn’t load this PDF page. Check your connection and try again." });
  }
};
post({ ready: true, sizeOnly: true });
