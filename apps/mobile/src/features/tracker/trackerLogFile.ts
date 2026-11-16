import * as FileSystem from "expo-file-system/legacy";
import { ensureWalkthroughFolders } from "@/storage/walkthroughFiles";
import type { SavedTrackerLog } from "./trackerLogPayload";

/** Saves the walk's tracker data beside its other local files: walkthroughs/<id>/tracker/<time>.json. */
export async function saveTrackerLog(walkthroughId: string, payload: SavedTrackerLog) {
  const { absolute } = await ensureWalkthroughFolders(walkthroughId);
  const folder = absolute.root.replace(/\/?$/, "/") + "tracker/";
  await FileSystem.makeDirectoryAsync(folder, { intermediates: true });
  const path = folder + payload.savedAt.replace(/[:.]/g, "-") + ".json";
  await FileSystem.writeAsStringAsync(path, JSON.stringify(payload));
  return path;
}
