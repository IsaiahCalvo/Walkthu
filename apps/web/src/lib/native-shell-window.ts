// Inside Walkthru's phone app the page is alone in a web view: there are no
// tabs and no downloads. A new tab would load over the whole app, and a
// download link does nothing. This hands both to the phone, for the whole page
// at once, so no screen needs its own phone version: a download opens the
// phone's share sheet (Save to Files, Print, Mail), and a tab to another site
// opens in the phone's browser. Outside the phone app nothing changes.

import {
  PHONE_WEB_SHELL_EVENT,
  PHONE_WEB_SHELL_GLOBAL,
  parseShellToWeb,
  readPhoneWebShellCaps,
  type ShellAppearance,
  type ShellAskMedia,
  type ShellToWebMessage,
  type StoreMethod,
  type WebToShellMessage,
} from "@walkthrough/shared";
import { inNativeShell } from "./native-shell-session";

type ShellWindow = Window & {
  ReactNativeWebView?: { postMessage(message: string): void };
  [PHONE_WEB_SHELL_GLOBAL]?: unknown;
};

/** A multiple of 3, so each piece's base64 joins on to the last without padding. */
const PIECE_BYTES = 3 * 128 * 1024;
/** The person may leave the share sheet or the sign-in open for a while. */
const ANSWER_WAIT_MS = 15 * 60 * 1000;

let lastId = 0;
const newId = (kind: string) => `${kind}-${Date.now()}-${(lastId += 1)}`;

function caps(win: Window | undefined) {
  return win && inNativeShell(win) ? readPhoneWebShellCaps((win as ShellWindow)[PHONE_WEB_SHELL_GLOBAL]) : null;
}

function post(win: Window, message: WebToShellMessage) {
  (win as ShellWindow).ReactNativeWebView?.postMessage(JSON.stringify(message));
}

/** The phone's clock, keyboard and own sheets take the app's Light, Dark or Match system. */
export function tellNativeShellAppearance(appearance: ShellAppearance, win: Window = window) {
  if (inNativeShell(win)) post(win, { v: 1, type: "appearance", appearance });
}

/** The phone's answer to one request; null when none comes. */
function answerTo<T extends "file-result" | "auth-result" | "ask-result" | "store-result">(
  win: Window,
  type: T,
  id: string,
): Promise<Extract<ShellToWebMessage, { type: T }> | null> {
  return new Promise((resolve) => {
    const finish = (value: Extract<ShellToWebMessage, { type: T }> | null) => {
      win.clearTimeout(timer);
      win.removeEventListener(PHONE_WEB_SHELL_EVENT, onEvent);
      resolve(value);
    };
    const onEvent = (event: Event) => {
      const message = parseShellToWeb((event as CustomEvent).detail);
      if (message?.type === type && message.id === id) {
        finish(message as Extract<ShellToWebMessage, { type: T }>);
      }
    };
    const timer = win.setTimeout(() => finish(null), ANSWER_WAIT_MS);
    win.addEventListener(PHONE_WEB_SHELL_EVENT, onEvent);
  });
}

/** Has the phone ask for the camera or microphone. Null where the page asks by itself. */
export function askThroughNativeShell(media: ShellAskMedia, win: Window = window): Promise<boolean> | null {
  if (caps(win)?.asks !== true) return null;
  const id = newId("ask");
  const answer = answerTo(win, "ask-result", id);
  post(win, { v: 1, type: "ask", id, media });
  return answer.then((result) => result?.ok === true);
}

/** True when the phone app can sell a plan through the App Store (KAL-1087). */
export function nativeShellSells(win: Window | undefined = globalThis.window): boolean {
  return caps(win)?.store === true;
}

/** Asks the phone's App Store one thing. Throws the phone's own words when it can't. */
export async function askNativeStore(
  method: StoreMethod,
  args: Record<string, unknown>,
  win: Window = window,
): Promise<Record<string, unknown>> {
  const id = newId("store");
  const answer = answerTo(win, "store-result", id);
  post(win, { v: 1, type: "store", id, method, args });
  const said = await answer;
  if (!said?.result) throw new Error(said?.failed ?? "The App Store didn’t answer.");
  return said.result;
}

/** Runs `listener` when Apple reports a purchase made elsewhere. Returns a function that stops. */
export function onNativeStoreChange(listener: () => void, win: Window = window): () => void {
  const onEvent = (event: Event) => {
    if (parseShellToWeb((event as CustomEvent).detail)?.type === "store-change") listener();
  };
  win.addEventListener(PHONE_WEB_SHELL_EVENT, onEvent);
  return () => win.removeEventListener(PHONE_WEB_SHELL_EVENT, onEvent);
}

/** True when the phone app saves this page's files. */
export function nativeShellSavesFiles(win: Window | undefined = globalThis.window): boolean {
  return caps(win)?.files === true;
}

function base64Of(piece: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",", 2)[1] ?? "");
    reader.onerror = () => reject(reader.error ?? new Error("Could not read the file."));
    reader.readAsDataURL(piece);
  });
}

/** Sends a file to the phone, which opens its share sheet. False when it couldn't. */
export async function saveFileThroughNativeShell(
  blob: Blob,
  name: string,
  win: Window = window,
): Promise<boolean> {
  const id = newId("file");
  const answer = answerTo(win, "file-result", id);
  const pieces = Math.max(1, Math.ceil(blob.size / PIECE_BYTES));
  for (let index = 0; index < pieces; index += 1) {
    const data = await base64Of(blob.slice(index * PIECE_BYTES, (index + 1) * PIECE_BYTES));
    post(win, { v: 1, type: "file-chunk", id, index, last: index === pieces - 1, name, mime: blob.type, data });
  }
  return (await answer)?.ok === true;
}

async function saveAddress(win: Window, href: string, name: string) {
  try {
    const response = await win.fetch(href);
    if (!response.ok) throw new Error(String(response.status));
    const blob = await response.blob();
    if (!(await saveFileThroughNativeShell(blob, name || nameFromAddress(href), win))) throw new Error("not saved");
  } catch {
    win.alert("Couldn’t save the file. Try again.");
  }
}

function nameFromAddress(href: string): string {
  if (href.startsWith("blob:")) return "Walkthru file";
  return decodeURIComponent(new URL(href).pathname.split("/").pop() || "Walkthru file");
}

/**
 * Opens a sign-in address in the phone's own sign-in sheet and answers with
 * the address it came back on, or null when the person closed it. Null
 * outside the phone app, or on a phone build that has no sheet.
 */
export function nativeShellSignIn(
  win: Window | undefined = globalThis.window,
): { returnTo: string; open: (url: string) => Promise<string | null> } | null {
  const returnTo = caps(win)?.authReturnTo;
  if (!win || !returnTo) return null;
  return {
    returnTo,
    open: async (url) => {
      const id = newId("auth");
      const answer = answerTo(win, "auth-result", id);
      post(win, { v: 1, type: "open-auth", id, url });
      return (await answer)?.url ?? null;
    },
  };
}

/** Where a new tab's address goes in the phone app. */
function openAddress(win: Window, address: string) {
  let url: URL;
  try {
    url = new URL(address, win.location.href);
  } catch {
    return;
  }
  if (url.protocol === "blob:") {
    if (nativeShellSavesFiles(win)) void saveAddress(win, url.href, "");
  } else if (url.origin === win.location.origin) {
    win.location.assign(url.href);
  } else if (url.protocol === "https:") {
    post(win, { v: 1, type: "open-external", url: url.href });
  } else if (/^(http|mailto|tel):$/.test(url.protocol)) {
    // The message takes https only. The shell stops these loads and hands them
    // to the browser, Mail or Phone, so the page stays.
    win.location.assign(url.href);
  }
}

/**
 * Stands in for the tab that window.open gives a screen: screens open a blank
 * tab in the click and set its address later.
 */
function standInTab(win: Window): Window {
  const tab = {
    closed: false,
    opener: null,
    focus() {},
    close() {
      tab.closed = true;
    },
    location: {
      get href() {
        return "about:blank";
      },
      set href(address: string) {
        tab.location.assign(address);
      },
      assign(address: string) {
        if (!tab.closed) openAddress(win, address);
      },
      replace(address: string) {
        tab.location.assign(address);
      },
    },
  };
  return tab as unknown as Window;
}

/** Sends the page's downloads and new tabs to the phone. Returns the undo. */
export function installNativeShellWindow(win: Window = window): () => void {
  if (!inNativeShell(win)) return () => {};
  const open = win.open;
  win.open = (address) => {
    const tab = standInTab(win);
    if (address && String(address) !== "about:blank") tab.location.assign(String(address));
    return tab;
  };

  // Screens download by clicking a link they made, so one listener catches
  // them all. It runs after the screens' own handlers (they are lower down).
  const onClick = (event: Event) => {
    if (event.defaultPrevented) return;
    const link = (event.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
    if (!link) return;
    if (link.hasAttribute("download")) {
      if (!nativeShellSavesFiles(win)) return;
      event.preventDefault();
      void saveAddress(win, link.href, link.download);
    } else if (link.target === "_blank" && /^(https?:|blob:|mailto:|tel:)/.test(link.href)) {
      event.preventDefault();
      openAddress(win, link.href);
    }
  };
  win.addEventListener("click", onClick);
  return () => {
    win.open = open;
    win.removeEventListener("click", onClick);
  };
}
