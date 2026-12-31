// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { DESKTOP_RETURN_FIELD, desktopReturn } from "@/lib/auth-redirect";
import { connectDrive } from "@/lib/microsoft-drive";
import { openSignInTab } from "@/lib/sign-in-tab";
import { addDesktopReturn } from "./desktop-app";

// KAL-1078: Google refuses to sign anyone in inside an app's window, so the
// desktop app opens each sign-in in the person's own browser.

const RETURN = "http://127.0.0.1:50123/0123456789abcdef01234567";
const BACK = "50123-0123456789abcdef01234567";

const client = (answers: Record<string, unknown>) => {
  const invoke = vi.fn(async (_name: string, { body }: { body: Record<string, unknown> }) => ({ data: answers[String(body.action)] ?? {}, error: null }));
  return { client: { functions: { invoke } }, sent: () => invoke.mock.calls.map(([, { body }]) => body) };
};
const bridge = (answer: { result: string; code: string | null } | null) => {
  const drive = { start: vi.fn(async () => BACK), open: vi.fn(async (_url: string) => answer), cancel: vi.fn() };
  window.kalvoeDesktop = { platform: "darwin", signInReturn: vi.fn(async () => RETURN), drive };
  return drive;
};

describe("sign-in from the desktop app", () => {
  beforeEach(() => vi.spyOn(window, "open").mockReturnValue(null));
  afterEach(() => {
    delete window.kalvoeDesktop;
    vi.restoreAllMocks();
  });

  it("gives the way back to this computer, and nothing on the web or in an older app", async () => {
    const form = new FormData();
    await addDesktopReturn(form, "https://app.example/auth/callback");
    window.kalvoeDesktop = { platform: "win32" };
    await addDesktopReturn(form, "https://app.example/auth/callback");
    expect(form.has(DESKTOP_RETURN_FIELD)).toBe(false);
    bridge(null);
    await addDesktopReturn(form, "https://app.example/auth/callback");
    expect(window.kalvoeDesktop?.signInReturn).toHaveBeenCalledWith("https://app.example/auth/callback");
    expect(desktopReturn(form)).toBe(RETURN);
  });

  it("the server takes only an address on the person's own computer", () => {
    for (const value of ["https://evil.example/", "http://127.0.0.1.evil.example:50123/0123456789abcdef01234567", "http://127.0.0.1:50123/x", `${RETURN}/more`, ""]) {
      const form = new FormData();
      form.set(DESKTOP_RETURN_FIELD, value);
      expect(desktopReturn(form), value).toBe(null);
    }
  });

  it("connects Google Drive with no window of its own", async () => {
    const drive = bridge({ result: "finish", code: "ABCD-1234" });
    const server = client({ connect: { url: "https://accounts.google.com/o/oauth2/v2/auth" }, claim: { ok: true } });
    const tab = openSignInTab("Google");
    expect(tab).not.toBe(null);
    expect(await connectDrive(server.client, "google", { tab })).toEqual({ ok: true });
    expect(window.open).not.toHaveBeenCalled();
    expect(drive.open).toHaveBeenCalledWith("https://accounts.google.com/o/oauth2/v2/auth");
    expect(server.sent()).toEqual([
      expect.objectContaining({ action: "connect", client: "desktop", back: BACK }),
      expect.objectContaining({ action: "claim", provider: "google", code: "ABCD-1234" }),
    ]);
  });

  it("says why when a drive was not connected", async () => {
    const server = client({ connect: { url: "https://accounts.google.com/x" } });
    for (const [answer, words] of [
      [null, "Google sign-in was closed. Try again."],
      [{ result: "cancelled", code: null }, "Google sign-in was closed. Try again."],
      [{ result: "no_access", code: null }, "Google was not connected: Walkthru needs permission to open and save your files."],
      [{ result: "failed", code: null }, "Google sign-in did not finish. Try again."],
    ] as const) {
      bridge(answer);
      expect(await connectDrive(server.client, "google")).toEqual({ ok: false, error: words });
    }
  });

  it("stops waiting when the person closes the window that asked", async () => {
    const drive = bridge(null);
    let stop: (value: null) => void = () => {};
    drive.open.mockReturnValue(new Promise((resolve) => { stop = resolve; }));
    drive.cancel.mockImplementation(() => stop(null));
    let closed = false;
    const wait = connectDrive(client({ connect: { url: "https://accounts.google.com/x" } }).client, "google", { cancelled: () => closed });
    closed = true;
    expect(await wait).toEqual({ ok: false, error: "Google sign-in was closed. Try again." });
  });

  it("the finish page hands its answer to the app, and explains a refusal after", () => {
    const script = readFileSync("public/google-connected.html", "utf8").match(/<script>([\s\S]*?)<\/script>/)![1];
    const run = (search: string, hash = "") => {
      const location = { origin: "https://app.example", pathname: "/google-connected.html", search, hash, replace: vi.fn() };
      const box = { textContent: "", className: "", hidden: false, setAttribute() {} };
      vm.runInNewContext(script, {
        location, URLSearchParams, URL, Date, JSON, setTimeout: () => 0, setInterval: () => 0, clearInterval() {}, history: { replaceState() {} },
        localStorage: { getItem: () => null, setItem() {}, removeItem() {} }, window: { addEventListener() {} },
        document: { documentElement: box, getElementById: () => box },
      });
      return location.replace.mock.calls[0]?.[0] ?? null;
    };
    expect(run(`?result=finish&app=desktop&back=${BACK}`, "#code=ABCD-1234")).toBe(`${RETURN}?provider=google&result=finish&code=ABCD-1234`);
    expect(run(`?result=cancelled&app=desktop&back=${BACK}`)).toBe(
      `${RETURN}?provider=google&result=cancelled&next=${encodeURIComponent(`https://app.example/google-connected.html?result=cancelled&app=desktop&back=${BACK}&told=1`)}`);
    expect(run(`?result=cancelled&app=desktop&back=${BACK}&told=1`)).toBe(null);
    expect(run("?result=finish&app=desktop&back=80-evil", "#code=ABCD-1234")).toBe(null);
  });
});
