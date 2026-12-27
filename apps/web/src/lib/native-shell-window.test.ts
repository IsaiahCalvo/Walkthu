// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PHONE_WEB_SHELL_EVENT } from "@walkthrough/shared";
import { installNativeShellWindow, nativeShellSignIn, saveFileThroughNativeShell } from "./native-shell-window";

type Posted = { type: string; id?: string; [key: string]: unknown };
const shell = window as unknown as { __walkthruNativeShell?: unknown; ReactNativeWebView?: unknown };
let posted: Posted[] = [];
let undo = () => {};

function answer(detail: Record<string, unknown>) {
  window.dispatchEvent(new CustomEvent(PHONE_WEB_SHELL_EVENT, { detail: { v: 1, ...detail } }));
}

function enterShell(caps: Record<string, unknown> = { files: true, authReturnTo: "walkthrough://drive" }) {
  shell.__walkthruNativeShell = { v: 1, session: null, ...caps };
  shell.ReactNativeWebView = {
    postMessage: (raw: string) => {
      const message = JSON.parse(raw) as Posted;
      posted.push(message);
      if (message.type === "file-chunk" && message.last) answer({ type: "file-result", id: message.id, ok: true });
    },
  };
  undo = installNativeShellWindow(window);
}

function clickLink(attributes: Record<string, string>) {
  const link = document.createElement("a");
  for (const [name, value] of Object.entries(attributes)) link.setAttribute(name, value);
  document.body.appendChild(link);
  const event = new MouseEvent("click", { bubbles: true, cancelable: true });
  link.dispatchEvent(event);
  link.remove();
  return event;
}

beforeEach(() => {
  posted = [];
});
afterEach(() => {
  undo();
  undo = () => {};
  delete shell.__walkthruNativeShell;
  delete shell.ReactNativeWebView;
  vi.unstubAllGlobals();
});

describe("the phone app's downloads and tabs", () => {
  it("leaves a browser alone", () => {
    const open = window.open;
    undo = installNativeShellWindow(window);
    expect(window.open).toBe(open);
    expect(nativeShellSignIn(window)).toBeNull();
  });

  it("sends a file in pieces that join back into the same bytes", async () => {
    enterShell();
    const bytes = new Uint8Array(3 * 128 * 1024 + 10).map((_, i) => i % 251);
    expect(await saveFileThroughNativeShell(new Blob([bytes], { type: "application/pdf" }), "Plan.pdf")).toBe(true);
    expect(posted.map((p) => [p.type, p.index, p.last, p.name, p.mime])).toEqual([
      ["file-chunk", 0, false, "Plan.pdf", "application/pdf"],
      ["file-chunk", 1, true, "Plan.pdf", "application/pdf"],
    ]);
    const joined = Buffer.concat(posted.map((p) => Buffer.from(p.data as string, "base64")));
    expect(joined.equals(Buffer.from(bytes))).toBe(true);
  });

  it("saves a clicked download link through the phone", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, blob: async () => new Blob(["a,b"], { type: "text/csv" }) })));
    enterShell();
    const event = clickLink({ href: "https://files.example/x", download: "annotations.csv" });
    expect(event.defaultPrevented).toBe(true);
    await vi.waitFor(() => expect(posted).toHaveLength(1));
    expect(posted[0]).toMatchObject({ type: "file-chunk", name: "annotations.csv" });
  });

  it("keeps the old behaviour on a phone build that can't save files", () => {
    enterShell({});
    expect(clickLink({ href: "https://files.example/x", download: "a.csv" }).defaultPrevented).toBe(false);
    expect(nativeShellSignIn(window)).toBeNull();
  });

  it("opens a link to another site outside the app", () => {
    enterShell();
    expect(clickLink({ href: "https://kalvoe.com/", target: "_blank" }).defaultPrevented).toBe(true);
    expect(clickLink({ href: "/walkthroughs/1" }).defaultPrevented).toBe(false);
    expect(posted).toEqual([{ v: 1, type: "open-external", url: "https://kalvoe.com/" }]);
  });

  it("gives screens a stand-in for the blank tab they fill later", () => {
    enterShell();
    const tab = window.open("about:blank", "_blank")!;
    tab.opener = null;
    expect(posted).toEqual([]);
    tab.location.href = "https://plot.kalvoe.com/job";
    expect(posted).toEqual([{ v: 1, type: "open-external", url: "https://plot.kalvoe.com/job" }]);
    tab.close();
    expect(tab.closed).toBe(true);
    tab.location.href = "https://plot.kalvoe.com/other";
    expect(posted).toHaveLength(1);
  });

  it("hands http, mail and phone links to the shell as loads it stops", () => {
    const loads: string[] = [];
    const win = {
      __walkthruNativeShell: { v: 1, session: null, files: true },
      ReactNativeWebView: { postMessage: (raw: string) => posted.push(JSON.parse(raw) as Posted) },
      location: { href: "https://walkthru.kalvoe.com/", origin: "https://walkthru.kalvoe.com", assign: (url: string) => loads.push(url) },
      addEventListener() {},
      removeEventListener() {},
    } as unknown as Window;
    installNativeShellWindow(win);
    for (const address of ["http://example.com/a", "mailto:a@b.co", "tel:+15550100", "javascript:alert(1)"]) win.open(address, "_blank");
    expect(loads).toEqual(["http://example.com/a", "mailto:a@b.co", "tel:+15550100"]);
    expect(posted).toEqual([]);
  });

  it("signs in through the phone's sheet", async () => {
    enterShell();
    const signIn = nativeShellSignIn(window)!;
    expect(signIn.returnTo).toBe("walkthrough://drive");
    const back = signIn.open("https://walkthru.kalvoe.com/google-connected.html");
    expect(posted[0]).toMatchObject({ type: "open-auth", url: "https://walkthru.kalvoe.com/google-connected.html" });
    answer({ type: "auth-result", id: "another", url: "walkthrough://no" });
    answer({ type: "auth-result", id: posted[0].id, url: "walkthrough://drive?code=A" });
    expect(await back).toBe("walkthrough://drive?code=A");
  });
});
