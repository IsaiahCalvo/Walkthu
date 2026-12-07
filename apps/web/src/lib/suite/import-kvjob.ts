import JSZip from "jszip";
import { PDFDocument } from "pdf-lib";
import { z } from "zod";
import { SUITE_UUID } from "./suite-transfer";

const MB = 1024 * 1024;
const position = z.object({ x: z.number().finite().min(0).max(1), y: z.number().finite().min(0).max(1) });
const pin = z.object({
  pageId: z.string().min(1),
  tag: z.string().max(250),
  position,
  suiteId: z.string().nullish(),
  library: z.object({ categoryName: z.string().max(200) }).nullish(),
  location: z.string().max(250).nullish(),
});
const page = z.object({
  pageId: z.string().min(1),
  file: z.string().regex(/\.pdf$/i),
  title: z.string().max(200),
  pageIndex: z.number().int().nonnegative().optional(),
});
const manifest = z.object({
  format: z.literal("kalvoe.job"),
  version: z.literal(1),
  sourceApp: z.enum(["plot", "survey", "walkthru"]),
  job: z.object({ name: z.string().trim().min(1).max(200) }),
  pages: z.array(page).min(1).max(500),
  items: z.array(pin).max(50_000).default([]),
  annotations: z.array(z.unknown()).max(50_000).default([]),
});

export type ImportPin = z.infer<typeof pin>;
export type ImportPage = { title: string; file: File; pins: ImportPin[] };

function boundedBytes(entry: JSZip.JSZipObject, limit: number): Promise<Uint8Array<ArrayBuffer>> {
  // JSZip exposes this in browsers, but its types only cover nodeStream.
  type Stream = {
    on(event: "data", listener: (chunk: Uint8Array) => void): void;
    on(event: "error", listener: (error: Error) => void): void;
    on(event: "end", listener: () => void): void;
    pause(): void;
    resume(): void;
  };
  return new Promise((resolve, reject) => {
    const chunks: Uint8Array[] = [];
    let total = 0;
    const stream = (entry as JSZip.JSZipObject & { internalStream(type: "uint8array"): Stream }).internalStream("uint8array");
    stream.on("data", (chunk) => {
      total += chunk.byteLength;
      if (total > limit) {
        stream.pause();
        reject(new Error("A file in this job package is too large."));
        return;
      }
      chunks.push(chunk);
    });
    stream.on("error", reject);
    stream.on("end", () => {
      const data = new Uint8Array(total);
      let offset = 0;
      for (const chunk of chunks) {
        data.set(chunk, offset);
        offset += chunk.length;
      }
      resolve(data);
    });
    stream.resume();
  });
}

export async function parseImportKvjob(blob: Blob) {
  const zip = await JSZip.loadAsync(await blob.arrayBuffer());
  const entry = zip.file("manifest.json") ?? zip.file("package.json");
  if (!entry) throw new Error("The job package has no manifest.");
  const data = manifest.parse(JSON.parse(new TextDecoder().decode(await boundedBytes(entry, 12 * MB))));
  const pages = new Map<string, ImportPage>();
  let remaining = 200 * MB;
  const pdfs = new Map<string, { bytes: Uint8Array<ArrayBuffer>; document: PDFDocument }>();
  for (const sheet of data.pages) {
    if (pages.has(sheet.pageId) || sheet.file.split("/").some((part) => !part || part === "." || part === "..") ||
        sheet.file.includes("\\")) throw new Error("Invalid sheet reference in the job package.");
    let pdf = pdfs.get(sheet.file);
    if (!pdf) {
      const entry = zip.file(sheet.file);
      if (!entry || (entry.unsafeOriginalName && entry.unsafeOriginalName !== sheet.file)) {
        throw new Error(`Missing PDF for ${sheet.title || sheet.pageId}.`);
      }
      const bytes = await boundedBytes(entry, Math.min(remaining, 100 * MB));
      const document = await PDFDocument.load(bytes).catch(() => {
        throw new Error(`${sheet.title || sheet.pageId} is not a readable PDF.`);
      });
      remaining -= bytes.length;
      pdf = { bytes, document };
      pdfs.set(sheet.file, pdf);
    }
    const pageIndex = sheet.pageIndex ?? 0;
    const pageCount = pdf.document.getPageCount();
    if (pageIndex >= pageCount) throw new Error("A sheet refers to a missing PDF page.");
    let bytes: Uint8Array<ArrayBuffer> = pdf.bytes;
    let title = sheet.title.trim() || `Sheet ${pages.size + 1}`;
    if (pageCount > 1) {
      // A Survey document can be referenced by several sheets in the manifest.
      const single = await PDFDocument.create();
      const [copied] = await single.copyPages(pdf.document, [pageIndex]);
      single.addPage(copied);
      bytes = new Uint8Array(await single.save());
      title = `${title.slice(0, 184)} · Page ${pageIndex + 1}`;
    }
    pages.set(sheet.pageId, { title, file: new File([bytes], `${title.replace(/[\\/]/g, "_")}.pdf`, { type: "application/pdf" }), pins: [] });
  }
  const points = data.annotations.flatMap((annotation) => {
    const candidate = pin.safeParse(annotation);
    return candidate.success ? [candidate.data] : [];
  });
  for (const item of [...data.items, ...points]) {
    const sheet = pages.get(item.pageId);
    if (!sheet) throw new Error("A device refers to a missing sheet.");
    sheet.pins.push({ ...item, suiteId: item.suiteId && SUITE_UUID.test(item.suiteId) ? item.suiteId : undefined });
  }
  return { title: data.job.name, sourceApp: data.sourceApp, pages: Array.from(pages.values()) };
}
