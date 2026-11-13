// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { installBrowserCrashReporter } from "./browser-crash-report";

describe("browser crash reporter", () => {
  it("sends uncaught errors and rejections, scrubbed, once each", async () => {
    const rpc = vi.fn(async () => ({ data: true, error: null }));
    const stop = installBrowserCrashReporter({ rpc }, window);

    const boom = new Error('Failed to open "Lobby Plan" for jo@site.com');
    window.dispatchEvent(new ErrorEvent("error", { error: boom, message: boom.message }));
    window.dispatchEvent(new ErrorEvent("error", { error: boom, message: boom.message }));
    const rejection = new Event("unhandledrejection") as Event & { reason?: unknown };
    rejection.reason = new Error("network down");
    window.dispatchEvent(rejection);
    // A broken image fires "error" with no error object or message.
    window.dispatchEvent(new ErrorEvent("error"));
    const remove = vi.spyOn(window, "removeEventListener");
    stop();
    expect(remove).toHaveBeenCalledWith("error", expect.any(Function));
    expect(remove).toHaveBeenCalledWith("unhandledrejection", expect.any(Function));

    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(rpc).toHaveBeenCalledTimes(2);
    const [fn, first] = rpc.mock.calls[0] as unknown as [string, Record<string, unknown>];
    expect(fn).toBe("report_client_error");
    expect(first.p_kind).toBe("error");
    expect(String(first.p_message)).not.toContain("Lobby Plan");
    expect(String(first.p_message)).not.toContain("jo@site.com");
    expect((rpc.mock.calls[1] as unknown as [string, Record<string, unknown>])[1].p_kind).toBe("rejection");
  });

  it("never throws when the report fails", async () => {
    const rpc = vi.fn(() => Promise.reject(new Error("offline")));
    const stop = installBrowserCrashReporter({ rpc }, window);
    expect(() =>
      window.dispatchEvent(new ErrorEvent("error", { error: new Error("unique-1") })),
    ).not.toThrow();
    stop();
    await Promise.resolve();
  });
});
