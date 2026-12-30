"use client";

import { fileNameFrom, saveBlob } from "@/components/viewer/export-download";
import { unplannedFailureWords } from "@/lib/unplanned-failure-words";
import { failureWords } from "@/vendor/survey-home/failureWords.js";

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
  let lastFailure: unknown;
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
    } catch (caught) {
      failed += 1;
      lastFailure = caught;
    }
  }
  if (failed) {
    say(docs.length === 1
      ? unplannedFailureWords(`Couldn’t download ${docs[0].name}`, lastFailure)
      : unplannedFailureWords(`Couldn’t download ${failed} of ${docs.length} documents`, lastFailure), { kind: "error" });
  } else if (docs.length) {
    const what = pdfs === done ? "PDF" : "file";
    say(done === 1 ? `Downloaded the ${what}` : `Downloaded ${done} ${what}s`);
  }
  return { done, failed };
}

/** A name Windows, macOS and zip readers all accept, as Survey's safeZipName. */
const zipSafe = (name: string, fallback: string) =>
  // eslint-disable-next-line no-control-regex
  name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, " ").replace(/\s+/g, " ").trim().slice(0, 120).trim() || fallback;

/** "plan.pdf", then "plan (2).pdf". */
function unusedName(taken: Set<string>, name: string): string {
  const dot = name.lastIndexOf(".");
  const [stem, end] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ""];
  let next = name;
  for (let n = 2; taken.has(next.toLowerCase()); n += 1) next = `${stem} (${n})${end}`;
  taken.add(next.toLowerCase());
  return next;
}

/** A project's Export: every file in one zip, "Oak Street (8 items).zip", as in Survey. */
export async function exportProjectZip(
  project: { name: string },
  docs: ReadonlyArray<{ id: string; name: string }>,
  notify?: DownloadNotice,
  fetchImpl: typeof fetch = fetch,
): Promise<{ done: number; failed: string[] }> {
  const say = (text: string, rest: { kind?: "error"; duration?: number } = {}) =>
    notify?.({ text, replaces: HOME_DOWNLOAD_TOAST, ...rest });
  const { default: JSZip } = await import("jszip");
  const zip = new JSZip();
  const taken = new Set<string>();
  const failed: string[] = [];
  let trouble: unknown = null;
  for (const [index, doc] of docs.entries()) {
    say(`Adding file ${index + 1} of ${docs.length}…`, { duration: 0 });
    try {
      const response = await fetchImpl(walkthroughDownloadUrl(doc.id), { cache: "no-store" });
      if (!response.ok) throw Object.assign(new Error(String(response.status)), { status: response.status });
      const name = fileNameFrom(response.headers.get("content-disposition")) ?? `${doc.name}.pdf`;
      zip.file(unusedName(taken, zipSafe(name, "Untitled.pdf")), await response.arrayBuffer());
    } catch (caught) {
      trouble = caught;
      failed.push(doc.name);
    }
  }
  const done = taken.size;
  if (!done) {
    say(failureWords(`Couldn’t export ${project.name}`, trouble, { alwaysSay: true }), { kind: "error" });
    return { done, failed };
  }
  say("Packing the zip…", { duration: 0 });
  const fileName = `${zipSafe(project.name, "Project")} (${done} ${done === 1 ? "item" : "items"}).zip`;
  saveBlob(await zip.generateAsync({ type: "blob" }), fileName);
  if (failed.length) {
    const names = failed.length > 3 ? `${failed.slice(0, 3).join(", ")} and ${failed.length - 3} more` : failed.join(", ");
    say(`Exported ${fileName} without ${names}. Try again for ${failed.length === 1 ? "it" : "them"}.`, { kind: "error" });
  } else say(`Exported ${fileName}`);
  return { done, failed };
}
