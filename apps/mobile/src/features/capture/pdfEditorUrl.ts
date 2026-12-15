import { mobileAppUrl } from "@/lib/env";

// Test the new PDF renderer before deployment without redirecting account,
// sharing or audio requests to the preview host.
const preview = typeof __DEV__ !== "undefined" && __DEV__ && process.env.EXPO_PUBLIC_PDF_EDITOR_ORIGIN;
const origin = preview ? mobileAppUrl(preview) : mobileAppUrl();
export const editor = new URL("/mobile-plan-editor.html", origin);
export const trusted = (url: string) => url === editor.href || url === editor.href.replace(/\.html$/, "");
