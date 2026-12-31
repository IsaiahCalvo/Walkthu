// Taking a picked PDF into this device's own store, for the no-account Home
// (KAL-666, KAL-1001). The words are Survey's (src/home/pdfPickCheck.js).

import { looksLikePdf } from "@/lib/device-cache/pdf-byte-cache";
import { newDeviceWalkthrough, type DeviceWalkthrough } from "@/lib/device-walkthrough/model";
import { DEVICE_WALKTHROUGH_MAX_BYTES, addDeviceWalkthrough } from "@/lib/device-walkthrough/store";
import { pdfWorkerUrl, pdfjsFontOptions } from "@/lib/pdfjs-assets";
import { askAgainForPdfReader } from "@/lib/pdf-reader";
import { browserKeepsNothing } from "@/vendor/survey-home/browserKeepsNothing.js";

const MAX_MB = Math.round(DEVICE_WALKTHROUGH_MAX_BYTES / (1024 * 1024));
export const EMPTY_FILE = "This file is empty.";
export const TOO_BIG_FILE = `This PDF is over ${MAX_MB} MB, the most this browser keeps in one file. Split it or make it smaller.`;
export const LOCKED_PDF = "This PDF is locked with a password, and Walkthru can’t open it yet. Remove the password, then add it again.";
export const DAMAGED_PDF = "Walkthru can’t read that PDF. It may be damaged. Open it in a PDF viewer, save it again, and try that copy.";
export const NOT_KEPT = "This browser would not keep the file. Free some space, or leave private browsing, and try again.";
export const KEEPS_NOTHING = "This browser is set to keep no site data, so it can’t keep a file. Allow site data for this site in the browser’s settings, then load the page again.";
export const NOT_READ = "Walkthru couldn’t read that file. Try again.";

/** What the no-account Home takes: a PDF, and what Walkthru can turn into one, as Survey does (KAL-1016). */
export const DEVICE_PLAN_ACCEPT = "application/pdf,.pdf,.vsdx,.xlsx,.xlsm,.jpg,.jpeg,.png,.webp,.heic,.heif";

export function isPlanPick(file: Pick<File, "name" | "type">): boolean {
  return file.type === "application/pdf" || /\.(pdf|vsdx|xls[xm]|jpe?g|png|webp|heic|heif)$/i.test(file.name);
}

/** The picked plan as a PDF, the one kind this device keeps. A PDF comes back untouched. */
export async function planAsPdf(picked: File): Promise<{ file: File } | { error: string }> {
  if (picked.size === 0) return { error: EMPTY_FILE };
  if (picked.type === "application/pdf" || /\.pdf$/i.test(picked.name)) return { file: picked };
  if (picked.size > DEVICE_WALKTHROUGH_MAX_BYTES) return { error: `This file is over ${MAX_MB} MB, the most this browser keeps in one file.` };
  if (/\.xls[xm]$/i.test(picked.name)) {
    try {
      const { excelReferencePdf } = await import("@/lib/excel-reference-pdf");
      return { file: await excelReferencePdf(picked) };
    } catch (error) {
      // Its own words are about the workbook.
      return { error: error instanceof Error && /workbook/i.test(error.message) ? error.message : NOT_READ };
    }
  }
  try {
    const { planToStore } = await import("@/lib/plan-to-store");
    const plan = await planToStore(picked);
    if ("error" in plan || /\.pdf$/i.test(plan.file.name)) return plan;
    const { picturePlanPdf } = await import("@/lib/pdf-export/picture-plan");
    const format = /\.png$/i.test(plan.file.name) ? "png" : "jpeg";
    const bytes = await picturePlanPdf(new Uint8Array(await plan.file.arrayBuffer()), format);
    return { file: new File([bytes as BlobPart], picked.name.replace(/\.[^.]*$/, ".pdf"), { type: "application/pdf" }) };
  } catch {
    return { error: NOT_READ };
  }
}

/** What was left out of a pick or a drop, or null when all could be added. */
export function skippedFilesText(skipped: readonly Pick<File, "name">[]): string | null {
  if (skipped.length === 0) return null;
  if (skipped.length === 1 && /\.xls$/i.test(skipped[0].name)) return `“${skipped[0].name}” is the old .xls kind. Save it from Excel as .xlsx and try that copy.`;
  return skipped.length === 1
    ? `Only PDFs, photos, Excel workbooks and Visio drawings can be added. “${skipped[0].name}” was skipped.`
    : `Only PDFs, photos, Excel workbooks and Visio drawings can be added. ${skipped.length} files were skipped.`;
}

/** Why pdf.js refused the file, or null when the trouble says nothing about
 * the file itself (the reader could not load), so it is not turned away. */
export function refusalFor(error: unknown): string | null {
  const { name, message } = (error ?? {}) as { name?: unknown; message?: unknown };
  if (name === "PasswordException") return LOCKED_PDF;
  if (name === "InvalidPDFException" || /no readable pages/i.test(String(message ?? ""))) return DAMAGED_PDF;
  return null;
}

async function pdfRefusal(bytes: ArrayBuffer): Promise<string | null> {
  try {
    const { pdfjs } = await import("react-pdf");
    pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
    askAgainForPdfReader(pdfjs);
    // pdf.js hands the bytes to its worker, so it gets a copy.
    const task = pdfjs.getDocument({ ...pdfjsFontOptions, data: new Uint8Array(bytes.slice(0)) });
    try {
      const document = await task.promise;
      return document.numPages > 0 ? null : DAMAGED_PDF;
    } finally {
      void task.destroy();
    }
  } catch (error) {
    return refusalFor(error);
  }
}

export type KeptFile = { ok: true; file: DeviceWalkthrough } | { ok: false; reason: string };

/** Checks one PDF and keeps it on this device. Never throws. */
export async function keepPickedPdf(picked: File): Promise<KeptFile> {
  if (picked.size === 0) return { ok: false, reason: EMPTY_FILE };
  if (picked.size > DEVICE_WALKTHROUGH_MAX_BYTES) return { ok: false, reason: TOO_BIG_FILE };
  let bytes: ArrayBuffer;
  try {
    bytes = await picked.arrayBuffer();
  } catch {
    return { ok: false, reason: NOT_READ };
  }
  const reason = looksLikePdf(new Uint8Array(bytes)) ? await pdfRefusal(bytes) : DAMAGED_PDF;
  if (reason) return { ok: false, reason };
  const file = newDeviceWalkthrough({
    id: crypto.randomUUID(),
    floorId: crypto.randomUUID(),
    assetId: crypto.randomUUID(),
    filename: picked.name || "Untitled.pdf",
    size: bytes.byteLength,
  });
  return (await addDeviceWalkthrough(file, bytes)) ? { ok: true, file } : { ok: false, reason: browserKeepsNothing() ? KEEPS_NOTHING : NOT_KEPT };
}

/** The made-up floor plan behind "Try a sample drawing" (Survey's). */
export async function sampleDrawing(): Promise<File | null> {
  try {
    const response = await fetch("/sample-floor-plan.pdf");
    if (!response.ok) return null;
    return new File([await response.blob()], "Sample floor plan.pdf", { type: "application/pdf" });
  } catch {
    return null;
  }
}
