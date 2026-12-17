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

export type DownloadNotice = (notice: { kind?: "error"; text: string }) => void;

export async function downloadWalkthroughs(
  docs: ReadonlyArray<{ id: string; name: string }>,
  notify?: DownloadNotice,
  fetchImpl: typeof fetch = fetch,
): Promise<{ done: number; failed: number }> {
  let done = 0;
  let failed = 0;
  for (const [index, doc] of docs.entries()) {
    if (docs.length > 1) notify?.({ text: `Downloading ${index + 1} of ${docs.length}…` });
    try {
      const response = await fetchImpl(walkthroughDownloadUrl(doc.id), { cache: "no-store" });
      if (!response.ok) throw new Error(String(response.status));
      const blob = await response.blob();
      saveBlob(blob, fileNameFrom(response.headers.get("content-disposition")) ?? `${doc.name}.pdf`);
      done += 1;
    } catch {
      failed += 1;
    }
  }
  if (failed) {
    notify?.({
      kind: "error",
      text: docs.length === 1
        ? `Couldn’t download ${docs[0].name}. Try again.`
        : `Couldn’t download ${failed} of ${docs.length} documents. Try again.`,
    });
  } else if (docs.length > 1) {
    notify?.({ text: `Downloaded ${done} documents` });
  }
  return { done, failed };
}
