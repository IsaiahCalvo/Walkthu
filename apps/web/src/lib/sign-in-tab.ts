import { openWaitingTab } from "./waiting-tab";

/** The tab a Microsoft or Google consent page goes in. Null when the browser blocked it. */
export function openSignInTab(company: "Microsoft" | "Google"): Window | null {
  return openWaitingTab(company, `Opening ${company} sign-in…`);
}
