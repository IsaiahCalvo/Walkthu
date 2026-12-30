import { SESSION_CHECK_UNAVAILABLE_MESSAGE } from "@/lib/auth-errors";
import { desktopHooks } from "@/lib/desktop/desktop-app";
import { isDeviceWalkthrough } from "@/lib/device-walkthrough/registry";
import { signedInAsSomeoneElse } from "@/lib/page-account";
import { navigateTo, triggerRouterRefresh } from "./navigation";

/** The module id the actions plugin gives `src/app/auth/actions.ts`. */
export const AUTH_ACTIONS_MODULE = "app/auth/actions";

export type ActionEnvelope<T = unknown> =
  | { ok: true; result: T }
  | { ok: true; __redirect: string }
  | { ok: false; error: string };

export class ServerActionError extends Error {
  status?: number;
  isTransportError: boolean;

  constructor(
    message: string,
    options?: ErrorOptions & { status?: number; isTransportError?: boolean },
  ) {
    super(message, options);
    this.name = "ServerActionError";
    this.status = options?.status;
    this.isTransportError = options?.isTransportError ?? false;
  }
}

/**
 * True when the server sent a person to sign-in only because it could not
 * reach the sign-in service to check their session (a timeout or outage), not
 * because they are signed out. Walkthru #1093: a short backend stall in the
 * middle of a walk sent testers to the sign-in page, which looked like being
 * signed out.
 */
export function isSessionCheckOutageRedirect(dest: string): boolean {
  if (!dest.startsWith("/auth")) return false;
  try {
    const url = new URL(dest, "https://walkthru.invalid");
    return (
      url.pathname === "/auth" &&
      url.searchParams.get("error") === SESSION_CHECK_UNAVAILABLE_MESSAGE
    );
  } catch {
    return false;
  }
}

/**
 * The sign-in dialog over Home (components/auth/auth-dialog.tsx) shows a
 * sign-in action's answer ("/auth?error=…") in its own card. It says true
 * when it took the address, so the page is not left for it.
 */
export const authRedirect: { inPlace: ((dest: string) => boolean) | null } = { inPlace: null };

const SIGNED_OUT_MESSAGE = "Your sign-in expired. Sign in again to keep saving.";

const OTHER_ACCOUNT_MESSAGE = "Someone else signed in here. Sign in again to keep saving.";

const VIEW_LINK_MESSAGE = "This link is for viewing only.";

const DEVICE_FILE_MESSAGE = "This file is only on this device. Sign in to use this.";

/** The call is about a file kept on this device, which the server has never heard of. */
function aboutDeviceFile(args: unknown[]): boolean {
  return args.some((arg) => isDeviceWalkthrough(
    arg && typeof arg === "object" ? (arg as { walkthroughId?: string }).walkthroughId : (arg as string),
  ));
}

function onViewLink(): boolean {
  return window.location.pathname.startsWith("/shared/");
}

function isSignInRedirect(dest: string): boolean {
  return dest === "/auth" || dest.startsWith("/auth?");
}

/**
 * An action's sign-in redirect rarely knows the page it was called from, and
 * the sign-in page must say why the walk left the screen.
 */
function signInRedirectBackHere(dest: string): string {
  const params = new URLSearchParams(dest.split("?")[1] ?? "");
  if (!params.has("error") && !params.has("notice")) params.set("notice", SIGNED_OUT_MESSAGE);
  const here = `${window.location.pathname}${window.location.search}`;
  if (!params.has("next") && here !== "/" && !here.startsWith("/auth")) params.set("next", here);
  return `/auth?${params}`;
}

/**
 * Browser RPC transport used by Vite-transformed `"use server"` modules.
 * Preserves exact function signatures while keeping all server code out of
 * the browser bundle.
 */
export async function invokeServerAction<T = unknown>(
  moduleId: string,
  exportName: string,
  args: unknown[],
): Promise<T> {
  const call = (signal?: AbortSignal) => callServerAction<T>(moduleId, exportName, args, signal);
  return desktopHooks.action ? desktopHooks.action(exportName, args, call) : call();
}

/** Browsers refuse a larger body on a request that outlives its page. */
const KEEPALIVE_MAX_CHARS = 16_000;

let pageLeaving = false;
if (typeof window !== "undefined") {
  window.addEventListener("pagehide", () => {
    pageLeaving = true;
  }, true);
  window.addEventListener("pageshow", () => {
    pageLeaving = false;
  }, true);
}

/** What is typed last goes out as the page closes, which would cut it off. */
function outlivesPage(body: BodyInit): boolean {
  if (typeof body !== "string" || body.length > KEEPALIVE_MAX_CHARS) return false;
  return pageLeaving || (typeof document !== "undefined" && document.visibilityState === "hidden");
}

async function callServerAction<T>(
  moduleId: string,
  exportName: string,
  args: unknown[],
  signal?: AbortSignal,
): Promise<T> {
  const url = `/api/_actions/${encodeURIComponent(moduleId)}/${encodeURIComponent(exportName)}`;
  // Fails like a lost connection, so what it was saving waits on the device.
  if (moduleId !== AUTH_ACTIONS_MODULE && signedInAsSomeoneElse()) {
    throw new ServerActionError(OTHER_ACCOUNT_MESSAGE, { status: 401, isTransportError: true });
  }
  // The server would only answer "sign in", and the person would lose the page
  // they are on for it.
  if (aboutDeviceFile(args)) throw new ServerActionError(DEVICE_FILE_MESSAGE, { status: 401 });
  const isSingleFormData =
    args.length === 1 && typeof FormData !== "undefined" && args[0] instanceof FormData;

  const body = isSingleFormData ? (args[0] as FormData) : JSON.stringify({ args });
  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      credentials: "same-origin",
      headers: isSingleFormData ? undefined : { "content-type": "application/json" },
      body,
      ...(outlivesPage(body) ? { keepalive: true } : {}),
      ...(signal ? { signal } : {}),
    });
  } catch (error) {
    throw new ServerActionError(`Action ${exportName} network error.`, {
      isTransportError: true,
      cause: error,
    });
  }

  let payload: ActionEnvelope<T> | null = null;
  try {
    payload = (await response.json()) as ActionEnvelope<T>;
  } catch (error) {
    throw new ServerActionError(`Action ${exportName} failed (${response.status}).`, {
      status: response.status,
      isTransportError: true,
      cause: error,
    });
  }

  if (!payload || typeof payload !== "object") {
    throw new ServerActionError(`Action ${exportName} failed (${response.status}).`, {
      status: response.status,
      isTransportError: true,
    });
  }

  if ("__redirect" in payload && typeof payload.__redirect === "string") {
    const dest = payload.__redirect;
    // A session check that failed on a stall is not a sign-out. Keep the
    // person on their page and fail this one call like a network error, so the
    // caller's own retry (autosave, reload) takes over once the stall passes.
    if (moduleId !== AUTH_ACTIONS_MODULE && isSessionCheckOutageRedirect(dest)) {
      throw new ServerActionError(SESSION_CHECK_UNAVAILABLE_MESSAGE, {
        status: 503,
        isTransportError: true,
      });
    }
    // A view link needs no account, so nothing there may send its guest to sign
    // in: a call that wants one fails quietly.
    if (typeof window !== "undefined" && moduleId !== AUTH_ACTIONS_MODULE && isSignInRedirect(dest) && onViewLink()) {
      throw new ServerActionError(VIEW_LINK_MESSAGE, { status: 401 });
    }
    // Signed out in the middle of something: sign in, then back to this page.
    // The call fails like a lost connection, so what it was saving (a photo, a
    // moved Node, a typed note) stays on the device and goes up after (#1075).
    if (typeof window !== "undefined" && moduleId !== AUTH_ACTIONS_MODULE && isSignInRedirect(dest)) {
      window.location.assign(signInRedirectBackHere(dest));
      throw new ServerActionError(SIGNED_OUT_MESSAGE, { status: 401, isTransportError: true });
    }
    if (typeof window !== "undefined") {
      if (
        /^https?:\/\//i.test(dest) ||
        moduleId === AUTH_ACTIONS_MODULE ||
        dest.startsWith("/auth")
      ) {
        if (moduleId === AUTH_ACTIONS_MODULE && authRedirect.inPlace?.(dest)) return undefined as T;
        // Auth transitions change session cookies and root shell state, so do a
        // clean document navigation to re-bootstrap cleanly.
        window.location.assign(dest);
      } else {
        navigateTo(dest);
        triggerRouterRefresh();
      }
    }
    return undefined as T;
  }

  if (!response.ok || ("ok" in payload && payload.ok === false)) {
    const message =
      "error" in payload && typeof payload.error === "string"
        ? payload.error
        : `Action ${exportName} failed (${response.status}).`;
    throw new ServerActionError(message, {
      status: response.status,
      isTransportError: !response.ok && !("error" in payload && typeof payload.error === "string"),
    });
  }

  if (!("ok" in payload) || payload.ok !== true || !("result" in payload)) {
    throw new ServerActionError(`Action ${exportName} failed (${response.status}).`, {
      status: response.status,
      isTransportError: true,
    });
  }

  return payload.result;
}
