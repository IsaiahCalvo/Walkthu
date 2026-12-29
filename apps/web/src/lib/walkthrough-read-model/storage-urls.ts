import { signInParts } from "@/lib/sign-in-parts";
import type { FloorAssetRecord, NodeTypeRecord } from "./types";
import { createClient } from "@/utils/supabase/server";
import { toSameOriginStorageSignedUrl } from "../storage-signed-url-proxy";
import { createR2ReadResolver } from "../r2/r2-reads";

// Client-safe proxy URL helpers live separately so browser callers do not
// pull this module's Supabase server client (and next/headers) into their graph.
export {
  floorAssetFileProxyUrl,
  floorAssetFileVersion,
} from "./floor-asset-proxy-url";

const WALKTHROUGH_ASSETS_BUCKET = "walkthrough-assets";
export const SIGNED_URL_TTL_SECONDS = 15 * 60;
// Bounds replay after access revocation while remaining long enough for the
// viewer to refresh before pdf.js starts another range request.
export const SIGNED_PDF_URL_TTL_SECONDS = 5 * 60;

export type SignedStorageUrl = {
  signedUrl: string | null;
  signedUrlExpiresAt: string | null;
};

type SignedUrlRow = {
  error?: unknown;
  path: string | null;
  signedUrl: string | null;
};

type StorageBucket = {
  createSignedUrl?: (
    path: string,
    expiresIn: number,
  ) => Promise<{
    data: { signedUrl?: string | null } | null;
    error?: unknown;
  }>;
  createSignedUrls?: (
    paths: string[],
    expiresIn: number,
  ) => Promise<{
    data: SignedUrlRow[] | null;
    error: unknown;
  }>;
};

export type StorageClient = {
  storage: {
    from: (bucket: string) => StorageBucket;
  };
};

export type StorageUrlSigner = {
  signedAssetUrl: (asset: FloorAssetRecord) => Promise<string | null>;
  signedAssetUrlWithExpiry: (
    asset: FloorAssetRecord,
  ) => Promise<SignedStorageUrl>;
  signedMediaUrl: (storagePath: string) => Promise<string | null>;
  signedMediaUrlWithExpiry: (
    storagePath: string,
  ) => Promise<SignedStorageUrl>;
  signedMediaUrls: (
    storagePaths: string[],
  ) => Promise<Map<string, string | null>>;
  signedMediaUrlsWithExpiry: (
    storagePaths: string[],
  ) => Promise<Map<string, SignedStorageUrl>>;
  attachNodeTypeIconUrls: (nodeTypes: NodeTypeRecord[]) => Promise<void>;
};

export type StorageUrlSignerOptions = {
  signedUrlTtlSeconds?: number;
  supabaseUrl?: string;
  // PDF links from the Cloudflare R2 copy (KAL-547). Asked only after the
  // user's own client signed the same path, which is the access check.
  pdfR2Link?: (storagePath: string) => Promise<string | null>;
  // Photo/media/icon links from the Cloudflare R2 copy, asked only after
  // Storage signs the same path.
  mediaR2Link?: (storagePath: string) => Promise<string | null>;
};

export function createStorageUrlSigner(
  client?: StorageClient,
  options: StorageUrlSignerOptions = {},
): StorageUrlSigner {
  const signedUrlTtlSeconds =
    normalizeSignedUrlTtlSeconds(options.signedUrlTtlSeconds);
  const signingQueues = new Map<
    number,
    {
      cache: Map<string, Promise<SignedStorageUrl>>;
      pending: Map<
        string,
        {
          resolve: (url: SignedStorageUrl) => void;
        }
      >;
      flushScheduled: boolean;
    }
  >();
  const mediaCache = new Map<string, Promise<SignedStorageUrl>>();
  const pdfR2Link =
    options.pdfR2Link ?? createR2ReadResolver(SIGNED_PDF_URL_TTL_SECONDS);
  const mediaR2Link =
    options.mediaR2Link ?? createR2ReadResolver(signedUrlTtlSeconds);
  let clientPromise: Promise<StorageClient> | null = client
    ? Promise.resolve(client)
    : null;

  async function getClient() {
    clientPromise ??= createClient() as Promise<StorageClient>;
    return clientPromise;
  }

  function signingQueue(ttlSeconds: number) {
    let queue = signingQueues.get(ttlSeconds);
    if (!queue) {
      queue = {
        cache: new Map(),
        pending: new Map(),
        flushScheduled: false,
      };
      signingQueues.set(ttlSeconds, queue);
    }
    return queue;
  }

  function scheduleFlush(ttlSeconds: number) {
    const queue = signingQueue(ttlSeconds);
    if (queue.flushScheduled) return;
    queue.flushScheduled = true;
    queueMicrotask(() => {
      void flushPending(ttlSeconds);
    });
  }

  async function flushPending(ttlSeconds: number) {
    const queue = signingQueue(ttlSeconds);
    const entries = [...queue.pending.entries()];
    queue.pending.clear();
    queue.flushScheduled = false;

    const signedUrls = await signStoragePaths(
      entries.map(([path]) => path),
      getClient,
      ttlSeconds,
    );
    for (const [path, { resolve }] of entries) {
      resolve(signedUrls.get(path) ?? missingSignedStorageUrl());
    }
  }

  function signedStorageUrlWithExpiry(storagePath: string, ttlSeconds: number) {
    const queue = signingQueue(ttlSeconds);
    const cached = queue.cache.get(storagePath);
    if (cached) return cached;

    const promise = new Promise<SignedStorageUrl>((resolve) => {
      queue.pending.set(storagePath, { resolve });
      scheduleFlush(ttlSeconds);
    });
    queue.cache.set(storagePath, promise);
    return promise;
  }

  function signedMediaUrlWithExpiry(storagePath: string) {
    const cached = mediaCache.get(storagePath);
    if (cached) return cached;

    const promise = (async () => {
      const signed = await signedStorageUrlWithExpiry(
        storagePath,
        signedUrlTtlSeconds,
      );
      if (!signed.signedUrl) return signed;
      const r2Url = await mediaR2Link(storagePath).catch(() => null);
      if (r2Url) return { ...signed, signedUrl: r2Url };
      return signed;
    })();
    mediaCache.set(storagePath, promise);
    return promise;
  }

  async function signedMediaUrl(storagePath: string) {
    const signed = await signedMediaUrlWithExpiry(storagePath);
    return signed.signedUrl;
  }

  async function signedMediaUrlsWithExpiry(storagePaths: string[]) {
    const uniquePaths = [...new Set(storagePaths)];
    const signedUrls = await Promise.all(
      uniquePaths.map(signedMediaUrlWithExpiry),
    );
    return new Map(
      uniquePaths.map((path, index) => [
        path,
        signedUrls[index] ?? missingSignedStorageUrl(),
      ]),
    );
  }

  async function signedMediaUrls(storagePaths: string[]) {
    const signedUrls = await signedMediaUrlsWithExpiry(storagePaths);
    return new Map(
      [...signedUrls.entries()].map(([path, signed]) => [
        path,
        signed.signedUrl,
      ]),
    );
  }

  async function signedAssetUrlWithExpiry(asset: FloorAssetRecord) {
    if (asset.format === "pdf") {
      const signed = await signedStorageUrlWithExpiry(
        asset.storage_path,
        SIGNED_PDF_URL_TTL_SECONDS,
      );
      if (!signed.signedUrl) return signed;
      const r2Url = await pdfR2Link(asset.storage_path).catch(() => null);
      if (r2Url) return { ...signed, signedUrl: r2Url };
      return {
        ...signed,
        signedUrl: signed.signedUrl
          ? toSameOriginStorageSignedUrl(
              signed.signedUrl,
              options.supabaseUrl ?? process.env.NEXT_PUBLIC_SUPABASE_URL,
            )
          : null,
      };
    }

    return signedMediaUrlWithExpiry(asset.storage_path);
  }

  async function signedAssetUrl(asset: FloorAssetRecord) {
    const signed = await signedAssetUrlWithExpiry(asset);
    return signed.signedUrl;
  }

  const signer: StorageUrlSigner = {
    signedAssetUrl,
    signedAssetUrlWithExpiry,
    signedMediaUrl,
    signedMediaUrlWithExpiry,
    signedMediaUrls,
    signedMediaUrlsWithExpiry,
    attachNodeTypeIconUrls: (nodeTypes) =>
      attachNodeTypeIconUrls(nodeTypes, signer),
  };
  return signer;
}

export async function signedAssetUrl(asset: FloorAssetRecord) {
  return createStorageUrlSigner().signedAssetUrl(asset);
}

export async function signedAssetUrlWithExpiry(asset: FloorAssetRecord) {
  return createStorageUrlSigner().signedAssetUrlWithExpiry(asset);
}

export async function signedMediaUrl(storagePath: string) {
  return createStorageUrlSigner().signedMediaUrl(storagePath);
}

export async function signedMediaUrlWithExpiry(storagePath: string) {
  return createStorageUrlSigner().signedMediaUrlWithExpiry(storagePath);
}

export async function signedMediaUrls(storagePaths: string[]) {
  return createStorageUrlSigner().signedMediaUrls(storagePaths);
}

export async function signedMediaUrlsWithExpiry(storagePaths: string[]) {
  return createStorageUrlSigner().signedMediaUrlsWithExpiry(storagePaths);
}

export async function attachNodeTypeIconUrls(
  nodeTypes: NodeTypeRecord[],
  signer = createStorageUrlSigner(),
) {
  const iconUrls = await signer.signedMediaUrlsWithExpiry(
    nodeTypes.flatMap((nodeType) =>
      nodeType.icon_storage_path ? [nodeType.icon_storage_path] : [],
    ),
  );

  for (const nodeType of nodeTypes) {
    const signed = nodeType.icon_storage_path
      ? iconUrls.get(nodeType.icon_storage_path) ?? missingSignedStorageUrl()
      : missingSignedStorageUrl();
    nodeType.iconSignedUrl = signed.signedUrl;
    nodeType.iconSignedUrlExpiresAt = signed.signedUrlExpiresAt;
  }
}

async function signStoragePaths(
  storagePaths: string[],
  getClient: () => Promise<StorageClient>,
  ttlSeconds = SIGNED_URL_TTL_SECONDS,
) {
  const uniquePaths = [...new Set(storagePaths)];
  const signedUrls = new Map<string, SignedStorageUrl>(
    uniquePaths.map((path) => [path, missingSignedStorageUrl()]),
  );
  if (uniquePaths.length === 0) return signedUrls;

  try {
    const client = await getClient();
    const bucket = client.storage.from(WALKTHROUGH_ASSETS_BUCKET);
    if (typeof bucket.createSignedUrls === "function") {
      const batchSignedUrls = await signStoragePathsInBatch(
        bucket,
        uniquePaths,
        ttlSeconds,
      );
      if (batchSignedUrls) return batchSignedUrls;
    }

    return signStoragePathsIndividually(
      bucket,
      uniquePaths,
      signedUrls,
      ttlSeconds,
    );
  } catch {
    return signedUrls;
  }
}

async function signStoragePathsInBatch(
  bucket: StorageBucket,
  storagePaths: string[],
  ttlSeconds: number,
) {
  try {
    const { data, error } = await signInParts(
      (paths) => bucket.createSignedUrls!(paths, ttlSeconds),
      storagePaths,
    );
    if (error || !data) return null;

    const expiresAt = signedStorageUrlExpiresAt(Date.now(), ttlSeconds);
    const signedUrls = new Map<string, SignedStorageUrl>(
      storagePaths.map((path) => [path, missingSignedStorageUrl()]),
    );
    for (const row of data) {
      if (!row.path || !signedUrls.has(row.path)) continue;
      signedUrls.set(
        row.path,
        row.error
          ? missingSignedStorageUrl()
          : signedStorageUrl(row.signedUrl ?? null, expiresAt),
      );
    }
    return signedUrls;
  } catch {
    return null;
  }
}

async function signStoragePathsIndividually(
  bucket: StorageBucket,
  storagePaths: string[],
  signedUrls: Map<string, SignedStorageUrl>,
  ttlSeconds: number,
) {
  if (typeof bucket.createSignedUrl !== "function") {
    return signedUrls;
  }

  const singleResults = await Promise.all(
    storagePaths.map(async (path) => {
      try {
        const { data, error } = await bucket.createSignedUrl!(
          path,
          ttlSeconds,
        );
        return [
          path,
          error
            ? missingSignedStorageUrl()
            : signedStorageUrl(
                data?.signedUrl ?? null,
                signedStorageUrlExpiresAt(Date.now(), ttlSeconds),
              ),
        ] as const;
      } catch {
        return [path, missingSignedStorageUrl()] as const;
      }
    }),
  );

  return new Map(singleResults);
}

function normalizeSignedUrlTtlSeconds(value: number | undefined): number {
  if (!Number.isFinite(value ?? NaN) || !value) return SIGNED_URL_TTL_SECONDS;
  return Math.max(1, Math.floor(value));
}

export function signedStorageUrlExpiresAt(
  nowMs = Date.now(),
  ttlSeconds = SIGNED_URL_TTL_SECONDS,
) {
  return new Date(nowMs + ttlSeconds * 1000).toISOString();
}

export function signedStorageUrl(
  signedUrl: string | null,
  signedUrlExpiresAt: string,
): SignedStorageUrl {
  if (!signedUrl) return missingSignedStorageUrl();
  return { signedUrl, signedUrlExpiresAt };
}

export function missingSignedStorageUrl(): SignedStorageUrl {
  return { signedUrl: null, signedUrlExpiresAt: null };
}
