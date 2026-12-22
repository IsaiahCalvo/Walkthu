// Keeps a walk on the phone while the web screens show it (KAL-966). The
// phone's own screens fill the phone's store as they open a walk; behind the
// web screens they never open, so the store is filled here instead and the
// walk is there when the signal is gone.
import { isMobileFeatureOn } from "@/lib/releaseChannel";
import { planIsPhoto, savePlanPagesForOffline } from "@/lib/planImage";
import { remoteWalkLayout } from "@/lib/walkLayout";
import { cacheFirstFloor, listCachedWalkthroughs, listPlanMarks, storePlanMarks } from "@/storage/localDatabase";
import { cacheRemoteWalkthroughs, refreshWalkthroughNodes, refreshWalkthroughPhotos } from "./syncQueue";
import { REMOTE_MARK_PAGE_SIZE, remoteMarks } from "./remoteMarks";

type Walk = { userId: string; walkthroughId: string };

async function keepMarks({ userId, walkthroughId }: Walk) {
  const versions = new Map((await listPlanMarks(userId, walkthroughId)).map((mark) => [mark.id, mark.version]));
  for (let offset = 0; ; offset += REMOTE_MARK_PAGE_SIZE) {
    const rows = await remoteMarks(walkthroughId, offset);
    // Marks changed on the phone and not sent yet stay: storePlanMarks skips them.
    const newer = rows.filter((mark) =>
      mark.walkthrough_id === walkthroughId && mark.version > (versions.get(mark.id) ?? -1));
    if (newer.length) await storePlanMarks(userId, newer);
    if (rows.length < REMOTE_MARK_PAGE_SIZE) return;
  }
}

async function keepPlans({ userId, walkthroughId }: Walk, mayGoOn: () => boolean) {
  const layout = await remoteWalkLayout(userId, walkthroughId);
  if (!layout) throw new Error("The walk's floors could not be read.");
  await layout.keep();
  if (layout.floors[0]) await cacheFirstFloor(walkthroughId, userId, layout.floors[0].id);
  let missing = false;
  for (const floor of layout.floors) {
    if (!mayGoOn()) throw new Error("Stopped before every floor was saved.");
    const pages = await savePlanPagesForOffline(floor.id);
    if (pages.cached < pages.total) missing = true;
    if (!floor.active_asset_id || !isMobileFeatureOn("phone-plan-engine")) continue;
    const photo = await planIsPhoto(floor.id);
    if (photo === null) continue;
    if (!mayGoOn()) throw new Error("Stopped before every floor was saved.");
    const { planSource } = await import("@/lib/planSource");
    const source = await planSource({ userId, walkthroughId, floorId: floor.id, assetId: floor.active_asset_id, photo });
    // A PDF too large for the page is drawn from its pictures, so it is not missing.
    if (source.kind === "none" ? source.reason !== "too-large" : source.kind === "pdf" && !source.local) missing = true;
  }
  if (missing) throw new Error("Some of the walk's plans could not be saved.");
}

/**
 * Brings the walk's Nodes, Categories, notes, photos, marks and plans down.
 * One part that fails does not stop the others. Returns the parts that failed.
 */
export async function keepWalkOffline(walk: Walk, mayGoOn: () => boolean = () => true): Promise<string[]> {
  // The store only takes what belongs to a walk it knows.
  const known = async () => (await listCachedWalkthroughs(walk.userId)).some((row) => row.id === walk.walkthroughId);
  if (!(await known())) {
    await cacheRemoteWalkthroughs({ userId: walk.userId });
    if (!(await known())) return ["walk"];
  }
  const failed: string[] = [];
  // Nodes first: photos and notes hang on them. The plans are the biggest, so last.
  const parts: [string, () => Promise<unknown>][] = [
    ["nodes", () => refreshWalkthroughNodes(walk)],
    ["marks", () => keepMarks(walk)],
    ["photos", () => refreshWalkthroughPhotos(walk)],
    ["plans", () => keepPlans(walk, mayGoOn)],
  ];
  for (const [name, run] of parts) {
    if (!mayGoOn()) {
      failed.push(name);
      continue;
    }
    await run().catch(() => failed.push(name));
  }
  return failed;
}
