import "server-only";

import { toReportClientErrorArgs } from "@walkthrough/shared";
import type { ObservabilityEvent } from "@/lib/observability";

type RpcClient = {
  rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<unknown>;
};

// Server errors join browser and phone crashes in client_errors, so the daily
// summary and the hourly alerts see all of them in one place. Fire and forget:
// a failed report must never change what the caller returns.
export function reportServerError(
  event: ObservabilityEvent,
  createAdmin: () => RpcClient | Promise<RpcClient> = defaultAdmin,
  env: Record<string, string | undefined> = process.env,
): void {
  if (event.severity !== "error" && event.severity !== "fatal") return;
  if (env.NODE_ENV === "test" || env.VITEST) return;
  const args = toReportClientErrorArgs({
    kind: "server",
    // Event names (e.g. "upload.flow.failed") group well and carry no data.
    message: [event.name, event.error?.message ?? event.message]
      .filter(Boolean)
      .join(": "),
    stack: event.error?.stack ?? null,
    build: env.VERCEL_GIT_COMMIT_SHA?.slice(0, 12) ?? null,
    platform: env.VERCEL_ENV ? `server-${env.VERCEL_ENV}` : "server",
  });
  void (async () => {
    try {
      const admin = await createAdmin();
      await admin.rpc("report_client_error", args);
    } catch {
      // Missing credentials or a network failure: the console log remains.
    }
  })();
}

async function defaultAdmin(): Promise<RpcClient> {
  const { createSupabaseAdminClient } = await import("@/lib/supabase-admin");
  return createSupabaseAdminClient() as unknown as RpcClient;
}
