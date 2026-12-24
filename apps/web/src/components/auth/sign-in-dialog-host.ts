import type { AuthView } from "./auth-card";

/** Set while a page holds the sign-in dialog (auth-dialog.tsx). A "Sign in"
 * anywhere on it then opens the dialog; with none, it goes to /auth. */
export const signInDialog: { open: ((view?: AuthView) => void) | null } = { open: null };

const CHOSE_NO_ACCOUNT = "walkthru.visitorNoAccount.v1";

/** "Continue without an account" holds for this tab, as Survey's does, so a
 * reload does not ask again. */
export function choseNoAccount(): boolean {
  try {
    return globalThis.sessionStorage?.getItem(CHOSE_NO_ACCOUNT) === "1";
  } catch {
    return false;
  }
}

export function keepNoAccountChoice() {
  try {
    globalThis.sessionStorage?.setItem(CHOSE_NO_ACCOUNT, "1");
  } catch {
    // Private mode: it asks again after a reload.
  }
}
