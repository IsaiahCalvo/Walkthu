// The store apps point at nothing sold outside them (Apple 3.1.1, Google
// Play's payments policy), so the web's prices, plan cards and billing button
// never show there. The iPhone app sells plans in a page of its own (KAL-1087);
// elsewhere on a phone Walkthru shows the plan by name only, with no Upgrade.
// Survey does the same (its src/utils/accountPlatform.js).
import { inNativeShell } from "./native-shell-session";

export function purchaseUiHidden(win: Window | undefined = globalThis.window): boolean {
  return inNativeShell(win);
}

// Open once the App Store has answered with our plans (native-shell-store.ts).
let phonePlansOpen = false;
export function setPhonePlansOpen(open: boolean) {
  phonePlansOpen = open;
}

/** Is there nowhere here to see the plans? "See plans" and "Upgrade" go by this. */
export function plansPageHidden(win?: Window): boolean {
  return purchaseUiHidden(win) && !phonePlansOpen;
}

/** A plan-limit message; without its "Upgrade to Pro" sentence where there is no plans page. */
export function planLimitWords(text: string, win?: Window): string {
  return plansPageHidden(win) ? text.replace(/\s*Upgrade to Pro\b[^.]*\./g, "") : text;
}

/** True for a refusal from the plan itself: trying again never helps, a bigger plan does. */
export const isPlanLimit = (text: string): boolean => /^Free accounts are limited to|^Your plan allows/.test(text);

/** Settings, on the Subscription page, from anywhere in the app. */
export const PLANS_HREF = "/?section=settings&tab=subscription";
