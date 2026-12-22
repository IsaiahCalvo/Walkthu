// Where an address goes when the web screens are the phone app (KAL-966).
const WALKTHRU_HOSTS = new Set(["walkthru.kalvoe.com", "walkthru-nightly.kalvoe.com"]);
/** These open their own phone app when it is installed. */
const SUITE_HOSTS = new Set([
  "survey.kalvoe.com",
  "survey-nightly.kalvoe.com",
  "plot.kalvoe.com",
]);
/** Paying is a page of ours that Stripe hosts: it goes and comes back in place. */
const IN_PLACE_HOSTS = new Set(["checkout.stripe.com", "billing.stripe.com"]);

function parse(address: string): URL | null {
  try {
    return new URL(address);
  } catch {
    return null;
  }
}

/**
 * app: in the web screens. browser: in the phone's browser sheet, over the
 * app. system: whichever app the phone picks for it.
 */
export type ShellPlace = "app" | "browser" | "system";

export function placeForAddress(address: string, appUrl: string): ShellPlace {
  const url = parse(address);
  if (!url || !/^https?:$/.test(url.protocol)) return "system";
  if (url.origin === parse(appUrl)?.origin || IN_PLACE_HOSTS.has(url.hostname)) return "app";
  if (SUITE_HOSTS.has(url.hostname)) return "system";
  return "browser";
}

/**
 * Whether the web view may load a request itself. Frames inside a page and
 * steps away from Stripe's pages always may; a page of ours only goes to our
 * own pages and Stripe's, so nothing replaces the app.
 */
export function shellMayLoad(
  request: { url: string; isTopFrame?: boolean },
  currentUrl: string,
  appUrl: string,
): boolean {
  if (request.isTopFrame === false) return true;
  if (!/^https?:/.test(request.url)) return true;
  const here = parse(currentUrl);
  if (here && /^https?:$/.test(here.protocol) && here.origin !== parse(appUrl)?.origin) return true;
  return placeForAddress(request.url, appUrl) === "app";
}

/**
 * The page a link to Walkthru opens, as a path on the app's own address, or
 * null for links that aren't pages (sign-in answers, other apps' links).
 * Takes https links and walkthrough://walkthroughs/… ones.
 */
export function shellPathForLink(link: string | null | undefined): string | null {
  const url = link ? parse(link) : null;
  if (!url) return null;
  let path: string;
  if (/^https?:$/.test(url.protocol)) {
    if (!WALKTHRU_HOSTS.has(url.hostname)) return null;
    path = url.pathname;
  } else if (url.protocol === "walkthrough:") {
    path = `/${`${url.host}${url.pathname}`.replace(/^\/+/, "")}`;
  } else {
    return null;
  }
  if (path === "/" || /^\/(auth|auth-callback|drive-connected|api|google-connected\.html)(\/|$)/.test(path)) return null;
  return `${path}${url.search}${url.hash}`;
}

/** The page the app was on, to come back to after a crash or a lost connection. */
export function shellPathOf(address: string, appUrl: string): string | null {
  const url = parse(address);
  if (!url || url.origin !== parse(appUrl)?.origin) return null;
  return `${url.pathname}${url.search}${url.hash}`;
}
