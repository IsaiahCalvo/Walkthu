import { desktopDrive } from "./desktop/desktop-app";
import { openWaitingTab } from "./waiting-tab";

/** The tab a Microsoft or Google consent page goes in. Null when the browser blocked it. */
export function openSignInTab(company: "Microsoft" | "Google"): Window | null {
  // The desktop app opens the page in the person's own browser (microsoft-drive.ts), so it needs no window.
  if (desktopDrive()) return { closed: false, close() {} } as Window;
  return openWaitingTab(company, `Opening ${company} sign-in…`);
}
