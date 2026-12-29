// pdf.js fetches its reader (the worker file) on first use, and keeps the
// answer for good, a failure too: a PDF first opened with no internet stayed
// shut after the internet was back, until a reload (KAL-1048).

type PdfReader = { GlobalWorkerOptions: { workerSrc: string }; PDFWorker?: unknown };

const READER = "_setupFakeWorkerGlobal";
const watched = new WeakSet<object>();
const fetchReader = (src: string): Promise<{ WorkerMessageHandler: unknown }> =>
  import(/* webpackIgnore: true */ /* @vite-ignore */ src);

/** pdf.js keeps a reader that loaded, and asks again for one that did not. */
export function askAgainForPdfReader(pdfjs: PdfReader, load = fetchReader): void {
  const owner = pdfjs.PDFWorker as object | undefined;
  if (!owner || !(READER in owner) || watched.has(owner)) return;
  watched.add(owner);
  let kept: Promise<unknown> | null = null;
  let failed = 0;
  Object.defineProperty(owner, READER, {
    configurable: true,
    get() {
      if (kept) return kept;
      const here = (globalThis as { pdfjsWorker?: { WorkerMessageHandler?: unknown } }).pdfjsWorker?.WorkerMessageHandler;
      const src = pdfjs.GlobalWorkerOptions.workerSrc;
      // Chrome remembers a module that failed by its address.
      const asked = here
        ? Promise.resolve(here)
        : load(failed ? `${src}${src.includes("?") ? "&" : "?"}again=${failed}` : src).then((reader) => reader.WorkerMessageHandler);
      kept = asked;
      asked.catch(() => {
        if (kept === asked) kept = null;
        failed += 1;
      });
      return asked;
    },
  });
}
