import { describe, expect, it } from "vitest";
import {
  parseShellToWeb,
  parseWebToShell,
  phoneWebShellEventScript,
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
    expect(readPhoneWebShellCaps({ v: 1, session: tokens })).toEqual({
      v: 1,
      session: tokens,
      recording: false,
      files: false,
      authReturnTo: null,
      signIn: false,
      asks: false,
      store: false,
    });
    expect(readPhoneWebShellCaps({ v: 1, session: { accessToken: "" }, recording: true })).toEqual({
      v: 1,
      session: null,
      recording: true,
      files: false,
      authReturnTo: null,
      signIn: false,
      asks: false,
      store: false,
    });
    expect(readPhoneWebShellCaps({ v: 1, session: null, files: true, authReturnTo: "walkthrough://drive" })).toMatchObject({
      files: true,
      authReturnTo: "walkthrough://drive",
    });
    expect(readPhoneWebShellCaps(undefined)).toBeNull();
    expect(readPhoneWebShellCaps({ v: 9 })).toBeNull();
  });

  it("reads the page's ask to sign in, and only a page of our own to come back to (KAL-992)", () => {
    const ask = (next: unknown) => parseWebToShell({ v: 1, type: "sign-in", next });
    expect(ask("/try?file=1")).toEqual({ v: 1, type: "sign-in", next: "/try?file=1" });
    for (const next of ["//evil.example", "/\\evil.example", "https://evil.example", "try", 5, undefined]) {
      expect(ask(next)).toEqual({ v: 1, type: "sign-in", next: null });
    }
    expect(readPhoneWebShellCaps({ v: 1, session: null, signIn: true })?.signIn).toBe(true);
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
      recording: false,
    });
    expect(script).not.toContain("</script>");
    const win: Record<string, unknown> = {};
    new Function("window", script)(win);
    expect(win.__walkthruNativeShell).toEqual({
      v: 1,
      session: { accessToken: "</script><b>", refreshToken: "r", userId: "u" },
      recording: false,
    });
  });

  it("reads the page's Light, Dark or Match system", () => {
    const pick = (appearance: unknown) => parseWebToShell({ v: 1, type: "appearance", appearance });
    for (const appearance of ["light", "dark", "system"]) {
      expect(pick(appearance)).toEqual({ v: 1, type: "appearance", appearance });
    }
    expect(pick("blue")).toBeNull();
  });

  it("reads a page's ask for the caps it began without", () => {
    expect(parseWebToShell('{"v":1,"type":"caps"}')).toEqual({ v: 1, type: "caps" });
    expect(parseWebToShell('{"v":2,"type":"caps"}')).toBeNull();
  });

  it("reads file pieces and sign-in requests, and native's answers to them", () => {
    const chunk = { v: 1, type: "file-chunk", id: "f1", index: 0, last: true, name: "Plan.pdf", mime: "application/pdf", data: "JVBE" };
    expect(parseWebToShell(JSON.stringify(chunk))).toEqual(chunk);
    expect(parseWebToShell({ ...chunk, mime: "" })).toMatchObject({ mime: "application/octet-stream" });
    expect(parseWebToShell({ ...chunk, id: "" })).toBeNull();
    expect(parseWebToShell({ ...chunk, index: -1 })).toBeNull();
    expect(parseWebToShell({ ...chunk, data: 5 })).toBeNull();
    expect(parseWebToShell({ v: 1, type: "open-auth", id: "a1", url: "https://walkthru.kalvoe.com/x" })).toEqual({
      v: 1, type: "open-auth", id: "a1", url: "https://walkthru.kalvoe.com/x",
    });
    expect(parseWebToShell({ v: 1, type: "open-auth", id: "a1", url: "walkthrough://x" })).toBeNull();
    expect(parseShellToWeb({ v: 1, type: "file-result", id: "f1", ok: true })).toEqual({ v: 1, type: "file-result", id: "f1", ok: true });
    expect(parseShellToWeb({ v: 1, type: "auth-result", id: "a1" })).toEqual({ v: 1, type: "auth-result", id: "a1", url: null });
    expect(parseShellToWeb({ v: 1, type: "auth-result" })).toBeNull();
    expect(parseShellToWeb({ v: 1, type: "keyboard", height: 312.4 })).toEqual({ v: 1, type: "keyboard", height: 312.4 });
    expect(parseShellToWeb({ v: 1, type: "keyboard", height: -3 })).toEqual({ v: 1, type: "keyboard", height: 0 });
    expect(parseShellToWeb({ v: 1, type: "keyboard" })).toBeNull();
  });

  it("reads the page's Start and Stop, and native's recorder news", () => {
    expect(parseWebToShell({ v: 1, type: "record", action: "start", walkthroughId: "w1" })).toEqual({
      v: 1,
      type: "record",
      action: "start",
      walkthroughId: "w1",
    });
    expect(parseWebToShell({ v: 1, type: "record", action: "louder", walkthroughId: "w1" })).toBeNull();
    expect(parseWebToShell({ v: 1, type: "record", action: "stop", walkthroughId: "" })).toBeNull();

    expect(parseShellToWeb({ v: 1, type: "record-state", phase: "recording", walkthroughId: "w1", startedAtMs: 5 })).toEqual({
      v: 1,
      type: "record-state",
      phase: "recording",
      walkthroughId: "w1",
      startedAtMs: 5,
      // An older phone build says nothing of pausing: it can't.
      canPause: false,
      pausedAtMs: null,
      pausedMs: 0,
    });
    const paused = { v: 1, type: "record-state", phase: "recording", walkthroughId: "w1", startedAtMs: 5, canPause: true, pausedAtMs: 9, pausedMs: 2 };
    expect(parseShellToWeb(paused)).toEqual(paused);
    const pause = { v: 1, type: "record", action: "pause", walkthroughId: "w1" };
    expect(parseWebToShell(JSON.stringify(pause))).toEqual(pause);
    expect(parseShellToWeb({ v: 1, type: "record-state", phase: "loud" })).toBeNull();
    expect(parseShellToWeb({ v: 1, type: "record-result", action: "stop", walkthroughId: "w1", ok: true })).toEqual({
      v: 1,
      type: "record-result",
      action: "stop",
      walkthroughId: "w1",
      ok: true,
      message: null,
    });
    expect(parseShellToWeb("{}")).toBeNull();
  });

  it("carries the page's ask for the camera or microphone, and native's answer", () => {
    const ask = { v: 1, type: "ask", id: "ask-1", media: "camera" };
    expect(parseWebToShell(JSON.stringify(ask))).toEqual(ask);
    expect(parseWebToShell({ ...ask, media: "photo" })).toEqual({ ...ask, media: "photo" });
    expect(parseWebToShell({ ...ask, media: "contacts" })).toBeNull();
    expect(parseShellToWeb({ v: 1, type: "ask-result", id: "ask-1", ok: true })).toEqual({
      v: 1, type: "ask-result", id: "ask-1", ok: true,
    });
    expect(readPhoneWebShellCaps({ v: 1, session: null, asks: true })?.asks).toBe(true);
    expect(readPhoneWebShellCaps({ v: 1, session: null })?.asks).toBe(false);
  });

  it("carries the App Store's questions and answers, and only the methods it has (KAL-1087)", () => {
    const ask = { v: 1, type: "store", id: "store-1", method: "buy", args: { id: "p", account: "a" } };
    expect(parseWebToShell(JSON.stringify(ask))).toEqual(ask);
    expect(parseWebToShell({ ...ask, method: "constructor" })).toBeNull();
    expect(parseWebToShell({ ...ask, args: ["p"] })).toBeNull();
    expect(parseWebToShell({ ...ask, args: null })).toBeNull();
    expect(parseWebToShell({ ...ask, id: "" })).toBeNull();
    const answer = { v: 1, type: "store-result", id: "store-1", result: { state: "bought" }, failed: null };
    expect(parseShellToWeb(answer)).toEqual(answer);
    expect(parseShellToWeb({ ...answer, failed: "No." })).toEqual({ ...answer, result: null, failed: "No." });
    expect(parseShellToWeb({ ...answer, result: "x" })).toEqual({ ...answer, result: null });
    expect(parseShellToWeb({ v: 1, type: "store-change", more: 1 })).toEqual({ v: 1, type: "store-change" });
    expect(readPhoneWebShellCaps({ v: 1, session: null, store: true })?.store).toBe(true);
    expect(readPhoneWebShellCaps({ v: 1, session: null, store: "yes" })?.store).toBe(false);
  });

  it("writes an event script that hands the page one message", () => {
    const message = {
      v: 1 as const,
      type: "record-result" as const,
      action: "start" as const,
      walkthroughId: "w1",
      ok: false,
      message: "</script> no mic",
    };
    const script = phoneWebShellEventScript(message);
    expect(script).not.toContain("</script>");
    const seen: unknown[] = [];
    class FakeEvent {
      constructor(public type: string, public init: { detail: unknown }) {}
    }
    const win = { dispatchEvent: (e: FakeEvent) => seen.push([e.type, e.init.detail]) };
    new Function("window", "CustomEvent", script)(win, FakeEvent);
    expect(seen).toEqual([["walkthru-native-shell", message]]);
  });
});
