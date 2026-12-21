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

/** The window event native fires on the page, its detail one shell message. */
export const PHONE_WEB_SHELL_EVENT = "walkthru-native-shell";

/** What native tells the page before it loads. */
export type PhoneWebShellCaps = {
  v: typeof PHONE_WEB_SHELL_VERSION;
  session: ShellSessionTokens | null;
  /** Native records audio for the page (screen off included). */
  recording: boolean;
};

export type WebToShellMessage =
  | { v: 1; type: "ready" }
  | { v: 1; type: "session"; session: ShellSessionTokens }
  | { v: 1; type: "signed-out" }
  | { v: 1; type: "open-external"; url: string }
  | { v: 1; type: "record"; action: RecordAction; walkthroughId: string };

/**
 * start, stop: the page's Start and Stop. show-stop, hide-stop: the page
 * shows a Stop for this walk's take, or stops showing it, so native shows
 * its own "A recording is still on" bar only when the page has no Stop.
 */
export type RecordAction = "start" | "stop" | "show-stop" | "hide-stop";
const RECORD_ACTIONS: readonly RecordAction[] = ["start", "stop", "show-stop", "hide-stop"];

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
    }
  | {
      v: 1;
      type: "record-result";
      action: "start" | "stop";
      walkthroughId: string;
      ok: boolean;
      /** Words for the person: why it failed, or where the take is. */
      message: string | null;
    };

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
    };
  }
  if (m.type === "record-result") {
    if (m.action !== "start" && m.action !== "stop") return null;
    if (typeof m.walkthroughId !== "string" || !m.walkthroughId) return null;
    return {
      v: 1,
      type: "record-result",
      action: m.action,
      walkthroughId: m.walkthroughId,
      ok: m.ok === true,
      message: typeof m.message === "string" && m.message ? m.message : null,
    };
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
 * global. JSON is safe inside a script here because JSON.stringify escapes
 * quotes and the only `<` that could close the tag is escaped below.
 */
export function phoneWebShellBootScript(caps: PhoneWebShellCaps): string {
  const json = JSON.stringify(caps).replace(/</g, "\\u003c");
  return `window.${PHONE_WEB_SHELL_GLOBAL} = ${json}; true;`;
}
