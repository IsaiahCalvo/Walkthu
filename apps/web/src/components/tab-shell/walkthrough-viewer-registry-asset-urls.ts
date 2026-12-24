import type {
  FloorAssetRecord,
  MediaRecord,
  NodeTypeRecord,
  TemplateRecord,
  WalkthroughDetails,
} from "@/lib/walkthroughs";

export const SIGNED_URL_REFRESH_SKEW_MS = 10 * 60 * 1000;
export const SIGNED_PDF_URL_REFRESH_SKEW_MS = 60 * 1000;
export const MIN_ASSET_URL_REFRESH_TIMER_MS = 30 * 1000;
export const MAX_ASSET_URL_REFRESH_TIMER_MS = 60 * 1000;
const ASSET_URL_REFRESH_BATCH = 100;

export type RefreshedAssetUrl = {
  storagePath: string;
  signedUrl: string | null;
  signedUrlExpiresAt: string | null;
};

export function collectExpiringAssetStoragePaths(
  details: WalkthroughDetails,
  nowMs = Date.now(),
  refreshSkewMs = SIGNED_URL_REFRESH_SKEW_MS,
) {
  const paths: string[] = [];
  const seen = new Set<string>();
  const addPath = (storagePath: string) => {
    if (seen.has(storagePath)) return;
    seen.add(storagePath);
    paths.push(storagePath);
  };

  for (const floor of details.floors) {
    for (const asset of floor.floor_assets ?? []) {
      if (
        shouldRefreshSignedUrl(asset.signedUrl, asset.signedUrlExpiresAt, {
          nowMs,
          refreshSkewMs:
            asset.format === "pdf"
              ? Math.min(refreshSkewMs, SIGNED_PDF_URL_REFRESH_SKEW_MS)
              : refreshSkewMs,
        })
      ) {
        addPath(asset.storage_path);
      }
    }
  }

  for (const media of details.mediaAssets) {
    if (
      shouldRefreshSignedUrl(media.signedUrl, media.signedUrlExpiresAt, {
        nowMs,
        refreshSkewMs,
      })
    ) {
      addPath(media.storage_path);
    }
  }

  for (const nodeType of details.nodeTypes) {
    if (!nodeType.icon_storage_path) continue;
    if (
      shouldRefreshSignedUrl(
        nodeType.iconSignedUrl,
        nodeType.iconSignedUrlExpiresAt,
        { nowMs, refreshSkewMs },
      )
    ) {
      addPath(nodeType.icon_storage_path);
    }
  }

  return paths;
}

export function nextAssetUrlRefreshDelayMs(
  walkthroughs: Iterable<WalkthroughDetails>,
  nowMs = Date.now(),
  refreshSkewMs = SIGNED_URL_REFRESH_SKEW_MS,
): number | null {
  let nextRefreshAtMs: number | null = null;
  const considerUrl = (
    signedUrl: string | null | undefined,
    signedUrlExpiresAt: string | null | undefined,
    skewMs: number,
  ) => {
    const refreshAtMs = signedUrlRefreshAtMs(
      signedUrl,
      signedUrlExpiresAt,
      skewMs,
      nowMs,
    );
    if (refreshAtMs === null) return;
    nextRefreshAtMs =
      nextRefreshAtMs === null
        ? refreshAtMs
        : Math.min(nextRefreshAtMs, refreshAtMs);
  };

  for (const details of walkthroughs) {
    for (const floor of details.floors) {
      for (const asset of floor.floor_assets ?? []) {
        considerUrl(
          asset.signedUrl,
          asset.signedUrlExpiresAt,
          asset.format === "pdf"
            ? Math.min(refreshSkewMs, SIGNED_PDF_URL_REFRESH_SKEW_MS)
            : refreshSkewMs,
        );
      }
    }
    for (const media of details.mediaAssets) {
      considerUrl(media.signedUrl, media.signedUrlExpiresAt, refreshSkewMs);
    }
    for (const nodeType of details.nodeTypes) {
      if (!nodeType.icon_storage_path) continue;
      considerUrl(
        nodeType.iconSignedUrl,
        nodeType.iconSignedUrlExpiresAt,
        refreshSkewMs,
      );
    }
  }

  if (nextRefreshAtMs === null) return null;
  return Math.min(
    MAX_ASSET_URL_REFRESH_TIMER_MS,
    Math.max(MIN_ASSET_URL_REFRESH_TIMER_MS, nextRefreshAtMs - nowMs),
  );
}

export function applyRefreshedAssetUrls(
  details: WalkthroughDetails,
  refreshedUrls: readonly RefreshedAssetUrl[],
): WalkthroughDetails {
  const refreshedByPath = refreshedAssetUrlMap(refreshedUrls);
  if (refreshedByPath.size === 0) return details;

  const { floors, floorsChanged } = updateFloors(
    details.floors,
    refreshedByPath,
  );
  const { media: mediaAssets, mediaChanged } = updateMediaArray(
    details.mediaAssets,
    refreshedByPath,
  );
  const { buckets: nodeMedia, bucketsChanged: nodeMediaChanged } =
    updateMediaBuckets(details.nodeMedia, refreshedByPath);
  const { buckets: nodeAudio, bucketsChanged: nodeAudioChanged } =
    updateMediaBuckets(details.nodeAudio, refreshedByPath);
  const { media: globalMedia, mediaChanged: globalMediaChanged } =
    updateMediaArray(details.globalMedia, refreshedByPath);
  const { nodeTypes, nodeTypesChanged } = updateNodeTypes(
    details.nodeTypes,
    refreshedByPath,
  );
  const { templates, templatesChanged } = updateTemplates(
    details.templates,
    refreshedByPath,
  );

  if (
    !floorsChanged &&
    !mediaChanged &&
    !nodeMediaChanged &&
    !nodeAudioChanged &&
    !globalMediaChanged &&
    !nodeTypesChanged &&
    !templatesChanged
  ) {
    return details;
  }

  return {
    ...details,
    floors,
    mediaAssets,
    nodeMedia,
    nodeAudio,
    globalMedia,
    nodeTypes,
    templates,
  };
}

export function applyRefreshedAssetUrlsToRegistry(
  registry: Map<string, WalkthroughDetails>,
  walkthroughId: string,
  refreshedUrls: readonly RefreshedAssetUrl[],
) {
  const existing = registry.get(walkthroughId);
  if (!existing) return registry;

  const updated = applyRefreshedAssetUrls(existing, refreshedUrls);
  if (updated === existing) return registry;

  const next = new Map(registry);
  next.set(walkthroughId, updated);
  return next;
}

export async function refreshWalkthroughViewerAssetUrls(
  walkthroughId: string,
  storagePaths: readonly string[],
  fetchImpl: typeof fetch = fetch,
) {
  // The server takes 100 paths a request (MAX_ASSET_URL_REFRESH_PATHS in
  // asset-url-refresh.ts). A walk with more photos sends several, one after
  // another, and a failed one doesn't throw away the links already renewed
  // (#814).
  const refreshed: RefreshedAssetUrl[] = [];
  for (let at = 0; at < storagePaths.length; at += ASSET_URL_REFRESH_BATCH) {
    try {
      refreshed.push(
        ...(await refreshAssetUrlBatch(
          walkthroughId,
          storagePaths.slice(at, at + ASSET_URL_REFRESH_BATCH),
          fetchImpl,
        )),
      );
    } catch (error) {
      if (refreshed.length === 0) throw error;
      console.warn("[tab-shell:asset-url-refresh-partial]", { walkthroughId, error });
      break;
    }
  }
  return refreshed;
}

async function refreshAssetUrlBatch(
  walkthroughId: string,
  storagePaths: readonly string[],
  fetchImpl: typeof fetch,
) {
  const response = await fetchImpl(
    `/api/walkthroughs/${encodeURIComponent(walkthroughId)}/asset-urls`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      cache: "no-store",
      body: JSON.stringify({ storagePaths }),
    },
  );
  if (!response.ok) {
    throw new Error(`Failed to refresh asset URLs (${response.status})`);
  }

  const payload = (await response.json()) as { urls?: unknown };
  return normalizeRefreshedAssetUrls(payload.urls);
}

function shouldRefreshSignedUrl(
  signedUrl: string | null | undefined,
  signedUrlExpiresAt: string | null | undefined,
  {
    nowMs,
    refreshSkewMs,
  }: {
    nowMs: number;
    refreshSkewMs: number;
  },
) {
  const refreshAtMs = signedUrlRefreshAtMs(
    signedUrl,
    signedUrlExpiresAt,
    refreshSkewMs,
    nowMs,
  );
  return refreshAtMs !== null && refreshAtMs <= nowMs;
}

function signedUrlRefreshAtMs(
  signedUrl: string | null | undefined,
  signedUrlExpiresAt: string | null | undefined,
  refreshSkewMs: number,
  nowMs: number,
) {
  if (!signedUrl) return null;
  if (!signedUrlExpiresAt) return nowMs;

  const expiresAtMs = Date.parse(signedUrlExpiresAt);
  if (!Number.isFinite(expiresAtMs)) return nowMs;
  return expiresAtMs - refreshSkewMs;
}

function normalizeRefreshedAssetUrls(value: unknown): RefreshedAssetUrl[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry) => {
    if (!entry || typeof entry !== "object") return [];
    const row = entry as Partial<RefreshedAssetUrl>;
    if (typeof row.storagePath !== "string") return [];
    return [
      {
        storagePath: row.storagePath,
        signedUrl: row.signedUrl ?? null,
        signedUrlExpiresAt: row.signedUrlExpiresAt ?? null,
      },
    ];
  });
}

function refreshedAssetUrlMap(
  refreshedUrls: readonly RefreshedAssetUrl[],
) {
  const refreshedByPath = new Map<string, RefreshedAssetUrl>();
  for (const refreshed of refreshedUrls) {
    refreshedByPath.set(refreshed.storagePath, refreshed);
  }
  return refreshedByPath;
}

function updateFloors(
  floors: WalkthroughDetails["floors"],
  refreshedByPath: Map<string, RefreshedAssetUrl>,
) {
  let floorsChanged = false;
  const updatedFloors = floors.map((floor) => {
    let assetsChanged = false;
    const floorAssets = (floor.floor_assets ?? []).map((asset) => {
      const updated = updateFloorAsset(asset, refreshedByPath);
      if (updated !== asset) assetsChanged = true;
      return updated;
    });
    if (!assetsChanged) return floor;
    floorsChanged = true;
    return { ...floor, floor_assets: floorAssets };
  });

  return {
    floors: floorsChanged ? updatedFloors : floors,
    floorsChanged,
  };
}

function updateFloorAsset(
  asset: FloorAssetRecord,
  refreshedByPath: Map<string, RefreshedAssetUrl>,
) {
  const refreshed = refreshedByPath.get(asset.storage_path);
  if (!refreshed) return asset;
  if (
    asset.signedUrl === refreshed.signedUrl &&
    asset.signedUrlExpiresAt === refreshed.signedUrlExpiresAt
  ) {
    return asset;
  }
  return {
    ...asset,
    signedUrl: refreshed.signedUrl,
    signedUrlExpiresAt: refreshed.signedUrlExpiresAt,
  };
}

function updateMediaArray(
  media: MediaRecord[],
  refreshedByPath: Map<string, RefreshedAssetUrl>,
) {
  let mediaChanged = false;
  const updatedMedia = media.map((item) => {
    const updated = updateMedia(item, refreshedByPath);
    if (updated !== item) mediaChanged = true;
    return updated;
  });
  return {
    media: mediaChanged ? updatedMedia : media,
    mediaChanged,
  };
}

function updateMediaBuckets(
  buckets: Record<string, MediaRecord[]>,
  refreshedByPath: Map<string, RefreshedAssetUrl>,
) {
  let bucketsChanged = false;
  const updatedBuckets: Record<string, MediaRecord[]> = {};

  for (const [nodeId, media] of Object.entries(buckets)) {
    const { media: updatedMedia, mediaChanged } = updateMediaArray(
      media,
      refreshedByPath,
    );
    if (mediaChanged) bucketsChanged = true;
    updatedBuckets[nodeId] = updatedMedia as MediaRecord[];
  }

  return {
    buckets: bucketsChanged ? updatedBuckets : buckets,
    bucketsChanged,
  };
}

function updateMedia(
  media: MediaRecord,
  refreshedByPath: Map<string, RefreshedAssetUrl>,
) {
  const refreshed = refreshedByPath.get(media.storage_path);
  if (!refreshed) return media;
  if (
    media.signedUrl === refreshed.signedUrl &&
    media.signedUrlExpiresAt === refreshed.signedUrlExpiresAt
  ) {
    return media;
  }
  return {
    ...media,
    signedUrl: refreshed.signedUrl,
    signedUrlExpiresAt: refreshed.signedUrlExpiresAt,
  };
}

function updateNodeTypes(
  nodeTypes: NodeTypeRecord[],
  refreshedByPath: Map<string, RefreshedAssetUrl>,
) {
  let nodeTypesChanged = false;
  const updatedNodeTypes = nodeTypes.map((nodeType) => {
    const updated = updateNodeType(nodeType, refreshedByPath);
    if (updated !== nodeType) nodeTypesChanged = true;
    return updated;
  });

  return {
    nodeTypes: nodeTypesChanged ? updatedNodeTypes : nodeTypes,
    nodeTypesChanged,
  };
}

function updateNodeType(
  nodeType: NodeTypeRecord,
  refreshedByPath: Map<string, RefreshedAssetUrl>,
) {
  if (!nodeType.icon_storage_path) return nodeType;
  const refreshed = refreshedByPath.get(nodeType.icon_storage_path);
  if (!refreshed) return nodeType;
  if (
    nodeType.iconSignedUrl === refreshed.signedUrl &&
    nodeType.iconSignedUrlExpiresAt === refreshed.signedUrlExpiresAt
  ) {
    return nodeType;
  }
  return {
    ...nodeType,
    iconSignedUrl: refreshed.signedUrl,
    iconSignedUrlExpiresAt: refreshed.signedUrlExpiresAt,
  };
}

function updateTemplates(
  templates: TemplateRecord[],
  refreshedByPath: Map<string, RefreshedAssetUrl>,
) {
  let templatesChanged = false;
  const updatedTemplates = templates.map((template) => {
    const { nodeTypes, nodeTypesChanged } = updateNodeTypes(
      template.nodeTypes,
      refreshedByPath,
    );
    if (!nodeTypesChanged) return template;
    templatesChanged = true;
    return { ...template, nodeTypes };
  });

  return {
    templates: templatesChanged ? updatedTemplates : templates,
    templatesChanged,
  };
}
