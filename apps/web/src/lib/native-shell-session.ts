// KAL-966 (Nightly "phone-web-shell"): Walkthru's phone app shows these web
// screens in a WebView. Native signs in, then hands its session to the page
// before the page's code runs (packages/shared phone-web-shell.ts). The page
// takes it before its first data request, then owns it: every refresh goes
// back to native so the two never refresh one token twice. Supabase rotates
// refresh tokens, so native must always hold the page's newest pair: one
// spent by the page and later replayed by native could end the session.

import {
  PHONE_WEB_SHELL_GLOBAL,
  PHONE_WEB_SHELL_PARAM,
  PHONE_WEB_SHELL_PARAM_VALUE,
  readPhoneWebShellCaps,
  type ShellSessionTokens,
  type WebToShellMessage,
} from "@walkthrough/shared";

type AuthSession = {
  access_token: string;
  refresh_token: string;
  user: { id: string };
};

type AuthLike = {
  getSession(): Promise<{ data: { session: AuthSession | null } }>;
  getUser(): Promise<{ data: { user: { id: string } | null }; error: unknown }>;
  signOut(options: { scope: "local" }): Promise<unknown>;
  setSession(tokens: { access_token: string; refresh_token: string }): Promise<{
    error: unknown;
  }>;
  onAuthStateChange(
    callback: (event: string, session: AuthSession | null) => void,
  ): unknown;
};

type ShellWindow = Window & {
  ReactNativeWebView?: { postMessage(message: string): void };
  [PHONE_WEB_SHELL_GLOBAL]?: unknown;
};

function post(win: ShellWindow, message: WebToShellMessage) {
  win.ReactNativeWebView?.postMessage(JSON.stringify(message));
}

function tokensOf(session: AuthSession): ShellSessionTokens {
  return {
    accessToken: session.access_token,
    refreshToken: session.refresh_token,
    userId: session.user.id,
  };
}

/** True inside Walkthru's phone app (native set the caps global). */
export function inNativeShell(win: Window | undefined = globalThis.window): boolean {
  const shell = win as ShellWindow | undefined;
  return (
    readPhoneWebShellCaps(shell?.[PHONE_WEB_SHELL_GLOBAL]) !== null &&
    typeof shell?.ReactNativeWebView?.postMessage === "function"
  );
}

const CAPS_POLL_MS = 25;
/** A page marked as the phone app's own can wait longer than another app's web view. */
const CAPS_WAIT_MS = 5000;
const CAPS_WAIT_UNMARKED_MS = 1000;

/**
 * Whether this is Walkthru's phone app, waiting for the caps when they are
 * late: on Android the page's code can start before native's script has run,
 * and the person would look signed out, with no recording and no saving.
 * Null when there is nothing to wait for, so other pages draw at once.
 */
export function lateNativeShell(win: Window = window): Promise<boolean> | null {
  const shell = win as ShellWindow;
  if (inNativeShell(shell) || typeof shell.ReactNativeWebView?.postMessage !== "function") return null;
  const marked =
    new URLSearchParams(shell.location.search).get(PHONE_WEB_SHELL_PARAM) === PHONE_WEB_SHELL_PARAM_VALUE;
  let triesLeft = (marked ? CAPS_WAIT_MS : CAPS_WAIT_UNMARKED_MS) / CAPS_POLL_MS;
  post(shell, { v: 1, type: "caps" });
  return new Promise((resolve) => {
    const look = () => {
      if (inNativeShell(shell)) return resolve(true);
      triesLeft -= 1;
      if (triesLeft <= 0) return resolve(false);
      shell.setTimeout(look, CAPS_POLL_MS);
    };
    look();
  });
}

/** True in the phone app with nobody signed in. */
export function inGuestShell(win: Window | undefined = globalThis.window): boolean {
  return inNativeShell(win) && readPhoneWebShellCaps((win as ShellWindow)[PHONE_WEB_SHELL_GLOBAL])?.signIn === true;
}

/**
 * With no account in the phone app, native shows its own sign-in (Apple,
 * Google and Microsoft refuse a web view). True when native was asked: it
 * opens this app again, signed in, at `next`.
 */
export function askShellToSignIn(next: string | null, win: Window = window): boolean {
  const shell = win as ShellWindow;
  if (!inGuestShell(shell)) return false;
  post(shell, { v: 1, type: "sign-in", next });
  return true;
}

/**
 * Takes native's session when the page has none or another account's,
 * then reports every new session (and a sign-out) to native. Resolves
 * once the page is signed in as native's account, or right away outside
 * the shell.
 */
export async function adoptNativeShellSession(
  auth: AuthLike,
  win: Window = window,
): Promise<void> {
  const shell = win as ShellWindow;
  if (!inNativeShell(shell)) return;
  const caps = readPhoneWebShellCaps(shell[PHONE_WEB_SHELL_GLOBAL]);
  const handed = caps?.session ?? null;

  if (handed) {
    const { data } = await auth.getSession();
    if (data.session?.user.id !== handed.userId) {
      const { error } = await auth.setSession({
        access_token: handed.accessToken,
        refresh_token: handed.refreshToken,
      });
      if (error) post(shell, { v: 1, type: "signed-out" });
    }
  }

  if (!handed && caps?.signIn) {
    // Native holds no account, the page may still hold one. A sign-out ended
    // it on the server, so it goes. One the server still knows is the person's
    // own, lost only by native: native gets it back and opens signed in.
    const { data } = await auth.getSession();
    if (data.session) {
      const { data: known, error } = await auth.getUser();
      const status = (error as { status?: number } | null)?.status ?? 0;
      if (known.user) post(shell, { v: 1, type: "session", session: tokensOf(data.session) });
      // Only the server's "no" ends it: a lost connection says nothing.
      else if (status >= 400 && status < 500) await auth.signOut({ scope: "local" });
    }
  }

  auth.onAuthStateChange((event, session) => {
    if (event === "SIGNED_OUT") {
      post(shell, { v: 1, type: "signed-out" });
      return;
    }
    if (session && (event === "SIGNED_IN" || event === "TOKEN_REFRESHED")) {
      post(shell, { v: 1, type: "session", session: tokensOf(session) });
    }
  });

  // The page may hold a newer pair than native handed over: its own cookie
  // from an earlier visit, or setSession refreshed an expired token before
  // the listener above existed. Either way native gets the page's pair now.
  if (handed) {
    const { data } = await auth.getSession();
    const now = data.session;
    if (now && now.user.id === handed.userId && now.refresh_token !== handed.refreshToken) {
      post(shell, { v: 1, type: "session", session: tokensOf(now) });
    }
  }
  post(shell, { v: 1, type: "ready" });
}
