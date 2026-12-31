// The phone app as Walkthru's web screens (KAL-966, Nightly flag
// "phone-web-shell"), the way Survey's phone app shows survey.kalvoe.com.
//
// Native keeps what a browser page can't do well on a phone (sign-in with
// Apple, Google and Microsoft, and later recording with the screen off,
// the camera and the offline store) and shows walkthru.kalvoe.com in a
// WebView for everything else, so a fix to the web screens reaches the
// phone with no phone release.
//
// Sign-in: native signs in as it always has, then hands its session to the
// page before the page's code runs (window.__walkthruNativeShell). From
// then on the page owns the session: it refreshes the tokens and tells
// native each new pair ("session"), so the two never race to refresh one
// token. Signing out on the page signs native out ("signed-out").
//
// Recording: when native says it records (caps.recording), the page's
// Start and Stop ask native to record ("record"), so a take keeps going with
// the screen off, and native keeps and uploads it the way the phone app
// always has. Native tells the page what its recorder is doing by a window
// event (PHONE_WEB_SHELL_EVENT): "record-state" on every change and
// "record-result" once a Start or a Stop has an outcome.
//
// Files: a web view can't download, so when native says it saves files
// (caps.files) the page sends the file's bytes in pieces ("file-chunk") and
// native opens the phone's share sheet (Save to Files, Print, Mail...). It
// answers with "file-result".
//
// Linking Google or Microsoft: those companies refuse to sign anyone in
// inside a web view. With caps.authReturnTo set, the page asks native to open
// the sign-in in the phone's own sign-in sheet ("open-auth"). The sheet
// closes on the authReturnTo address and native hands that address, with its
// answer, back to the page ("auth-result").
//
// No account (KAL-992): with nobody signed in, native opens the page anyway,
// session null, at PHONE_WEB_SHELL_GUEST_PATH: Home over the files kept on
// this phone, as Survey's phone app opens. caps.signIn says native shows its
// own sign-in when the page asks ("sign-in"), then opens the page again,
// signed in, at the address the page named.
//
// Camera and microphone: on Android the web view's own question can go
// unanswered (Expo Go drops it, and keeps its own yes besides), so with
// caps.asks set the page has native ask first ("ask"). Native answers with
// "ask-result", and only then does the page open the camera or microphone.
// "photo" is a photo button, which opens the phone's camera app: Expo Go says no
// to it, because it has nowhere to keep the new photo.
//
// App Store (KAL-1087): with caps.store the phone can sell a plan. The page asks
// ("store", one of STORE_METHODS) and native answers with "store-result".
// "store-change" says Apple reported a purchase made elsewhere, a renewal say.
// The methods and their answers are KalvoeStore.swift's.
//
// Keyboard: the web engine on many Android phones does not tell the page that
// the keyboard is up, so native says how much of the page it covers
// ("keyboard"). The page keeps its size and moves what holds the field.
//
// Messages are one JSON string each: { v: 1, type: "...", ... }. Each side
// drops a type it doesn't know.

export const PHONE_WEB_SHELL_VERSION = 1;

/** The global native sets before the page loads. */
export const PHONE_WEB_SHELL_GLOBAL = "__walkthruNativeShell";

/** The query flag on the page's address in the shell (Survey's is the same). */
export const PHONE_WEB_SHELL_PARAM = "nativeShell";
export const PHONE_WEB_SHELL_PARAM_VALUE = "expo";

export type ShellSessionTokens = {
  accessToken: string;
  refreshToken: string;
  /** The signed-in user's id, so the page can tell a different account. */
  userId: string;
};

/** The page the shell opens at with no account. */
export const PHONE_WEB_SHELL_GUEST_PATH = "/try";

/** The window event native fires on the page, its detail one shell message. */
export const PHONE_WEB_SHELL_EVENT = "walkthru-native-shell";

/** What native tells the page before it loads. */
export type PhoneWebShellCaps = {
  v: typeof PHONE_WEB_SHELL_VERSION;
  session: ShellSessionTokens | null;
  /** Native records audio for the page (screen off included). */
  recording: boolean;
  /** Native saves files the page sends it. False on phone builds before Dec 2026. */
  files?: boolean;
  /** The address that closes native's sign-in sheet; absent on older phone builds. */
  authReturnTo?: string | null;
  /** Nobody is signed in, and native shows its sign-in when the page asks. */
  signIn?: boolean;
  /** Native asks for the camera and microphone when the page needs one (Android). */
  asks?: boolean;
  /** This phone build sells plans through the App Store (iPhone). */
  store?: boolean;
};

export const STORE_METHODS = ["info", "buy", "current", "restore", "finish", "manage", "open"] as const;
export type StoreMethod = (typeof STORE_METHODS)[number];

export type ShellAskMedia = "camera" | "microphone" | "photo";

export type WebToShellMessage =
  | { v: 1; type: "ready" }
  /** The caps global was not there when the page began: native sets it again. */
  | { v: 1; type: "caps" }
  | { v: 1; type: "session"; session: ShellSessionTokens }
  | { v: 1; type: "signed-out" }
  | { v: 1; type: "open-external"; url: string }
  | { v: 1; type: "record"; action: RecordAction; walkthroughId: string }
  | ShellFileChunk
  | { v: 1; type: "open-auth"; id: string; url: string }
  | { v: 1; type: "ask"; id: string; media: ShellAskMedia }
  | { v: 1; type: "store"; id: string; method: StoreMethod; args: Record<string, unknown> }
  /** next is the page to open once signed in; null for Home. */
  | { v: 1; type: "sign-in"; next: string | null }
  /** Settings > General > Appearance: the phone's clock and own sheets follow it. */
  | { v: 1; type: "appearance"; appearance: ShellAppearance };

export type ShellAppearance = "light" | "dark" | "system";

/** One piece of a file for native to save. Pieces come in order, from index 0. */
export type ShellFileChunk = {
  v: 1;
  type: "file-chunk";
  /** One id per file. */
  id: string;
  index: number;
  last: boolean;
  name: string;
  mime: string;
  /** This piece's bytes as base64 (a multiple of 3 bytes, except in the last). */
  data: string;
};

/** What the page's recording buttons ask for. */
export type RecordCommand = "start" | "stop" | "pause" | "resume";
const RECORD_COMMANDS: readonly RecordCommand[] = ["start", "stop", "pause", "resume"];

/**
 * show-stop, hide-stop: the page shows a Stop for this walk's take, or stops
 * showing it, so native shows its own "A recording is still on" bar only when
 * the page has no Stop.
 */
export type RecordAction = RecordCommand | "show-stop" | "hide-stop";
const RECORD_ACTIONS: readonly RecordAction[] = [...RECORD_COMMANDS, "show-stop", "hide-stop"];

export type NativeRecordingPhase = "idle" | "starting" | "recording" | "stopping";

export type ShellToWebMessage =
  | {
      v: 1;
      type: "record-state";
      phase: NativeRecordingPhase;
      /** The walk the take belongs to; null when idle. */
      walkthroughId: string | null;
      /** When the take started (ms since 1970); null unless recording. */
      startedAtMs: number | null;
      /** This phone build can pause a take. Older phone builds leave this out. */
      canPause?: boolean;
      /** When the pause the take is in now began; null while it records. */
      pausedAtMs?: number | null;
      /** How long the take's earlier pauses lasted, all together. */
      pausedMs?: number;
    }
  | {
      v: 1;
      type: "record-result";
      action: RecordCommand;
      walkthroughId: string;
      ok: boolean;
      /** Words for the person: why it failed, or where the take is. */
      message: string | null;
    }
  | { v: 1; type: "file-result"; id: string; ok: boolean }
  /** url is the address the sheet closed on; null when the person closed it. */
  | { v: 1; type: "auth-result"; id: string; url: string | null }
  /** ok: the person let the app use what the page asked for. */
  | { v: 1; type: "ask-result"; id: string; ok: boolean }
  /** What the App Store answered, or why it could not (words for a person). */
  | { v: 1; type: "store-result"; id: string; result: Record<string, unknown> | null; failed: string | null }
  | { v: 1; type: "store-change" }
  /** The keyboard covers this many points of the page's foot; 0 when it is down. */
  | { v: 1; type: "keyboard"; height: number };

const RECORDING_PHASES: readonly NativeRecordingPhase[] = ["idle", "starting", "recording", "stopping"];

function isTokens(value: unknown): value is ShellSessionTokens {
  if (!value || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.accessToken === "string" &&
    v.accessToken.length > 0 &&
    typeof v.refreshToken === "string" &&
    v.refreshToken.length > 0 &&
    typeof v.userId === "string" &&
    v.userId.length > 0
  );
}

/** A page of the app's own: "//host" and "/\\host" would leave it. */
function isOwnPath(value: unknown): value is string {
  return typeof value === "string" && value.length <= 2000 && /^\/(?![/\\])/.test(value);
}

function isId(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= 100;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Reads a page message; null for anything native should drop. */
export function parseWebToShell(raw: unknown): WebToShellMessage | null {
  let data: unknown = raw;
  if (typeof raw === "string") {
    try {
      data = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) return null;
  const m = data as Record<string, unknown>;
  if (m.v !== PHONE_WEB_SHELL_VERSION) return null;
  switch (m.type) {
    case "ready":
    case "caps":
    case "signed-out":
      return { v: 1, type: m.type };
    case "session":
      return isTokens(m.session) ? { v: 1, type: "session", session: m.session } : null;
    case "open-external":
      return typeof m.url === "string" && /^https:\/\//.test(m.url)
        ? { v: 1, type: "open-external", url: m.url }
        : null;
    case "record":
      return RECORD_ACTIONS.includes(m.action as RecordAction) &&
        typeof m.walkthroughId === "string" &&
        m.walkthroughId.length > 0
        ? { v: 1, type: "record", action: m.action as RecordAction, walkthroughId: m.walkthroughId }
        : null;
    case "file-chunk":
      return isId(m.id) &&
        Number.isSafeInteger(m.index) &&
        (m.index as number) >= 0 &&
        typeof m.name === "string" &&
        typeof m.data === "string"
        ? {
            v: 1,
            type: "file-chunk",
            id: m.id,
            index: m.index as number,
            last: m.last === true,
            name: m.name,
            mime: typeof m.mime === "string" && m.mime ? m.mime : "application/octet-stream",
            data: m.data,
          }
        : null;
    case "open-auth":
      return isId(m.id) && typeof m.url === "string" && /^https:\/\//.test(m.url)
        ? { v: 1, type: "open-auth", id: m.id, url: m.url }
        : null;
    case "ask":
      return isId(m.id) && (m.media === "camera" || m.media === "microphone" || m.media === "photo")
        ? { v: 1, type: "ask", id: m.id, media: m.media }
        : null;
    case "store":
      return isId(m.id) && STORE_METHODS.includes(m.method as StoreMethod) && isRecord(m.args)
        ? { v: 1, type: "store", id: m.id, method: m.method as StoreMethod, args: m.args }
        : null;
    case "sign-in":
      return { v: 1, type: "sign-in", next: isOwnPath(m.next) ? m.next : null };
    case "appearance":
      return m.appearance === "light" || m.appearance === "dark" || m.appearance === "system"
        ? { v: 1, type: "appearance", appearance: m.appearance }
        : null;
    default:
      return null;
  }
}

/** Reads a native message on the page; null for anything the page should drop. */
export function parseShellToWeb(raw: unknown): ShellToWebMessage | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const m = raw as Record<string, unknown>;
  if (m.v !== PHONE_WEB_SHELL_VERSION) return null;
  if (m.type === "record-state") {
    if (!RECORDING_PHASES.includes(m.phase as NativeRecordingPhase)) return null;
    return {
      v: 1,
      type: "record-state",
      phase: m.phase as NativeRecordingPhase,
      walkthroughId: typeof m.walkthroughId === "string" && m.walkthroughId ? m.walkthroughId : null,
      startedAtMs: typeof m.startedAtMs === "number" && Number.isFinite(m.startedAtMs) ? m.startedAtMs : null,
      canPause: m.canPause === true,
      pausedAtMs: typeof m.pausedAtMs === "number" && Number.isFinite(m.pausedAtMs) ? m.pausedAtMs : null,
      pausedMs: typeof m.pausedMs === "number" && Number.isFinite(m.pausedMs) ? Math.max(0, m.pausedMs) : 0,
    };
  }
  if (m.type === "record-result") {
    if (!RECORD_COMMANDS.includes(m.action as RecordCommand)) return null;
    if (typeof m.walkthroughId !== "string" || !m.walkthroughId) return null;
    return {
      v: 1,
      type: "record-result",
      action: m.action as RecordCommand,
      walkthroughId: m.walkthroughId,
      ok: m.ok === true,
      message: typeof m.message === "string" && m.message ? m.message : null,
    };
  }
  if (m.type === "file-result" || m.type === "ask-result") {
    return isId(m.id) ? { v: 1, type: m.type, id: m.id, ok: m.ok === true } : null;
  }
  if (m.type === "store-result") {
    if (!isId(m.id)) return null;
    const failed = typeof m.failed === "string" && m.failed ? m.failed : null;
    return { v: 1, type: "store-result", id: m.id, result: !failed && isRecord(m.result) ? m.result : null, failed };
  }
  if (m.type === "store-change") return { v: 1, type: "store-change" };
  if (m.type === "auth-result") {
    if (!isId(m.id)) return null;
    return { v: 1, type: "auth-result", id: m.id, url: typeof m.url === "string" && m.url ? m.url : null };
  }
  if (m.type === "keyboard") {
    if (typeof m.height !== "number" || !Number.isFinite(m.height)) return null;
    return { v: 1, type: "keyboard", height: Math.max(0, m.height) };
  }
  return null;
}

/**
 * The script native runs on the page to hand it one message. Same escaping
 * as the boot script; the page reads it with parseShellToWeb.
 */
export function phoneWebShellEventScript(message: ShellToWebMessage): string {
  const json = JSON.stringify(message).replace(/</g, "\\u003c");
  return `window.dispatchEvent(new CustomEvent(${JSON.stringify(PHONE_WEB_SHELL_EVENT)}, { detail: ${json} })); true;`;
}

/** Reads the caps native set; null outside the shell or when malformed. */
export function readPhoneWebShellCaps(value: unknown): PhoneWebShellCaps | null {
  if (!value || typeof value !== "object") return null;
  const caps = value as Record<string, unknown>;
  if (caps.v !== PHONE_WEB_SHELL_VERSION) return null;
  return {
    v: 1,
    session: isTokens(caps.session) ? caps.session : null,
    recording: caps.recording === true,
    files: caps.files === true,
    authReturnTo: typeof caps.authReturnTo === "string" && caps.authReturnTo ? caps.authReturnTo : null,
    signIn: caps.signIn === true,
    asks: caps.asks === true,
    store: caps.store === true,
  };
}

/** The page's address in the shell: the app's own origin, marked as the shell. */
export function phoneWebShellUrl(appUrl: string, path = "/"): string {
  const url = new URL(path, appUrl.replace(/\/+$/, "") + "/");
  url.searchParams.set(PHONE_WEB_SHELL_PARAM, PHONE_WEB_SHELL_PARAM_VALUE);
  return url.toString();
}

/**
 * The script native runs before the page's own code: it sets the caps
 * global. An iPhone always keeps that order. Android starts it as the page
 * begins, and on a busy phone the page's code can win, so a page with no caps
 * asks for them ("caps") and native runs this again. JSON is safe inside a script here because JSON.stringify escapes
 * quotes and the only `<` that could close the tag is escaped below.
 */
export function phoneWebShellBootScript(caps: PhoneWebShellCaps): string {
  const json = JSON.stringify(caps).replace(/</g, "\\u003c");
  return `window.${PHONE_WEB_SHELL_GLOBAL} = ${json}; true;`;
}
