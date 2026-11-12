import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { reportServerError } from "./server-crash-report";

const baseEvent = {
  name: "upload.flow.failed" as const,
  timestamp: "2026-11-12T00:00:00.000Z",
};

describe("server crash reports", () => {
  it("reports error and fatal events, not info or warn", async () => {
    const rpc = vi.fn(async () => ({}));
    const env = { VERCEL_ENV: "production", VERCEL_GIT_COMMIT_SHA: "abcdef1234567890" };
    reportServerError({ ...baseEvent, severity: "info" }, () => ({ rpc }), env);
    reportServerError({ ...baseEvent, severity: "warn" }, () => ({ rpc }), env);
    reportServerError(
      { ...baseEvent, severity: "error", error: { name: "Error", message: "timeout for jo@x.com" } },
      () => ({ rpc }),
      env,
    );
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(rpc).toHaveBeenCalledTimes(1);
    const [fn, args] = rpc.mock.calls[0] as unknown as [string, Record<string, unknown>];
    expect(fn).toBe("report_client_error");
    expect(args.p_kind).toBe("server");
    expect(args.p_platform).toBe("server-production");
    expect(args.p_build).toBe("abcdef123456");
    expect(String(args.p_message)).toContain("upload.flow.failed");
    expect(String(args.p_message)).not.toContain("jo@x.com");
  });

  it("stays quiet in tests and when the admin client fails", async () => {
    const rpc = vi.fn();
    reportServerError({ ...baseEvent, severity: "error" }, () => ({ rpc }), { VITEST: "true" });
    expect(() =>
      reportServerError({ ...baseEvent, severity: "fatal" }, () => {
        throw new Error("no credentials");
      }, {}),
    ).not.toThrow();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(rpc).not.toHaveBeenCalled();
  });
});
