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
 * Browser RPC transport used by Vite-transformed `"use server"` modules.
 * Preserves exact function signatures while keeping all server code out of
 * the browser bundle.
 */
export async function invokeServerAction<T = unknown>(
  moduleId: string,
  exportName: string,
  args: unknown[],
): Promise<T> {
  const url = `/api/_actions/${encodeURIComponent(moduleId)}/${encodeURIComponent(exportName)}`;
  const isSingleFormData =
    args.length === 1 && typeof FormData !== "undefined" && args[0] instanceof FormData;

  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      credentials: "same-origin",
      headers: isSingleFormData ? undefined : { "content-type": "application/json" },
      body: isSingleFormData ? (args[0] as FormData) : JSON.stringify({ args }),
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
    if (typeof window !== "undefined") {
      if (
        /^https?:\/\//i.test(dest) ||
        moduleId === AUTH_ACTIONS_MODULE ||
        dest.startsWith("/auth")
      ) {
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
