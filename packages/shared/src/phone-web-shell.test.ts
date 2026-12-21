import { describe, expect, it } from "vitest";
import {
  parseWebToShell,
  phoneWebShellBootScript,
  phoneWebShellUrl,
  readPhoneWebShellCaps,
} from "./phone-web-shell";

const tokens = { accessToken: "a", refreshToken: "r", userId: "u" };

describe("phone web shell bridge", () => {
  it("reads the page's messages and drops anything else", () => {
    expect(parseWebToShell('{"v":1,"type":"ready"}')).toEqual({ v: 1, type: "ready" });
    expect(parseWebToShell({ v: 1, type: "session", session: tokens })).toEqual({
      v: 1,
      type: "session",
      session: tokens,
    });
    expect(parseWebToShell({ v: 1, type: "session", session: { accessToken: "a" } })).toBeNull();
    expect(parseWebToShell({ v: 2, type: "ready" })).toBeNull();
    expect(parseWebToShell({ v: 1, type: "unknown" })).toBeNull();
    expect(parseWebToShell("not json")).toBeNull();
    expect(parseWebToShell({ v: 1, type: "open-external", url: "javascript:alert(1)" })).toBeNull();
    expect(parseWebToShell({ v: 1, type: "open-external", url: "https://kalvoe.com" })).toEqual({
      v: 1,
      type: "open-external",
      url: "https://kalvoe.com",
    });
  });

  it("reads the caps native sets, keeping a bad session out", () => {
    expect(readPhoneWebShellCaps({ v: 1, session: tokens })).toEqual({ v: 1, session: tokens });
    expect(readPhoneWebShellCaps({ v: 1, session: { accessToken: "" } })).toEqual({ v: 1, session: null });
    expect(readPhoneWebShellCaps(undefined)).toBeNull();
    expect(readPhoneWebShellCaps({ v: 9 })).toBeNull();
  });

  it("marks the page's address as the shell", () => {
    expect(phoneWebShellUrl("https://walkthru.kalvoe.com/")).toBe(
      "https://walkthru.kalvoe.com/?nativeShell=expo",
    );
    expect(phoneWebShellUrl("https://walkthru.kalvoe.com", "/walkthroughs/w1")).toBe(
      "https://walkthru.kalvoe.com/walkthroughs/w1?nativeShell=expo",
    );
  });

  it("writes a boot script that can't close its own script tag", () => {
    const script = phoneWebShellBootScript({
      v: 1,
      session: { accessToken: "</script><b>", refreshToken: "r", userId: "u" },
    });
    expect(script).not.toContain("</script>");
    const win: Record<string, unknown> = {};
    new Function("window", script)(win);
    expect(win.__walkthruNativeShell).toEqual({
      v: 1,
      session: { accessToken: "</script><b>", refreshToken: "r", userId: "u" },
    });
  });
});
