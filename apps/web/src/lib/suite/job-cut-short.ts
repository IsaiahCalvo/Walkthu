import { cancelFloorAssetUploadAction, type NewWalkthroughIds } from "@/app/actions/walkthrough-upload-actions";
import { deleteWalkthroughsAction } from "@/app/actions/walkthrough-management-actions";
import { lineOf, makeNewWalkIds, newWalkRow, newWalkStore, planOfNewWalk, type NewWalk } from "@/lib/desktop/new-walk-store";
import { asOnlySender } from "@/lib/one-sender";
import { pageStays } from "@/lib/page-leaving";
import { serverReached } from "@/lib/server-watch";
import { createClient } from "@/utils/supabase/client";
import { WALKTHROUGH_DELETE_NOT_ALLOWED } from "@/lib/walkthrough-delete-copy";
import { showToast } from "@/vendor/survey-viewer/src/utils/toast.js";
import { failureWords } from "@/vendor/survey-home/failureWords.js";

// A job file coming in: pages, Nodes, photos and marks, one after the other. A
// page closed on the way left a part of it in the list for good, as
// "X (importing)" (KAL-1054). The file is kept on this device while it comes
// in. The next open of the app takes the part away and brings it all in.

/** Stands behind a walk's name until all of it is in. */
export const IMPORTING = " (importing)";
/** A file that takes the page down with it is not tried at every open. */
const MOST_TRIES = 2;

export type JobFile = {
  blob: Blob;
  userId: string;
  projectId?: string;
  /** A Plot job as Plot keeps it, and what it is called. */
  plot?: boolean;
  title?: string;
  /** The transfer or the Plot job it came from: the same link opened again takes over. */
  from?: string;
  onLeftOut?: (sentence: string) => void;
  onProgress?: (words: string) => void;
};
export type JobStart = { ids: NewWalkthroughIds; onNamed: (title: string) => void };
type KeptJob = NonNullable<NewWalk["job"]>;

/** Takes away what is there of a job. "done": all of it was in, or it was deleted by hand. "unknown": no answer. */
async function takePartAway({ id, userId, ids: { walkthroughId, floorId, assetId } }: NewWalk, job: KeptJob): Promise<"gone" | "done" | "unknown"> {
  const db = createClient();
  const { data: walk, error } = await db.from("walkthroughs").select("name").eq("id", walkthroughId).is("deleted_at", null).maybeSingle();
  if (error) return "unknown";
  if (!walk) return job.named ? "done" : "gone";
  if (job.named && !walk.name.endsWith(IMPORTING)) return "done";
  // Someone who opened the part may have worked in it: it stays beside the whole one.
  const { data: opened, error: noAnswer } = await db.from("walkthrough_opens").select("walkthrough_id").eq("walkthrough_id", walkthroughId).eq("user_id", userId).maybeSingle();
  if (noAnswer) return "unknown";
  if (opened) return "gone";
  // With its first page still on the way it is an upload to call off, not a walk to delete.
  const cancelled = job.named ? null : await cancelFloorAssetUploadAction({ walkthroughId, floorId, assetId }).catch(() => null);
  if (cancelled?.ok) return "gone";
  // Said first: a page closed right behind the delete still brings the job in.
  if (job.named) await newWalkStore.change(id, { job: { ...job, named: false } });
  const removed = await deleteWalkthroughsAction([walkthroughId]).catch(() => null);
  // A company's member may not delete a part that a colleague opened: it stays beside the whole one.
  return removed?.ok || removed?.reason === WALKTHROUGH_DELETE_NOT_ALLOWED ? "gone" : "unknown";
}

async function bringIn(file: JobFile, job: KeptJob, ids: NewWalkthroughIds, putAway: () => Promise<unknown>, named?: (title: string) => void) {
  const id = ids.walkthroughId;
  const kept = putAway().catch(() => undefined);
  try {
    const { importJobFile } = await import("./import-walkthrough");
    const walkthroughId = await importJobFile(file, {
      ids,
      onNamed: (title) => {
        named?.(title);
        void kept.then(() => newWalkStore.change(id, { job: { ...job, title, named: true } })).catch(() => undefined);
      },
    });
    await kept;
    await newWalkStore.remove(id).catch(() => undefined);
    return walkthroughId;
  } catch (error) {
    await kept;
    await pageStays();
    // The import takes its part away itself, if it can. The next open looks.
    // One brought in again with the connection gone waits for it instead.
    if (!named || serverReached()) {
      await newWalkStore.change(id, { deleted: true, bytes: new ArrayBuffer(0) }).catch(() => undefined);
    }
    throw error;
  }
}

/** Brings a job file in as a new walk and answers its id. */
export async function bringJobIn(file: JobFile): Promise<string> {
  const { blob, userId, projectId, plot, title, from } = file;
  if (from) await dropEarlier(userId, from).catch(() => undefined);
  const ids = makeNewWalkIds();
  const id = ids.walkthroughId;
  const job: KeptJob = { title, plot, from, tries: 0 };
  const keep = async () => newWalkStore.put(await newWalkRow(
    { file: blob instanceof File ? blob : new File([blob], title ?? "", { type: blob.type }), preview: null },
    { id, userId, ids, startedAt: new Date().toISOString(), inBrowser: true, job, ...(projectId ? { projectId } : {}) },
  ));
  // The id is new, so nothing else can be at it.
  return (await asOnlySender(lineOf(id), () => bringIn(file, job, ids, keep))) as string;
}

/** The same link opened again starts anew: what its last try left goes. */
async function dropEarlier(userId: string, from: string) {
  for (const row of await newWalkStore.of(userId, true)) {
    if (row.job?.from !== from) continue;
    await asOnlySender(lineOf(row.id), async () => {
      if ((await takePartAway(row, row.job!)) === "unknown") await newWalkStore.change(row.id, { deleted: true, bytes: new ArrayBuffer(0) });
      else await newWalkStore.remove(row.id);
    });
  }
}

/** Ends a job whose page was closed on the way. True when Home's list changed. */
export async function finishJob(row: NewWalk, job: KeptJob): Promise<boolean> {
  // The page that brings it in is open: it starts anew itself.
  if (job.from && window.location.search.includes(job.from)) return false;
  if (!(await newWalkStore.get(row.id))) return false;
  const part = await takePartAway(row, job);
  if (part === "unknown") return false;
  let name = job.title || row.fileName.replace(/\.kvjob$/i, "") || "The document";
  if (part === "done" || row.deleted || job.tries >= MOST_TRIES) {
    await newWalkStore.remove(row.id);
    if (part === "done" || row.deleted) return true;
    showToast(`“${name}” could not be imported to the end. Open the file again.`, "error");
    return true;
  }
  const ids = makeNewWalkIds();
  const next: KeptJob = { ...job, named: false, tries: job.tries + 1 };
  const { file: blob } = planOfNewWalk(row);
  let leftOut = "";
  const again = async () => {
    await newWalkStore.put({ ...row, id: ids.walkthroughId, ids, job: next });
    await newWalkStore.remove(row.id);
  };
  try {
    const file: JobFile = {
      blob, userId: row.userId, projectId: row.projectId, plot: job.plot, title: job.title,
      onLeftOut: (sentence) => { leftOut = `${leftOut} ${sentence}`; },
    };
    await asOnlySender(lineOf(ids.walkthroughId), () => bringIn(file, next, ids, again, (title) => { name = title; }));
    showToast(`“${name}” has finished importing.${leftOut}`, leftOut ? "info" : "success");
  } catch (error) {
    if (serverReached()) showToast(`“${name}”: ${failureWords("Could not import the job file.", error)}`, "error");
  }
  return true;
}
