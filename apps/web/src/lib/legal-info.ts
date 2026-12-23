import { SUITE_NAME } from "@walkthrough/shared";

// Shared company and legal metadata for Walkthru's public trust pages and
// signed-out landing footer, matching Survey's Kal Voe LLC legal copy.
export const LEGAL_COMPANY_NAME = `${SUITE_NAME} LLC`;
export const LEGAL_COMPANY_LOCATION = "New Jersey, United States";
export const LEGAL_CONTACT_EMAIL = "isaiahcalvo123@gmail.com";
export const LEGAL_EFFECTIVE_DATE = "November 2, 2026";
// The privacy page changed after the effective date (hosting and email providers).
export const PRIVACY_LAST_UPDATED = "December 12, 2026";
function walkthruOrigin(value: string | undefined): URL {
  try {
    const url = new URL(value?.trim() ?? "");
    if (url.hostname === "walkthru.tools" || url.hostname === "www.walkthru.tools") {
      return new URL("https://walkthru.kalvoe.com");
    }
    if (url.protocol === "https:" || url.protocol === "http:") return url;
  } catch {
    // Missing or invalid config uses the public Walkthru origin.
  }
  return new URL("https://walkthru.kalvoe.com");
}

const appUrl = walkthruOrigin(process.env.NEXT_PUBLIC_APP_URL);
export const WALKTHRU_APP_DOMAIN = appUrl.host;
export const WALKTHRU_APP_URL = appUrl.origin;
export const KAL_VOE_SUITE_URL = "https://kalvoe.com";

// The dates of the Terms and Privacy Policy a new account agrees to, saved
// with it as Survey saves them (its src/legal/legalVersions.js): one account
// serves all three apps, so the two must match.
export const TERMS_VERSION = "2026-11-02";
export const PRIVACY_VERSION = "2026-11-02";
export const termsAcceptance = (now = new Date()) => ({
  terms: TERMS_VERSION,
  privacy: PRIVACY_VERSION,
  at: now.toISOString(),
});
