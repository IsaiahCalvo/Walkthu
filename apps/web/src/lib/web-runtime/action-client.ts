import { navigateTo, triggerRouterRefresh } from "./navigation";

export type ActionEnvelope<T = unknown> =
  | { ok: true; result: T }
  | { ok: true; __redirect: string }
  | { ok: false; error: string };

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

  const response = await fetch(url, {
    method: "POST",
    credentials: "same-origin",
    headers: isSingleFormData ? undefined : { "content-type": "application/json" },
    body: isSingleFormData ? (args[0] as FormData) : JSON.stringify({ args }),
  });

  let payload: ActionEnvelope<T> | null = null;
  try {
    payload = (await response.json()) as ActionEnvelope<T>;
  } catch {
    if (!response.ok) {
      throw new Error(`Action ${exportName} failed (${response.status}).`);
    }
    return undefined as T;
  }

  if (payload && "__redirect" in payload && typeof payload.__redirect === "string") {
    const dest = payload.__redirect;
    if (typeof window !== "undefined") {
      if (
        /^https?:\/\//i.test(dest) ||
        moduleId === "auth/actions" ||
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

  if (!response.ok || (payload && "ok" in payload && payload.ok === false)) {
    const message =
      payload && "error" in payload && typeof payload.error === "string"
        ? payload.error
        : `Action ${exportName} failed (${response.status}).`;
    throw new Error(message);
  }

  return (payload as { ok: true; result: T }).result;
}
