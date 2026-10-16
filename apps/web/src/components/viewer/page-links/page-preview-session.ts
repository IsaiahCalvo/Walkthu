import type { SheetEntry } from "../floor-rail-model";
import { heicPagePreview } from "./heic-page-preview";

export type PagePreview = { src: string; width: number; height: number };
type Pdfjs = (typeof import("react-pdf"))["pdfjs"];

const cancelled = () => new DOMException("Preview cancelled", "AbortError");

function unlessAborted<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      // Work may have started before a queued continuation noticed teardown.
      // Consume its eventual rejection even though this caller has cancelled.
      void promise.catch(() => {});
      reject(cancelled()); return;
    }
    const abort = () => reject(cancelled());
    signal.addEventListener("abort", abort, { once: true });
    promise.then(resolve, reject).finally(() => signal.removeEventListener("abort", abort));
  });
}

async function pdfjsModule() {
  const { pdfjs } = await import("react-pdf");
  pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
  return pdfjs;
}

/** One short-lived focus session, two offscreen jobs, no viewer registration. */
export function createPagePreviewSession(loadPdfjs: () => Promise<Pdfjs> = pdfjsModule) {
  const documents = new Map<string, ReturnType<Pdfjs["getDocument"]>>();
  const controllers = new Set<AbortController>();
  const activeJobs = new Set<Promise<void>>();
  const queue: Array<() => Promise<void>> = [];
  let running = 0;
  let disposed = false;
  function pump() {
    while (running < 2 && queue.length) {
      running += 1;
      const job = queue.shift()!();
      activeJobs.add(job);
      void job.finally(() => { activeJobs.delete(job); running -= 1; pump(); });
    }
  }
  async function pdf(entry: SheetEntry, thumbnail: boolean, signal: AbortSignal): Promise<PagePreview> {
    const pdfjs = await unlessAborted(loadPdfjs(), signal);
    if (disposed || signal.aborted) throw cancelled();
    let task = documents.get(entry.signedUrl!);
    if (!task) {
      task = pdfjs.getDocument(entry.signedUrl!);
      documents.set(entry.signedUrl!, task);
    }
    const document = await unlessAborted(task.promise, signal);
    if (disposed || signal.aborted) throw cancelled();
    const page = await unlessAborted(document.getPage(entry.pageIndex + 1), signal);
    if (disposed || signal.aborted) throw cancelled();
    const natural = page.getViewport({ scale: 1 });
    if (!(natural.width > 0 && natural.height > 0)) throw new Error("Invalid page dimensions");
    const longest = thumbnail ? 180 : 1600;
    const viewport = page.getViewport({ scale: Math.min(2, longest / Math.max(natural.width, natural.height)) });
    const canvas = window.document.createElement("canvas");
    canvas.width = Math.max(1, Math.ceil(viewport.width));
    canvas.height = Math.max(1, Math.ceil(viewport.height));
    const context = canvas.getContext("2d", { alpha: false });
    if (!context) throw new Error("Preview canvas unavailable");
    const render = page.render({ canvasContext: context, canvas, viewport, background: "rgb(255,255,255)" });
    const abort = () => render.cancel();
    signal.addEventListener("abort", abort, { once: true });
    try {
      await unlessAborted(render.promise, signal);
      if (signal.aborted) throw cancelled();
      return { src: canvas.toDataURL("image/jpeg", 0.88), width: natural.width, height: natural.height };
    } finally {
      signal.removeEventListener("abort", abort);
      canvas.width = canvas.height = 0;
    }
  }
  function image(entry: SheetEntry, signal: AbortSignal): Promise<PagePreview> {
    return new Promise((resolve, reject) => {
      const element = new Image();
      const clean = () => { element.onload = element.onerror = null; signal.removeEventListener("abort", abort); };
      const abort = () => { clean(); element.src = ""; reject(cancelled()); };
      element.onload = () => {
        clean();
        if (!element.naturalWidth || !element.naturalHeight) reject(new Error("Image dimensions unavailable"));
        else resolve({ src: entry.signedUrl!, width: element.naturalWidth, height: element.naturalHeight });
      };
      element.onerror = () => { clean(); reject(new Error("Image preview could not load")); };
      signal.addEventListener("abort", abort, { once: true });
      if (signal.aborted) abort(); else element.src = entry.signedUrl!;
    });
  }
  return {
    request(entry: SheetEntry, thumbnail: boolean, signal: AbortSignal): Promise<PagePreview> {
      if (disposed || signal.aborted) return Promise.reject(cancelled());
      const controller = new AbortController();
      controllers.add(controller);
      const abort = () => controller.abort();
      signal.addEventListener("abort", abort, { once: true });
      return new Promise((resolve, reject) => {
        queue.push(async () => {
          try {
            if (controller.signal.aborted || disposed) throw cancelled();
            if (!entry.signedUrl) throw new Error("Page URL unavailable");
            if (!["pdf", "png", "jpeg", "webp", "heic"].includes(entry.assetFormat)) throw new Error("Preview unavailable for this format");
            resolve(await (entry.assetFormat === "pdf" ? pdf(entry, thumbnail, controller.signal)
              : entry.assetFormat === "heic" ? heicPagePreview(entry.signedUrl, entry.pageIndex, thumbnail, controller.signal)
                : image(entry, controller.signal)));
          } catch (error) { reject(error); }
          finally { controllers.delete(controller); signal.removeEventListener("abort", abort); }
        });
        pump();
      });
    },
    dispose() {
      disposed = true;
      controllers.forEach(controller => controller.abort());
      // Finish cancellation continuations before destroying their worker transport.
      void Promise.allSettled([...activeJobs]).then(() => {
        documents.forEach(task => { void task.destroy().catch(() => {}); });
        documents.clear();
      });
    },
  };
}

export type PagePreviewSession = ReturnType<typeof createPagePreviewSession>;
