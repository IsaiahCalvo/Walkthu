/** Keeps the typed email for the sign-in page after a failed try, so the
 * person fixes the password instead of typing it all again. A short-lived
 * cookie, not the address bar, so the email stays out of history and logs. */
export const SIGN_IN_EMAIL_COOKIE = "walkthru_signin_email";
