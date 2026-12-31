import { deriveWalkthroughName } from "@walkthrough/shared";
import { linkFloorDriveAction } from "@/app/actions/floor-drive-actions";
import { cancelFloorAssetUploadAction } from "@/app/actions/walkthrough-upload-actions";
import { desktopHooks, type NewWalkLinks } from "@/lib/desktop/desktop-app";
import { makeNewWalkIds, newWalkRow, newWalkStore, planOfNewWalk, type NewWalk } from "@/lib/desktop/new-walk-store";
import { asOnlySender } from "@/lib/one-sender";
import { serverReached, subscribeServerReached } from "@/lib/server-watch";
import { linkProjectWalk } from "@/lib/suite/project-client";
import { readyPlan, saveNewWalkPages, sendNewWalkthrough, type UploadResult } from "@/lib/upload-flow";
import { showToast } from "@/vendor/survey-viewer/src/utils/toast.js";

// A new plan going up from a browser. The walk is made on the server before
// its file is there, so a page closed on the way left an empty document in the
// list, and the plan had to be picked again (KAL-1054). The plan is kept on
// this device while it goes up, under ids made here, and the next open of the
// app sends it under the same ids. The desktop app does so in new-walks.ts.

const FIRST_LOOK_MS = 1500;
/** Held while a plan is on its way, so another tab leaves it alone. */
const lineOf = (id: string) => `new-walk:${id}`;

async function cancel({ id, ids }: Pick<NewWalk, "id" | "ids">) {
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
    if (looking || stopped || desktopHooks.startWalk || !serverReached()) return;
    looking = true;
    try {
      for (const walk of await newWalkStore.of(userId, true)) {
        if (stopped) return;
        if ((await asOnlySender(lineOf(walk.id), () => finish(walk))) !== true) continue;
        showToast(`“${deriveWalkthroughName({ fileName: walk.fileName })}” has finished uploading.`, "success");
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
