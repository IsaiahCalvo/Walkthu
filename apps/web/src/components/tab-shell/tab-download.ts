import type { WalkthroughDetails } from "@/lib/walkthroughs";
import { readViewerSession } from "../viewer/viewer-session";
import { MIN_SCALE, MAX_SCALE } from "../viewer/viewer-transform";

export function canDownloadWalkthrough(details: WalkthroughDetails | undefined): boolean | undefined {
  if (!details) return undefined;
  const savedPageKey = readViewerSession(details.id, {min: MIN_SCALE, max: MAX_SCALE})?.activePageKey;
  const savedFloorId = savedPageKey?.split(":", 1)[0];
  const savedFloor = details.floors.find((floor) => floor.id === savedFloorId);
  const firstOrderedFloor = details.pageOrder?.find((page) => !page.hidden)?.floorId;
  const floor = savedFloor ?? details.floors.find((candidate) => candidate.id === firstOrderedFloor) ??
    details.floors.find((candidate) => candidate.floor_assets.some((asset) => asset.id === candidate.active_asset_id));
  const asset = floor?.floor_assets.find((candidate) => candidate.id === floor.active_asset_id);
  return asset?.format === "pdf";
}
