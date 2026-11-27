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
export const linkReadOps = (size: number) =>
  Math.ceil(Math.max(size, 1) / RANGE_CHUNK_BYTES) + 4;
// Server-side proxy routes (/file, /shared/.../asset) never hand the link to
// the browser and make at most two R2 requests (HEAD + GET fallback, or 1 GET).
export const PROXY_FETCH_READ_OPS = 2;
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

type RpcResult<T> = PromiseLike<{ data: T | null; error: unknown }>;

export type R2LedgerClient = {
  rpc: {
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
  readOps?: (size: number) => number;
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

/**
 * R2 links for the paths that have a current copy and fit under the cap.
 * Paths without one start a background copy and are left out. Never throws.
 */
export async function resolveR2ReadUrls(
  paths: string[],
  ttlSeconds: number,
  deps: R2ReadDeps = defaultR2ReadDeps(),
): Promise<Map<string, string>> {
  const links = new Map<string, string>();
  const config = deps.config;
  const wanted = [...new Set(paths.filter(validStoragePath))];
  if (!config || wanted.length === 0) return links;

  try {
    const ledger = deps.ledger();
    const answer = await withTimeout(
      ledger.rpc("r2_read_status", { p_paths: wanted }),
      deps.timeoutMs,
    );
    if (!answer) {
      deps.log("status_timeout", { paths: wanted.length });
      return links;
    }
    if (answer.error || !Array.isArray(answer.data)) {
      deps.log("status_failed", { message: messageOf(answer.error) });
      return links;
    }

    const ready: { path: string; size: number }[] = [];
    for (const row of answer.data) {
      const size = toSize(row.storage_size);
      const etag = normalizeEtag(row.storage_etag);
      if (!validStoragePath(row.path) || size == null || !etag) continue;
      if (row.copy_ready) {
        ready.push({ path: row.path, size });
      } else if (!row.copy_claimed) {
        const expected = { etag, size };
        const path = row.path;
        deps.background(() => copyToR2(path, expected, config, deps));
      }
    }
    if (ready.length === 0) return links;

    const readOps = deps.readOps ?? linkReadOps;
    const reads = ready.reduce((sum, item) => sum + readOps(item.size), 0);
    const reserved = await withTimeout(
      ledger.rpc("r2_reserve", { p_class_a: 0, p_class_b: reads }),
      deps.timeoutMs,
    );
    if (!reserved || reserved.error || reserved.data !== true) {
      deps.log("over_budget_or_failed", {
        class_b: reads,
        message: reserved ? messageOf(reserved.error) : "timeout",
      });
      return links;
    }

    for (const item of ready) {
      links.set(
        item.path,
        await presignGet(config, r2KeyForStoragePath(item.path), {
          expiresIn: ttlSeconds,
          now: deps.now(),
        }),
      );
    }
    return links;
  } catch (error) {
    deps.log("resolve_failed", { message: messageOf(error) });
    return new Map();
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
    readOps: deps.readOps ?? (() => PROXY_FETCH_READ_OPS),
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
  resolveProxyUrl?: typeof resolveR2ProxyReadUrl;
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
  resolveProxyUrl = resolveR2ProxyReadUrl,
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

    const r2Url = await resolveProxyUrl(storagePath, ttlSeconds).catch(() => null);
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
        return { data: await storageResponse.blob(), error: null };
      }
      await storageResponse.body?.cancel();
    } catch {
      // Fall through to bucket.download below.
    }
  }

  return bucket.download(storagePath);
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
      const res = await deps.download(path);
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
