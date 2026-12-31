import { failureWords } from "@/vendor/survey-home/failureWords.js";
import { fileNameFrom } from "@/components/viewer/export-download";
import { fetchWalkFile } from "@/lib/walk-file-source";
import type { MarkupBox } from "@/vendor/survey-viewer/src/suite/walkMarkup.js";
import { commentsLeftOutWarning, KVJOB_COMMENTS_LEFT_OUT_HEADER } from "./kvjob-comments-left-out";
import { KVJOB_MEDIA_LEFT_OUT_HEADER, mediaLeftOutWarning } from "./kvjob-media-left-out";
import { COPY_PARAM, KVJOB_NODES_LEFT_OUT_HEADER, nodesLeftOutWarning } from "./kvjob-nodes-left-out";
import { KVJOB_PLANS_LEFT_OUT_HEADER, plansLeftOutWarning } from "./kvjob-plans-left-out";
import { KVJOB_MARKS_LEFT_OUT_HEADER, KVJOB_REDACTIONS_HEADER, marksLeftOutWarning, REDACTIONS_PARAM } from "./kvjob-redactions";

const ZIP = "application/zip";

/**
 * A walk's job file, ready to send or save: what is under a redaction is cut
 * out of its pages first. Throws when the file can't be made, and when a
 * redaction can't be cut: the file must not go out then.
 */
export async function fetchJobFile(walkthroughId: string, wholeCopy = false): Promise<{ blob: Blob; name: string | null; left: string; notSent: string }> {
  const { response, notSent } = await fetchWalkFile(walkthroughId, `kvjob?${REDACTIONS_PARAM}=list${wholeCopy ? `&${COPY_PARAM}=whole` : ""}`);
  if (!response.ok) {
    throw new Error(response.status === 401 ? "Sign in, then try again." : failureWords("Could not make the job file", { status: response.status }));
  };
  const bytes = await response.arrayBuffer();
  const type = response.headers.get("content-type") ?? ZIP;
  // Rebuild the bytes as this realm's Blob: some runtimes (Node 22 under
  // jsdom) hand back a Blob from another realm that fails Blob checks.
  const blob = new Blob([response.headers.has(KVJOB_REDACTIONS_HEADER) ? await cutJobFile(bytes) : bytes], { type });
  return {
    blob,
    notSent,
    name: fileNameFrom(response.headers.get("content-disposition")),
    left: [
      plansLeftOutWarning(response.headers.get(KVJOB_PLANS_LEFT_OUT_HEADER)),
      nodesLeftOutWarning(response.headers.get(KVJOB_NODES_LEFT_OUT_HEADER)),
      marksLeftOutWarning(response.headers.get(KVJOB_MARKS_LEFT_OUT_HEADER)),
      mediaLeftOutWarning(response.headers.get(KVJOB_MEDIA_LEFT_OUT_HEADER)),
      commentsLeftOutWarning(response.headers.get(KVJOB_COMMENTS_LEFT_OUT_HEADER)),
    ].filter(Boolean).join(" "),
  };
}

type Cut = typeof import("@/vendor/survey-viewer/src/utils/cutRedactions.js").cutRedactions;

/** The job file with every listed box cut out of its page, and the list gone. */
export async function cutJobFile(file: ArrayBuffer | Uint8Array, cut?: Cut): Promise<Uint8Array<ArrayBuffer>> {
  const [{ default: JSZip }, cutRedactions] = await Promise.all([
    import("jszip"),
    cut ?? import("@/vendor/survey-viewer/src/utils/cutRedactions.js").then((module) => module.cutRedactions),
  ]);
  const zip = await JSZip.loadAsync(file);
  const { redactions, ...job } = JSON.parse(await zip.file("package.json")!.async("string")) as {
    redactions?: { file: string; boxes: MarkupBox[] }[];
  };
  if (!redactions?.length) throw new Error("The redactions in this walk could not be read.");
  for (const { file: path, boxes } of redactions) {
    const page = zip.file(path);
    if (!page) throw new Error("A page with redactions is missing from the job file.");
    zip.file(path, await cutRedactions(await page.async("uint8array"), [{ pageNumber: 1, boxes }]), { createFolders: false });
  }
  zip.file("package.json", JSON.stringify(job, null, 1));
  const out = await zip.generateAsync({ type: "arraybuffer", compression: "DEFLATE", compressionOptions: { level: 6 } });
  return new Uint8Array(out);
}
