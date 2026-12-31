import { deriveWalkthroughName } from "@walkthrough/shared";
import { linkFloorDriveAction } from "@/app/actions/floor-drive-actions";
import { cancelExistingFloorAssetUploadAction, cancelFloorAssetUploadAction } from "@/app/actions/walkthrough-upload-actions";
import type { NewWalkLinks } from "@/lib/desktop/desktop-app";
import { lineOf, makeNewWalkIds, newWalkRow, newWalkStore, planOfNewWalk, type NewWalk } from "@/lib/desktop/new-walk-store";
import { asOnlySender } from "@/lib/one-sender";
import { pageAccount } from "@/lib/page-account";
import { dispatchWalkthroughEvent } from "@/lib/walkthrough-events";
import { pageStays } from "@/lib/page-leaving";
import { serverReached, subscribeServerReached } from "@/lib/server-watch";
import { finishJob } from "@/lib/suite/job-cut-short";
import { linkProjectWalk } from "@/lib/suite/project-client";
import { readyPlan, saveNewWalkPages, sendNewWalkthrough, uploadFloorPlanToWalkthrough, type UploadResult } from "@/lib/upload-flow";
import { createClient } from "@/utils/supabase/client";
import { showToast } from "@/vendor/survey-viewer/src/utils/toast.js";

// A new plan going up from a browser. The walk is made on the server before
// its file is there, so a page closed on the way left an empty document in the
// list, and the plan had to be picked again (KAL-1054). The plan is kept on
// this device while it goes up, under ids made here, and the next open of the
// app sends it under the same ids. The desktop app does so in new-walks.ts.

const FIRST_LOOK_MS = 1500;
async function cancel({ id, ids }: Pick<NewWalk, "id" | "ids">) {
  await pageStays();
  try {
    await cancelFloorAssetUploadAction({ walkthroughId: id, floorId: ids.floorId, assetId: ids.assetId });
    await newWalkStore.remove(id);
  } catch {
    // No answer: what is left of it is taken away at the next open.
    await newWalkStore.change(id, { deleted: true }).catch(() => undefined);
  }
}

export async function sendPlanFromBrowser(
  file: File,
  userId: string,
  { projectId, drive }: NewWalkLinks = {},
): Promise<UploadResult> {
  const plan = await readyPlan(file);
  if ("reason" in plan) return plan;
  const ids = makeNewWalkIds();
  const id = ids.walkthroughId;
  const send = async () => {
    const kept = newWalkRow(plan, {
      id,
      userId,
      ids,
      startedAt: new Date().toISOString(),
      inBrowser: true,
      ...(projectId ? { projectId } : {}),
      ...(drive ? { drive } : {}),
    })
      .then(newWalkStore.put)
      // No room for it: it goes up all the same.
      .catch(() => undefined);
    const sent = await sendNewWalkthrough(plan, { ids });
    await kept;
    if (!sent.ok) await cancel({ id, ids });
    else {
      await newWalkStore.remove(id).catch(() => undefined);
      saveNewWalkPages(plan.file, ids);
    }
    return sent;
  };
  // The id is new, so nothing else can be sending it.
  return (await asOnlySender(lineOf(id), send)) as UploadResult;
}

/** Takes the floor of a plan that never got there away again. */
async function cancelAdded({ id, ids }: Pick<NewWalk, "id" | "ids">) {
  await pageStays();
  try {
    await cancelExistingFloorAssetUploadAction({ walkthroughId: ids.walkthroughId, floorId: ids.floorId, assetId: ids.assetId });
    await newWalkStore.remove(id);
  } catch {
    await newWalkStore.change(id, { deleted: true }).catch(() => undefined);
  }
}

type AddedPlan = { walkthroughId: string; floorName: string; levelIndex: number; file: File };

/** A plan file added to a walk that is there already, kept while it goes up as a new one is. */
export async function addPlanToWalk({ walkthroughId, floorName, levelIndex, file }: AddedPlan): Promise<UploadResult> {
  const userId = pageAccount();
  if (!userId) return uploadFloorPlanToWalkthrough({ walkthroughId, floorName, levelIndex, file });
  const ids = { ...makeNewWalkIds(), walkthroughId };
  const id = ids.floorId;
  const send = async () => {
    const kept = newWalkRow({ file, preview: null }, {
      id, userId, ids, startedAt: new Date().toISOString(), inBrowser: true, added: { floorName, levelIndex },
    })
      .then(newWalkStore.put)
      .catch(() => undefined);
    const sent = await uploadFloorPlanToWalkthrough({ walkthroughId, floorName, levelIndex, file, ids });
    await kept;
    if (sent.ok) await newWalkStore.remove(id).catch(() => undefined);
    else await cancelAdded({ id, ids });
    return sent;
  };
  return (await asOnlySender(lineOf(id), send)) as UploadResult;
}

/** As `finish`, for a plan added to a walk. A floor's ids work once, so it goes up under new ones. */
async function finishAdded(walk: NewWalk, added: NonNullable<NewWalk["added"]>): Promise<boolean> {
  if (!(await newWalkStore.get(walk.id))) return false;
  const { walkthroughId, floorId, assetId } = walk.ids;
  const gone = await cancelExistingFloorAssetUploadAction({ walkthroughId, floorId, assetId });
  if (!gone.ok) {
    const { data, error } = await createClient().from("floors").select("active_asset_id").eq("id", floorId).maybeSingle();
    if (error) return false;
    // It got there, and only the answer was lost.
    if (data?.active_asset_id) {
      await newWalkStore.remove(walk.id);
      return false;
    }
  }
  if (walk.deleted) {
    await newWalkStore.remove(walk.id);
    return false;
  }
  const ids = { ...makeNewWalkIds(), walkthroughId };
  const sent = await asOnlySender(lineOf(ids.floorId), async () => {
    await newWalkStore.put({ ...walk, id: ids.floorId, ids });
    await newWalkStore.remove(walk.id);
    const { file } = planOfNewWalk(walk);
    const result = await uploadFloorPlanToWalkthrough({ walkthroughId, ...added, file, ids });
    // With no answer it stays for the next look.
    if (result.ok || result.code !== "network") await newWalkStore.remove(ids.floorId);
    return result;
  });
  if (sent === "busy" || sent.ok) return sent !== "busy";
  if (sent.code !== "network") showToast(`“${walk.fileName}”: ${sent.reason}`, "error");
  return false;
}

/** True when the walk is there now. */
async function finish(walk: NewWalk): Promise<boolean> {
  // Another tab may have ended it since the list was read.
  if (!(await newWalkStore.get(walk.id))) return false;
  if (walk.deleted) {
    await cancel(walk);
    return false;
  }
  const plan = planOfNewWalk(walk);
  const sent = await sendNewWalkthrough(plan, { ids: walk.ids });
  if (!sent.ok) {
    if (sent.code === "network") return false;
    if (sent.code === "gone") await newWalkStore.remove(walk.id);
    else {
      await cancel(walk);
      showToast(`“${walk.fileName}”: ${sent.reason}`, "error");
    }
    return false;
  }
  await newWalkStore.remove(walk.id);
  saveNewWalkPages(plan.file, walk.ids);
  if (walk.drive) void linkFloorDriveAction(walk.id, walk.ids.floorId, walk.drive).catch(() => undefined);
  if (walk.projectId) {
    await linkProjectWalk(walk.projectId, walk.id).catch(() =>
      showToast("The document was uploaded to Home. Could not link it to this project.", "error"),
    );
  }
  return true;
}

/** Sends what a closed page left on its way; `made` once some of it is there. */
export function finishPlansCutShort(userId: string, made: () => void): () => void {
  let stopped = false;
  let looking = false;
  async function look() {
    if (looking || stopped || !serverReached()) return;
    looking = true;
    try {
      for (const walk of await newWalkStore.of(userId, true)) {
        if (stopped) return;
        if (walk.job) {
          if ((await asOnlySender(lineOf(walk.id), () => finishJob(walk, walk.job!))) === true) made();
          continue;
        }
        if ((await asOnlySender(lineOf(walk.id), () => (walk.added ? finishAdded(walk, walk.added) : finish(walk)))) !== true) continue;
        const name = walk.added?.floorName ?? deriveWalkthroughName({ fileName: walk.fileName });
        showToast(`“${name}” has finished uploading.`, "success");
        // An open walk takes the page in; Home reads its list again.
        if (walk.added) dispatchWalkthroughEvent("walkthrough.content.reload", { walkthroughId: walk.ids.walkthroughId });
        made();
      }
    } catch (error) {
      console.warn("[plans] couldn’t finish an upload", error);
    } finally {
      looking = false;
    }
  }
  const first = window.setTimeout(() => void look(), FIRST_LOOK_MS);
  const back = subscribeServerReached(() => void look());
  return () => {
    stopped = true;
    window.clearTimeout(first);
    back();
  };
}
