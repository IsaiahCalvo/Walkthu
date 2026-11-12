import { describe, expect, it, vi } from "vitest";
import { installMobileCrashReporter } from "./crashReporter";

type Handler = (error: unknown, isFatal?: boolean) => void;

function fakeErrorUtils() {
  let handler: Handler = vi.fn();
  return {
    getGlobalHandler: () => handler,
    setGlobalHandler: (next: Handler) => {
      handler = next;
    },
    current: () => handler,
  };
}

describe("mobile crash reporter", () => {
  it("reports once, scrubbed, and still calls React Native's handler", async () => {
    const utils = fakeErrorUtils();
    const original = utils.current();
    const rpc = vi.fn(async () => ({}));
    const stop = installMobileCrashReporter({ rpc }, "ios", utils);

    const boom = new Error('Upload of "Site Walk 3" failed for jo@x.com');
    utils.current()(boom, true);
    utils.current()(boom, true);

    expect(rpc).toHaveBeenCalledTimes(1);
    const [, args] = rpc.mock.calls[0] as unknown as [string, Record<string, unknown>];
    expect(args.p_platform).toBe("ios-app-fatal");
    expect(String(args.p_message)).not.toContain("Site Walk 3");
    expect(String(args.p_message)).not.toContain("jo@x.com");
    expect(original).toHaveBeenCalledTimes(2);

    stop();
    expect(utils.current()).toBe(original);
  });

  it("does nothing without ErrorUtils", () => {
    expect(installMobileCrashReporter({ rpc: vi.fn() }, "web", undefined)()).toBeUndefined();
  });
});
