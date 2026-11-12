import {
  createCrashGate,
  toReportClientErrorArgs,
  type CrashKind,
} from "@walkthrough/shared";

type RpcClient = {
  rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<unknown>;
};

type GlobalHandler = (error: unknown, isFatal?: boolean) => void;
type ErrorUtilsLike = {
  getGlobalHandler: () => GlobalHandler;
  setGlobalHandler: (handler: GlobalHandler) => void;
};

/**
 * Send uncaught JavaScript errors on the phone to client_errors (scrubbed, no
 * personal data), then hand them to React Native's own handler as before.
 * At most 5 reports per app launch; each crash once. Returns a stop function.
 */
export function installMobileCrashReporter(
  client: RpcClient,
  platform: string,
  errorUtils: ErrorUtilsLike | undefined = (
    globalThis as { ErrorUtils?: ErrorUtilsLike }
  ).ErrorUtils,
): () => void {
  if (!errorUtils) return () => {};
  const gate = createCrashGate(5);
  const previous = errorUtils.getGlobalHandler();
  const handler: GlobalHandler = (error, isFatal) => {
    try {
      const err = error instanceof Error ? error : null;
      const kind: CrashKind = "error";
      const args = toReportClientErrorArgs({
        kind,
        message: err?.message ?? String(error),
        stack: err?.stack ?? null,
        platform: `${platform}-app${isFatal ? "-fatal" : ""}`,
      });
      if (gate(args)) {
        void Promise.resolve(client.rpc("report_client_error", args)).catch(() => {});
      }
    } catch {
      // Reporting must never change how the app handles the crash.
    }
    previous?.(error, isFatal);
  };
  errorUtils.setGlobalHandler(handler);
  return () => errorUtils.setGlobalHandler(previous);
}
