import "server-only";

import { createSupabaseAdminClient } from "@/lib/supabase-admin";
import { type R2Config, r2ConfigFromEnv, r2KeyForStoragePath, r2Request } from "./r2-client";
import { validStoragePath } from "./r2-reads";

// A browser could not read an R2 link it was given (a 404 from R2). The copy
// record said the copy was there, so every later open would get the same dead
// link. Ask R2 once; if it has no such object, clear the record's source ETag
// so r2_read_status stops calling it ready: the next open is served from
// Supabase and copies the file again. A record is never deleted here, so its
// reserved bytes stay counted until the new copy replaces them.
//
// Callers check access first (the user's own client must see the file).

export type R2MissOutcome = "off" | "over_budget" | "present" | "cleared" | "unknown";

type QueryResult = PromiseLike<{ data: unknown; error: unknown }>;

export type R2MissClient = {
  rpc: (fn: "r2_reserve", args: { p_class_a: number; p_class_b: number }) => QueryResult;
  from: (table: "r2_object_copies") => {
    update: (values: { src_etag: null; copied_at: null }) => {
      eq: (column: "path", value: string) => QueryResult;
    };
  };
};

export type R2MissDeps = {
  config: R2Config | null;
  admin: () => R2MissClient;
  fetchImpl: typeof fetch;
};

export function defaultR2MissDeps(): R2MissDeps {
  return {
    config: r2ConfigFromEnv(),
    admin: () => createSupabaseAdminClient() as unknown as R2MissClient,
    fetchImpl: fetch,
  };
}

export async function reportR2CopyMissing(
  path: string,
  deps: R2MissDeps = defaultR2MissDeps(),
): Promise<R2MissOutcome> {
  const config = deps.config;
  if (!config || !validStoragePath(path)) return "off";
  try {
    const admin = deps.admin();
    // A HEAD is one Class B read; keep it inside the free-tier cap too.
    const reserved = await admin.rpc("r2_reserve", { p_class_a: 0, p_class_b: 1 });
    if (reserved.error || reserved.data !== true) return "over_budget";

    const res = await r2Request(config, "HEAD", r2KeyForStoragePath(path), {
      fetchImpl: deps.fetchImpl,
    });
    await res.body?.cancel();
    if (res.ok) return "present";
    if (res.status !== 404) return "unknown";

    const cleared = await admin
      .from("r2_object_copies")
      .update({ src_etag: null, copied_at: null })
      .eq("path", path);
    if (cleared.error) {
      console.warn(
        "[r2-miss] clear_failed",
        JSON.stringify({ message: String((cleared.error as { message?: unknown }).message ?? cleared.error) }),
      );
      return "unknown";
    }
    console.warn("[r2-miss] cleared", JSON.stringify({ path }));
    return "cleared";
  } catch (error) {
    console.warn(
      "[r2-miss] failed",
      JSON.stringify({ message: error instanceof Error ? error.message : String(error) }),
    );
    return "unknown";
  }
}
