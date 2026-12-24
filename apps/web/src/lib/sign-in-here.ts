/** Sign in, then back to this very page. */
export function signInHereHref() {
  return `/auth?next=${encodeURIComponent(`${window.location.pathname}${window.location.search}`)}`;
}
