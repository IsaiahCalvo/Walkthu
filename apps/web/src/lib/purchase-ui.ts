// The store apps sell nothing and point at nothing sold outside them (Apple
// 3.1.1, Google Play's payments policy). In the phone app Walkthru shows the
// plan by name only: no price, no plan cards, no billing button, no Upgrade.
// Survey does the same (its src/utils/accountPlatform.js, isPurchaseUiHidden).
import { inNativeShell } from "./native-shell-session";

export function purchaseUiHidden(win: Window | undefined = globalThis.window): boolean {
  return inNativeShell(win);
}

/** A plan-limit message; in the phone app without its "Upgrade to Pro" sentence. */
export function planLimitWords(text: string, win?: Window): string {
  return purchaseUiHidden(win) ? text.replace(/\s*Upgrade to Pro\b[^.]*\./g, "") : text;
}

/** True for a refusal from the plan itself: trying again never helps, a bigger plan does. */
export const isPlanLimit = (text: string): boolean => /^Free accounts are limited to|^Your plan allows/.test(text);

/** Settings, on the Subscription page, from anywhere in the app. */
export const PLANS_HREF = "/?section=settings&tab=subscription";
