import { deriveWalkthroughName } from "@walkthrough/shared";
import { desktopHooks, newWalkFailureReason, type NewWalkLinks, type StartedWalk } from "@/lib/desktop/desktop-app";
import { driveSourceOf } from "@/lib/drive-source";
import { UNSUPPORTED_AT_HOME, UNSUPPORTED_FILE } from "@/lib/plan-file-words";
import { linkProjectWalk } from "@/lib/suite/project-client";
import { sendPlanFromBrowser } from "@/lib/plans-cut-short";
import { shownReason } from "@/lib/upload-flow";
import { dismissToast, showToast } from "@/vendor/survey-viewer/src/utils/toast.js";
import { failureWords } from "@/vendor/survey-home/failureWords.js";

export type StartedDocument =
  /** `waiting`: it is on this computer until there is a connection. */
  | { ok: true; walkthroughId: string; name: string; waiting?: boolean }
  /** `retry` false: the file itself is the trouble, so trying again can't help. */
  | { ok: false; reason: string; retry: boolean };

/** Home's list comes from the server and is read again when Home is next shown
 * after a document was made. Not at once: the refresh would race the new
 * walk's tab opening (Walkthu #359). */
export const homeList = { stale: false };

export const waitingWords = (name: string) =>
  `\u201c${name}\u201d is on this computer. It uploads when you\u2019re back online.`;

/** The one toast that says a file is going up, and how far a long import has got. */
const UPLOAD_TOAST = "start-document";
export const sayUploading = (words: string) => showToast(words, "info", { id: UPLOAD_TOAST, duration: 0 });

type StartOptions = { userId: string; projectId?: string; onNote: (text: string) => void };

/**
 * Makes a document from a file: a plan (PDF, picture, Visio), an Excel
 * workbook, or a job file. Home's New / Import and a file dropped on an open
 * walk both come here. It never throws and opens nothing.
 */
export async function startDocument(file: File, options: StartOptions): Promise<StartedDocument> {
  try {
    return await makeDocument(file, options);
  } finally {
    dismissToast(UPLOAD_TOAST);
  }
}

async function makeDocument(file: File, { userId, projectId, onNote }: StartOptions): Promise<StartedDocument> {
  const name = deriveWalkthroughName({ fileName: file.name });
  if (/\.kvjob$/i.test(file.name)) {
    try {
      const { importLocalWalkthrough } = await import("@/lib/suite/import-walkthrough");
      return { ok: true, name, walkthroughId: await importLocalWalkthrough(file, userId, projectId, onNote, sayUploading) };
    } catch (error) {
      // A damaged file stays damaged.
      return { ok: false, reason: failureWords("Could not import the job file.", error), retry: !(error instanceof Error && error.name === "BadJobFile") };
    }
  }

  let plan = file;
  if (/\.xls[xm]$/i.test(file.name)) {
    try {
      const { excelReferencePdf } = await import("@/lib/excel-reference-pdf");
      plan = await excelReferencePdf(file);
    } catch (error) {
      // Its own words are about the file, which Retry can't change.
      if (error instanceof Error && /workbook/i.test(error.message)) return { ok: false, reason: error.message, retry: false };
      return { ok: false, reason: failureWords("Could not open the Excel workbook.", error), retry: true };
    }
  }

  // The desktop app keeps the walk on the computer when the server can't be reached.
  const drive = driveSourceOf(file);
  const start = desktopHooks.startWalk ?? ((plan: File, links?: NewWalkLinks): Promise<StartedWalk> => sendPlanFromBrowser(plan, userId, links));
  const result: StartedWalk = await start(plan, { projectId, drive }).catch(() => ({
    ok: false as const,
    reason: newWalkFailureReason("Couldn\u2019t upload this plan. Check your connection and try again."),
    code: "network" as const,
  }));
  if (!result.ok) {
    console.error("[upload] failed", { reason: result.reason, code: result.code });
    // A file Walkthru can't read stays unreadable.
    const hopeless = result.code === "unsupported_format" || result.code === "empty" || result.code === "too_large";
    return {
      ok: false,
      reason: result.reason === UNSUPPORTED_FILE ? UNSUPPORTED_AT_HOME : shownReason(result.reason),
      retry: !hopeless,
    };
  }
  const { walkthroughId } = result;
  if (result.waiting) return { ok: true, walkthroughId, name, waiting: true };

  if (projectId) {
    try {
      await linkProjectWalk(projectId, walkthroughId);
    } catch {
      onNote("The document was uploaded to Home. Could not link it to this project.");
    }
  }
  if (drive) {
    // A plan picked from OneDrive remembers its file, for Save back to
    // OneDrive. The walkthrough opens either way.
    const { floorId } = result;
    void import("@/app/actions/floor-drive-actions")
      .then(({ linkFloorDriveAction }) => linkFloorDriveAction(walkthroughId, floorId, drive))
      .catch(() => undefined);
  }
  return { ok: true, walkthroughId, name };
}
