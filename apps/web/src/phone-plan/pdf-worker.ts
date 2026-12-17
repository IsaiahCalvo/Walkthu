// pdf.js's worker thread for the phone plan page (KAL-953 step 2).
//
// The page runs from file:// inside the app's WebView. A module Worker from
// a file:// URL is refused on some WebViews (each file is its own origin),
// so the worker's source is read with XHR (file:// allows XHR where fetch
// doesn't) and started from a Blob URL, and pdf.js gets it as a port. If
// that fails too, pdf.js runs its worker on the page's own thread, slower
// but working.

type PdfjsWorkerModule = {
  GlobalWorkerOptions: { workerSrc: string; workerPort?: unknown };
  PDFWorker?: new (params?: Record<string, unknown>) => { destroy: () => void };
};

export type PhonePdfWorker = { destroy: () => void } | null;

export function readText(url: string, request: () => XMLHttpRequest = () => new XMLHttpRequest()): Promise<string> {
  return new Promise((resolve, reject) => {
    const xhr = request();
    xhr.open("GET", url, true);
    xhr.responseType = "text";
    xhr.onload = () => {
      // file:// answers status 0 with the file's text.
      if ((xhr.status === 0 || (xhr.status >= 200 && xhr.status < 300)) && xhr.responseText) resolve(xhr.responseText);
      else reject(new Error(`Worker ${xhr.status}`));
    };
    xhr.onerror = () => reject(new Error("Worker read failed"));
    xhr.send();
  });
}

/**
 * True when a PDF address is a file on the phone (or a blob the page made):
 * read whole. A signed link online streams in ranges, even though the page
 * itself always runs from a file.
 */
export function isLocalPdf(url: string): boolean {
  return /^(file|blob):/i.test(url);
}

/** True when the page itself runs from a file (the app's bundled copy). */
export function runsFromFile(location: Pick<Location, "protocol"> = globalThis.location): boolean {
  return location?.protocol === "file:";
}

export async function startPhonePdfWorker(pdfjs: PdfjsWorkerModule): Promise<PhonePdfWorker> {
  if (!pdfjs.PDFWorker) return null;
  const workerSrc = pdfjs.GlobalWorkerOptions.workerSrc;
  if (!runsFromFile() || !workerSrc) {
    return new pdfjs.PDFWorker({ name: "walkthru-phone-plan" });
  }
  try {
    const source = await readText(new URL(workerSrc, globalThis.location.href).href);
    const blobUrl = URL.createObjectURL(new Blob([source], { type: "text/javascript" }));
    const port = new Worker(blobUrl, { type: "module", name: "walkthru-phone-plan" });
    const worker = new pdfjs.PDFWorker({ name: "walkthru-phone-plan", port });
    return {
      destroy() {
        worker.destroy();
        port.terminate();
        URL.revokeObjectURL(blobUrl);
      },
    };
  } catch {
    return new pdfjs.PDFWorker({ name: "walkthru-phone-plan" });
  }
}
