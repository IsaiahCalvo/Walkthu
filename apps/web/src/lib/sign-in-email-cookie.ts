/** Keeps the typed email for the sign-in page after a failed try, so the
 * person fixes the password instead of typing it all again. A short-lived
 * cookie, not the address bar, so the email stays out of history and logs. */
export const SIGN_IN_EMAIL_COOKIE = "walkthru_signin_email";

/** The same email for the Vite /auth page, which reads it through
 * /api/_page-data/auth-state. A cookie scoped to /auth never reaches that
 * path, and the request cookie store keeps one cookie per name, so it gets
 * its own name (Walkthu #928). */
export const SIGN_IN_EMAIL_PAGE_DATA_COOKIE = "walkthru_signin_email_pd";
