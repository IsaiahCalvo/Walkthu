import { inParts, signInParts } from "@/lib/sign-in-parts";
import "server-only";

import { after } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase-admin";
import {
  PART_SIZE,
  type R2Config,
  presignGet,
  putObjectStream,
  r2ConfigFromEnv,
  r2KeyForStoragePath,
} from "./r2-client";

// Audio recordings and PDFs from their Cloudflare R2 copy instead of Supabase
// Storage, where downloads cost egress (docs/R2-STORAGE.md, KAL-547).
//
// Callers ask only AFTER the user's own Supabase client has signed the same
// path: that signing is the access check (storage.objects RLS), and this code
// never makes one of its own. Given that, a path gets an R2 link only when the
// copy's source ETag and size still match Storage and the reads it can cause
// fit under the free-tier cap. A path with no current copy is copied in the
// background and gets no link this time. Any failure, a slow answer, R2 off
// or not configured: no link, and the caller hands out the Supabase one.

export const STORAGE_BUCKET = "walkthrough-assets";
// The status check sits on the open path; past this, Supabase is faster.
export const R2_STATUS_TIMEOUT_MS = 1500;
// Reads one link can cause, at most: the file in range requests of this size,
// plus a few probes.
export const RANGE_CHUNK_BYTES = 256 * 1024;
const LINK_PROBE_READ_OPS = 4;
export const linkReadOps = (size: number) =>
  Math.ceil(Math.max(size, 1) / RANGE_CHUNK_BYTES) + LINK_PROBE_READ_OPS;
// Server-side proxy routes (/file, /shared/.../asset) never hand the link to
// the browser and make at most two R2 requests (HEAD + GET fallback, or 1 GET).
export const PROXY_FETCH_READ_OPS = 2;
// Copies one request starts at most, smallest first, one after another. A
// walk's details can list 100+ uncopied files; starting them all at once blew
// through Cloudflare's 50-subrequests-per-request cap (each copy is a claim, a
// download, a PUT and a finish) and the work after the response, so no copy
// landed. A few per request still copies everything after a few opens.
export const MAX_BACKGROUND_COPIES_PER_REQUEST = 4;
// Writes one copy takes: one PUT, or start + parts + finish.
export const copyWriteOps = (size: number) =>
  size <= PART_SIZE ? 1 : 2 + Math.ceil(size / PART_SIZE);

export type R2StatusRow = {
  path: string;
  storage_etag: string | null;
  storage_size: number | string | null;
  copy_ready: boolean;
  copy_claimed: boolean;
};

// `reserved` is the same on every row: the ready files' reads fit the
// allowance and were counted.
export type R2OpenRow = R2StatusRow & { reserved: boolean };

type RpcResult<T> = PromiseLike<{ data: T | null; error: unknown }>;

export type R2LedgerClient = {
  rpc: {
    (
      fn: "r2_open_reads",
      args: { p_paths: string[]; p_chunk_bytes: number | null; p_extra_ops: number },
    ): RpcResult<R2OpenRow[]>;
    (fn: "r2_read_status", args: { p_paths: string[] }): RpcResult<R2StatusRow[]>;
    (fn: "r2_reserve", args: { p_class_a: number; p_class_b: number }): RpcResult<boolean>;
    (fn: "r2_claim_copy", args: { p_path: string; p_bytes: number; p_class_a: number }): RpcResult<boolean>;
    (
      fn: "r2_finish_copy",
      args: { p_path: string; p_ok: boolean; p_etag: string | null; p_size: number },
    ): RpcResult<null>;
  };
};

export type R2ReadDeps = {
  config: R2Config | null;
  ledger: () => R2LedgerClient;
  // Streams the stored bytes with the service role.
  download: (path: string) => Promise<Response>;
  // Keeps the copy running after the answer is sent.
  background: (task: () => Promise<unknown>) => void;
  log: (event: string, fields?: Record<string, unknown>) => void;
  fetchImpl: typeof fetch;
  now: () => Date;
  timeoutMs: number;
  // Reads to count per file whatever its size; left out, `linkReadOps`.
  flatReadOps?: number;
};

export function r2ReadsEnabled(
  get: (name: string) => string | undefined = (name) => process.env[name],
) {
  return String(get("R2_READS") ?? "").trim().toLowerCase() === "on";
}

export function defaultR2ReadDeps(): R2ReadDeps {
  const config = r2ReadsEnabled() ? r2ConfigFromEnv() : null;
  let admin: ReturnType<typeof createSupabaseAdminClient> | null = null;
  return {
    config,
    ledger: () => {
      admin ??= createSupabaseAdminClient();
      return admin as unknown as R2LedgerClient;
    },
    download: downloadWithServiceRole,
    background: runAfterResponse,
    log: (event, fields = {}) => {
      console.warn(`[r2-reads] ${event}`, JSON.stringify(fields));
    },
    fetchImpl: fetch,
    now: () => new Date(),
    timeoutMs: R2_STATUS_TIMEOUT_MS,
  };
}

function runAfterResponse(task: () => Promise<unknown>) {
  try {
    after(task);
  } catch {
    // Outside a request (scripts, tests): run it detached.
    void task().catch(() => {});
  }
}

async function downloadWithServiceRole(path: string) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return new Response(null, { status: 503 });
  const encoded = path.split("/").map(encodeURIComponent).join("/");
  return fetch(
    `${url.replace(/\/+$/, "")}/storage/v1/object/authenticated/${STORAGE_BUCKET}/${encoded}`,
    {
      headers: { apikey: key, Authorization: `Bearer ${key}` },
      cache: "no-store",
    },
  );
}

export const normalizeEtag = (value: unknown) => {
  const text = String(value ?? "")
    .trim()
    .replace(/^W\//, "")
    .replace(/^"+|"+$/g, "");
  return text || null;
};

export function validStoragePath(path: unknown): path is string {
  if (typeof path !== "string" || path.length === 0 || path.length > 1024) {
    return false;
  }
  if (path.startsWith("/") || path.includes("\\")) return false;
  // eslint-disable-next-line no-control-regex -- control characters are matched on purpose.
  if (/[\u0000-\u001f\u007f]/.test(path)) return false;
  return !path
    .split("/")
    .some((part) => part === "" || part === "." || part === "..");
}

function withTimeout<T>(promise: PromiseLike<T>, ms: number) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([
    Promise.resolve(promise),
    new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), ms);
    }),
  ]).finally(() => clearTimeout(timer));
}

const toSize = (value: number | string | null) => {
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : null;
};

// A file under a version folder (".../v3/plan.pdf") never changes in place: a
// new version gets a new path. Its link is signed for the start of the
// current window of `ttlSeconds` and lives two windows, so every open inside
// one window gets the same URL and the browser can reuse what it already
// downloaded, while a link still lives at least `ttlSeconds` (and at most
// twice that) after it is handed out.
export const isImmutableVersionedPath = (path: string) =>
  /(^|\/)v\d+\//.test(path);

export function stableLinkTiming(path: string, ttlSeconds: number, now: Date) {
  const ttl = Math.max(1, Math.floor(ttlSeconds));
  if (!isImmutableVersionedPath(path)) return { expiresIn: ttl, now };
  const windowMs = ttl * 1000;
  const start = new Date(Math.floor(now.getTime() / windowMs) * windowMs);
  return { expiresIn: ttl * 2, now: start };
}

export type R2MissingCopy = { path: string; etag: string; size: number };

export type R2ReadLookup = {
  links: Map<string, string>;
  // Paths Storage holds with no current R2 copy and no copy under way.
  missing: R2MissingCopy[];
};

/**
 * R2 links for the paths that have a current copy and fit under the cap.
 * Paths without one start a background copy and are left out. Never throws.
 */
export async function resolveR2ReadUrls(
  paths: string[],
  ttlSeconds: number,
  deps: R2ReadDeps = defaultR2ReadDeps(),
): Promise<Map<string, string>> {
  const { links, missing } = await lookupR2ReadUrls(paths, ttlSeconds, deps);
  scheduleR2Copies(missing, deps);
  return links;
}

/** Starts the background copies for one request's misses (bounded). */
export function scheduleR2Copies(
  missing: R2MissingCopy[],
  deps: R2ReadDeps,
  source?: { path: string; blob: Blob; etag: string | null },
) {
  const config = deps.config;
  if (!config || missing.length === 0) return;
  const queue = [...missing]
    .sort((a, b) => a.size - b.size)
    .slice(0, MAX_BACKGROUND_COPIES_PER_REQUEST);
  deps.background(async () => {
    for (const item of queue) {
      const bytes =
        source &&
        source.path === item.path &&
        source.blob.size === item.size &&
        (source.etag === null || source.etag === item.etag)
          ? source.blob
          : undefined;
      await copyToR2(item.path, item, config, deps, bytes);
    }
  });
}

/**
 * Which files have a current copy, with their reads already counted, in one
 * database call. A database without `r2_open_reads` yet (KAL-985) gets the
 * two older calls.
 */
async function openReads(
  ledger: R2LedgerClient,
  paths: string[],
  flatReadOps: number | undefined,
): Promise<{ data: R2OpenRow[] | null; error: unknown }> {
  const opened = await ledger.rpc("r2_open_reads", {
    p_paths: paths,
    p_chunk_bytes: flatReadOps === undefined ? RANGE_CHUNK_BYTES : null,
    p_extra_ops: flatReadOps ?? LINK_PROBE_READ_OPS,
  });
  if ((opened.error as { code?: unknown } | null)?.code !== "PGRST202") return opened;

  const status = await ledger.rpc("r2_read_status", { p_paths: paths });
  if (status.error || !Array.isArray(status.data)) return { data: null, error: status.error };
  const reads = status.data
    .filter((row) => row.copy_ready)
    .reduce((sum, row) => sum + (flatReadOps ?? linkReadOps(toSize(row.storage_size) ?? 0)), 0);
  const reserved =
    reads > 0 && (await ledger.rpc("r2_reserve", { p_class_a: 0, p_class_b: reads })).data === true;
  return { data: status.data.map((row) => ({ ...row, reserved })), error: null };
}

/**
 * Like resolveR2ReadUrls, but hands the misses back instead of copying them,
 * so a caller that is about to download the bytes anyway can copy those.
 */
export async function lookupR2ReadUrls(
  paths: string[],
  ttlSeconds: number,
  deps: R2ReadDeps = defaultR2ReadDeps(),
): Promise<R2ReadLookup> {
  const links = new Map<string, string>();
  const missing: R2MissingCopy[] = [];
  const config = deps.config;
  const wanted = [...new Set(paths.filter(validStoragePath))];
  if (!config || wanted.length === 0) return { links, missing };

  try {
    const ledger = deps.ledger();
    // An answer holds 1,000 rows at the most.
    const answer = await withTimeout(
      Promise.all(inParts(wanted, 1000).map((some) => openReads(ledger, some, deps.flatReadOps))).then((answers) => ({
        data: answers.every(({ data }) => Array.isArray(data)) ? answers.flatMap(({ data }) => data ?? []) : null,
        error: answers.find(({ error }) => error)?.error ?? null,
      })),
      deps.timeoutMs,
    );
    if (!answer) {
      deps.log("status_timeout", { paths: wanted.length });
      return { links, missing };
    }
    if (answer.error || !Array.isArray(answer.data)) {
      deps.log("status_failed", { message: messageOf(answer.error) });
      return { links, missing };
    }

    const ready: { path: string; size: number }[] = [];
    for (const row of answer.data) {
      const size = toSize(row.storage_size);
      const etag = normalizeEtag(row.storage_etag);
      if (!validStoragePath(row.path) || size == null || !etag) continue;
      if (row.copy_ready) {
        ready.push({ path: row.path, size });
      } else if (!row.copy_claimed) {
        missing.push({ path: row.path, etag, size });
      }
    }
    if (ready.length === 0) return { links, missing };

    if (!answer.data.every((row) => row.reserved)) {
      deps.log("over_budget", { files: ready.length });
      return { links, missing };
    }

    for (const item of ready) {
      links.set(
        item.path,
        await presignGet(
          config,
          r2KeyForStoragePath(item.path),
          stableLinkTiming(item.path, ttlSeconds, deps.now()),
        ),
      );
    }
    return { links, missing };
  } catch (error) {
    deps.log("resolve_failed", { message: messageOf(error) });
    return { links: new Map(), missing };
  }
}

export async function resolveR2ReadUrl(
  path: string,
  ttlSeconds: number,
  deps?: R2ReadDeps,
) {
  const links = await resolveR2ReadUrls([path], ttlSeconds, deps);
  return links.get(path) ?? null;
}

/**
 * Single-request R2 link for server-side proxy routes that fetch R2 directly
 * (never exposing the presigned link to browsers), reserving at most two
 * Class B reads (HEAD + GET fallback, or one GET) under the free-tier cap.
 */
export async function resolveR2ProxyReadUrl(
  path: string,
  ttlSeconds: number,
  deps: R2ReadDeps = defaultR2ReadDeps(),
) {
  return resolveR2ReadUrl(path, ttlSeconds, {
    ...deps,
    flatReadOps: deps.flatReadOps ?? PROXY_FETCH_READ_OPS,
  });
}

export type StorageReadBucket = {
  createSignedUrl?: (
    path: string,
    expiresIn: number,
  ) => Promise<{ data: { signedUrl?: string } | null; error: unknown }>;
  download: (path: string) => Promise<{ data: Blob | null; error: unknown }>;
};

export type DownloadViaR2Options = {
  bucket: StorageReadBucket;
  storagePath: string;
  ttlSeconds?: number;
  // Tests and old callers: a plain link lookup (copies on a miss download the
  // file again). Without it, a miss copies the bytes fetched here.
  resolveProxyUrl?: typeof resolveR2ProxyReadUrl;
  deps?: R2ReadDeps;
  fetchImpl?: typeof fetch;
};

/**
 * Downloads an object through Cloudflare R2 after the caller's own Supabase
 * storage client proves RLS read access via `createSignedUrl` (zero bytes
 * transferred from Supabase on an R2 hit). Falls back to the signed Storage
 * URL or `bucket.download` when R2 is off, uncached, over budget, or errors.
 */
export async function downloadStorageBlobViaR2({
  bucket,
  storagePath,
  ttlSeconds = 300,
  resolveProxyUrl,
  deps,
  fetchImpl = fetch,
}: DownloadViaR2Options): Promise<{ data: Blob | null; error: unknown }> {
  if (typeof bucket.createSignedUrl === "function") {
    const signed = await bucket.createSignedUrl(storagePath, ttlSeconds);
    if (signed.error || !signed.data?.signedUrl) {
      return {
        data: null,
        error: signed.error ?? new Error("Could not sign storage path"),
      };
    }

    let r2Url: string | null = null;
    let missing: R2MissingCopy[] = [];
    let readDeps: R2ReadDeps | null = null;
    if (resolveProxyUrl) {
      r2Url = await resolveProxyUrl(storagePath, ttlSeconds).catch(() => null);
    } else {
      try {
        readDeps = deps ?? defaultR2ReadDeps();
        const lookup = await lookupR2ReadUrls([storagePath], ttlSeconds, {
          ...readDeps,
          flatReadOps: readDeps.flatReadOps ?? PROXY_FETCH_READ_OPS,
        });
        r2Url = lookup.links.get(storagePath) ?? null;
        missing = lookup.missing;
      } catch {
        r2Url = null;
      }
    }
    if (r2Url) {
      try {
        const r2Response = await fetchImpl(r2Url, { cache: "no-store" });
        if (r2Response.ok) {
          return { data: await r2Response.blob(), error: null };
        }
        await r2Response.body?.cancel();
      } catch {
        // Fall through to Supabase Storage on transient R2 errors.
      }
    }

    try {
      const storageResponse = await fetchImpl(signed.data.signedUrl, {
        cache: "no-store",
      });
      if (storageResponse.ok) {
        const blob = await storageResponse.blob();
        if (readDeps && missing.length > 0) {
          scheduleR2Copies(missing, readDeps, {
            path: storagePath,
            blob,
            etag: normalizeEtag(storageResponse.headers.get("etag")),
          });
        }
        return { data: blob, error: null };
      }
      await storageResponse.body?.cancel();
    } catch {
      // Fall through to bucket.download below.
    }
    if (readDeps && missing.length > 0) scheduleR2Copies(missing, readDeps);
  }

  return bucket.download(storagePath);
}

export type StorageBatchReadBucket = StorageReadBucket & {
  createSignedUrls?: (
    paths: string[],
    expiresIn: number,
  ) => Promise<{
    data: { path: string | null; signedUrl?: string | null; error?: string | null }[] | null;
    error: unknown;
  }>;
};

/**
 * downloadStorageBlobViaR2 for a request that reads many files. All the links
 * are made together (one signing call, one status call, one reservation), so
 * each file costs one call instead of four: Cloudflare stops a request at 50
 * (KAL-979). The person's own client still signs every path, so a path RLS
 * hides has no link and is refused. No R2 copies start here; those calls
 * would come out of the same 50.
 */
export function createStorageBlobReader({
  bucket,
  storagePaths,
  ttlSeconds = 300,
  deps,
  fetchImpl = fetch,
}: {
  bucket: StorageBatchReadBucket;
  storagePaths: string[];
  ttlSeconds?: number;
  deps?: R2ReadDeps;
  fetchImpl?: typeof fetch;
}): (storagePath: string) => Promise<{ data: Blob | null; error: unknown }> {
  const paths = [...new Set(storagePaths)];
  let links: Promise<{ signed: Map<string, string>; r2: Map<string, string> } | null> | null = null;

  const makeLinks = async () => {
    if (typeof bucket.createSignedUrls !== "function") return null;
    try {
      const { data, error } = await signInParts((some) => bucket.createSignedUrls!(some, ttlSeconds), paths);
      if (error || !data) return null;
      const signed = new Map<string, string>();
      for (const row of data) {
        if (row.path && row.signedUrl && !row.error) signed.set(row.path, row.signedUrl);
      }
      const readDeps = deps ?? defaultR2ReadDeps();
      const { links: r2 } = await lookupR2ReadUrls([...signed.keys()], ttlSeconds, {
        ...readDeps,
        flatReadOps: readDeps.flatReadOps ?? PROXY_FETCH_READ_OPS,
      }).catch(() => ({ links: new Map<string, string>() }));
      return { signed, r2 };
    } catch {
      return null;
    }
  };

  return async (storagePath) => {
    if (paths.length < 2 || !paths.includes(storagePath)) {
      return downloadStorageBlobViaR2({ bucket, storagePath, ttlSeconds, deps, fetchImpl });
    }
    links ??= makeLinks();
    const made = await links;
    if (!made) return downloadStorageBlobViaR2({ bucket, storagePath, ttlSeconds, deps, fetchImpl });
    const signedUrl = made.signed.get(storagePath);
    if (!signedUrl) return { data: null, error: new Error("Could not sign storage path") };
    let error: unknown = null;
    for (const url of [made.r2.get(storagePath), signedUrl]) {
      if (!url) continue;
      try {
        const response = await fetchImpl(url, { cache: "no-store" });
        if (response.ok) return { data: await response.blob(), error: null };
        await response.body?.cancel();
        error = new Error(`Could not read the file (${response.status})`);
      } catch (caught) {
        error = caught;
      }
    }
    return { data: null, error };
  };
}

/**
 * Batches the lookups made in one tick (a page of PDFs signed together) into
 * one status call and one reservation.
 */
export function createR2ReadResolver(
  ttlSeconds: number,
  depsFactory: () => R2ReadDeps = defaultR2ReadDeps,
) {
  let pending: Map<string, ((url: string | null) => void)[]> | null = null;
  return (path: string): Promise<string | null> =>
    new Promise((resolve) => {
      if (!pending) {
        const batch = new Map<string, ((url: string | null) => void)[]>();
        pending = batch;
        queueMicrotask(async () => {
          pending = null;
          const links = await resolveR2ReadUrls(
            [...batch.keys()],
            ttlSeconds,
            depsFactory(),
          ).catch(() => new Map<string, string>());
          for (const [batchPath, waiters] of batch) {
            for (const done of waiters) done(links.get(batchPath) ?? null);
          }
        });
      }
      const waiters = pending.get(path) ?? [];
      waiters.push(resolve);
      pending.set(path, waiters);
    });
}

/**
 * Copies one object from Storage into R2 under a claim in the ledger. Never
 * throws; returns what happened for the log.
 */
export async function copyToR2(
  path: string,
  expected: { etag: string; size: number },
  config: R2Config,
  deps: Pick<R2ReadDeps, "ledger" | "download" | "log" | "fetchImpl">,
  // The same bytes, already downloaded from Storage for this request: copied
  // as they are, so the copy costs no second Supabase download.
  bytes?: Blob,
): Promise<string> {
  const ledger = deps.ledger();
  let outcome = "failed";
  try {
    const claim = await ledger.rpc("r2_claim_copy", {
      p_path: path,
      p_bytes: expected.size,
      p_class_a: copyWriteOps(expected.size),
    });
    if (claim.error) {
      deps.log("claim_failed", { message: messageOf(claim.error) });
      return "claim_failed";
    }
    if (claim.data !== true) return "not_claimed";

    let etag: string | null = null;
    let size = 0;
    try {
      const res = bytes
        ? new Response(bytes.stream(), {
            headers: {
              etag: `"${expected.etag}"`,
              "content-length": String(bytes.size),
              "content-type": bytes.type || "application/octet-stream",
            },
          })
        : await deps.download(path);
      if (!res.ok || !res.body) {
        await res.body?.cancel();
        outcome = `download_${res.status}`;
      } else {
        etag = normalizeEtag(res.headers.get("etag")) ?? expected.etag;
        const header = res.headers.get("content-length");
        const length = header == null ? NaN : Number(header);
        if (Number.isFinite(length) && length !== expected.size && etag === expected.etag) {
          await res.body.cancel();
          outcome = "size_mismatch";
        } else {
          const put = await putObjectStream(config, r2KeyForStoragePath(path), res.body, {
            contentType: res.headers.get("content-type") ?? "application/octet-stream",
            fetchImpl: deps.fetchImpl,
          });
          size = put.size;
          outcome = "copied";
        }
      }
    } catch (error) {
      outcome = `failed: ${messageOf(error)}`;
    }

    const ok = outcome === "copied";
    const finished = await ledger.rpc("r2_finish_copy", {
      p_path: path,
      p_ok: ok,
      p_etag: ok ? etag : null,
      p_size: ok ? size : expected.size,
    });
    if (finished.error) deps.log("finish_failed", { message: messageOf(finished.error) });
    deps.log("copy", { outcome, size: expected.size });
    return outcome;
  } catch (error) {
    deps.log("copy_failed", { message: messageOf(error) });
    return `failed: ${messageOf(error)}`;
  }
}

function messageOf(error: unknown) {
  if (!error) return "";
  if (typeof error === "object" && "message" in error) {
    return String((error as { message: unknown }).message);
  }
  return String(error);
}
