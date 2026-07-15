import type { WalkthroughDetails } from "@/lib/walkthroughs";

export function selectedBootstrapPreview(
  details: WalkthroughDetails,
  activePageKey: string | null | undefined,
) {
  const restoredFloorId = activePageKey?.split(":", 1)[0] ?? null;
  const floor = restoredFloorId
    ? details.floors.find((candidate) => candidate.id === restoredFloorId)
    : details.floors.find((candidate) =>
        candidate.floor_assets.some(
          (asset) => asset.id === candidate.active_asset_id,
        ),
      );
  if (!floor?.active_asset_id) return null;
  const asset = floor.floor_assets.find(
    (candidate) => candidate.id === floor.active_asset_id,
  );
  if (!asset?.preview?.url) return null;
  return { floor, asset };
}

export function withBootstrapPreviewUrl(
  details: WalkthroughDetails,
  activePageKey: string | null | undefined,
  objectUrl: string,
): WalkthroughDetails {
  const selected = selectedBootstrapPreview(details, activePageKey);
  if (!selected) return details;
  return {
    ...details,
    floors: details.floors.map((floor) =>
      floor.id !== selected.floor.id
        ? floor
        : {
            ...floor,
            floor_assets: floor.floor_assets.map((asset) =>
              asset.id !== selected.asset.id || !asset.preview
                ? asset
                : {
                    ...asset,
                    preview: { ...asset.preview, url: objectUrl },
                  },
            ),
          },
    ),
  };
}
