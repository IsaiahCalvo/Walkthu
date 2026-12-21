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

/** What native tells the page before it loads. */
export type PhoneWebShellCaps = {
  v: typeof PHONE_WEB_SHELL_VERSION;
  session: ShellSessionTokens | null;
};

export type WebToShellMessage =
  | { v: 1; type: "ready" }
  | { v: 1; type: "session"; session: ShellSessionTokens }
  | { v: 1; type: "signed-out" }
  | { v: 1; type: "open-external"; url: string };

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
    default:
      return null;
  }
}

/** Reads the caps native set; null outside the shell or when malformed. */
export function readPhoneWebShellCaps(value: unknown): PhoneWebShellCaps | null {
  if (!value || typeof value !== "object") return null;
  const caps = value as Record<string, unknown>;
  if (caps.v !== PHONE_WEB_SHELL_VERSION) return null;
  return { v: 1, session: isTokens(caps.session) ? caps.session : null };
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
