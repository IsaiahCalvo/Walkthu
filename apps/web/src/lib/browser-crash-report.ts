import {
  browserOf,
  createCrashGate,
  toReportClientErrorArgs,
  type CrashKind,
} from "@walkthrough/shared";
import { recordCrash } from "@/lib/crash-log";
import { usageStatsOn } from "@/lib/usage-stats";

type RpcClient = {
  rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<unknown>;
};

// The Supabase client is loaded only when a crash is actually reported, so
// the reporter adds almost nothing to each page's first download.
export type RpcClientSource = RpcClient | (() => Promise<RpcClient>);

async function resolveClient(source: RpcClientSource): Promise<RpcClient> {
  return typeof source === "function" ? source() : source;
}

// One gate per page load: at most 5 reports, each crash once.
const gate = createCrashGate(5);

export function browserPlatform(win: Window | undefined = globalThis.window): string {
  if (!win) return "unknown";
  return (win.innerWidth || 0) < 768 ? "web-phone" : "web-desktop";
}

export function reportBrowserCrash(
  client: RpcClientSource,
  kind: CrashKind,
  error: unknown,
  win: Window | undefined = globalThis.window,
  /** The code the crash screen shows, so the record can be found by it. */
  reportId?: string,
): void {
  const err = error instanceof Error ? error : null;
  const message =
    err?.message ??
    (typeof error === "string" ? error : error == null ? null : String(error));
  const args = toReportClientErrorArgs({
    kind,
    reportId,
    message,
    stack: err?.stack ?? null,
    route: win?.location?.pathname ?? null,
    build: process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA?.slice(0, 12) ?? null,
    platform: browserPlatform(win),
    browser: browserOf(win?.navigator?.userAgent),
  });
  // Settings > Crash reports lists it on this device; the copy to us only goes
  // while "Send usage statistics" is on.
  recordCrash(args);
  if (!usageStatsOn()) return;
  if (!gate(args)) return;
  void resolveClient(client)
    .then((resolved) => resolved.rpc("report_client_error", args))
    .then(undefined, () => {
      // Offline or blocked: drop it. Crash reports must never crash the page.
    });
}

/**
 * True for an error thrown by code typed into the console or run by a test
 * tool (its stack names no file, only "<anonymous>"), not by Walkthru. One
 * such error on /try was mailed as a Walkthru crash on 2026-12-17.
 */
export function isInjectedScriptError(stack: string | null | undefined): boolean {
  const frames = (stack ?? "").split("\n").map((line) => line.trim()).filter((line) => line.startsWith("at "));
  if (frames.length === 0) return false;
  return frames.every((frame) => frame.includes("<anonymous>") && !/[a-z]+:\/\/|blob:/i.test(frame));
}

/** Listen for uncaught errors on the page; returns a stop function. */
export function installBrowserCrashReporter(
  client: RpcClientSource,
  win: Window = window,
): () => void {
  const onError = (event: ErrorEvent) => {
    // Resource load errors (img/script 404) have no `error`; skip them.
    if (!event.error && !event.message) return;
    if (event.error instanceof Error && isInjectedScriptError(event.error.stack)) return;
    reportBrowserCrash(client, "error", event.error ?? event.message, win);
  };
  const onRejection = (event: PromiseRejectionEvent) => {
    reportBrowserCrash(client, "rejection", event.reason, win);
  };
  win.addEventListener("error", onError);
  win.addEventListener("unhandledrejection", onRejection);
  return () => {
    win.removeEventListener("error", onError);
    win.removeEventListener("unhandledrejection", onRejection);
  };
}
