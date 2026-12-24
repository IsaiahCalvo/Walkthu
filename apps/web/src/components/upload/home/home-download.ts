"use client";

import { fileNameFrom, saveBlob } from "@/components/viewer/export-download";

/**
 * Home's Download (KAL-907 round 4): a walkthrough's plan file, the PDF (or
 * picture) it was made from, from /api/walkthroughs/[id]/download. Several
 * picked documents download one after another, as Survey's do.
 */
export function walkthroughDownloadUrl(id: string): string {
  return `/api/walkthroughs/${encodeURIComponent(id)}/download`;
}

export type DownloadNotice = (notice: { kind?: "error"; text: string; duration?: number; replaces: string }) => void;

/** One job, one toast: "Making…" stays until "Downloaded" takes its place. */
const HOME_DOWNLOAD_TOAST = "home-download";

const NOT_A_PDF = /\.(?:png|jpe?g|webp|hei[cf]|vsdx|zip)$/i;

/** Survey's and Plot's words on Home (KAL-1001, E43): what it is making, then
 * that it is done. Home stays on screen the whole time. */
export async function downloadWalkthroughs(
  docs: ReadonlyArray<{ id: string; name: string }>,
  notify?: DownloadNotice,
  fetchImpl: typeof fetch = fetch,
): Promise<{ done: number; failed: number }> {
  const say = (text: string, rest: { kind?: "error"; duration?: number } = {}) =>
    notify?.({ text, replaces: HOME_DOWNLOAD_TOAST, ...rest });
  let done = 0;
  let failed = 0;
  let pdfs = 0;
  for (const [index, doc] of docs.entries()) {
    const name = doc.name.replace(/\.pdf$/i, "");
    say(`Making ${name}’s PDF${docs.length > 1 ? ` (${index + 1} of ${docs.length})` : ""}…`, { duration: 0 });
    try {
      const response = await fetchImpl(walkthroughDownloadUrl(doc.id), { cache: "no-store" });
      if (!response.ok) throw new Error(String(response.status));
      const blob = await response.blob();
      const fileName = fileNameFrom(response.headers.get("content-disposition")) ?? `${doc.name}.pdf`;
      saveBlob(blob, fileName);
      done += 1;
      // A walk made from a picture downloads that picture.
      if (!NOT_A_PDF.test(fileName)) pdfs += 1;
    } catch {
      failed += 1;
    }
  }
  if (failed) {
    say(docs.length === 1
      ? `Couldn’t download ${docs[0].name}. Try again.`
      : `Couldn’t download ${failed} of ${docs.length} documents. Try again.`, { kind: "error" });
  } else if (docs.length) {
    const what = pdfs === done ? "PDF" : "file";
    say(done === 1 ? `Downloaded the ${what}` : `Downloaded ${done} ${what}s`);
  }
  return { done, failed };
}
