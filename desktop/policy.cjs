// Which pages the desktop window may show, and what goes to the browser.
// Pure, so it is tested without Electron (policy.test.mjs).

// The suite's sign-in server, and the sign-in and payment pages the app sends
// its own window to and gets it back from. Exact hosts only.
const WINDOW_HOSTS = Object.freeze([
  "cvamwtpsuvxvjdnotbeg.supabase.co",
  "accounts.google.com",
  "login.microsoftonline.com",
  "login.live.com",
  "login.microsoft.com",
  "checkout.stripe.com",
  "billing.stripe.com",
]);

// Company sign-in and file pickers live on hosts named after the company.
const WINDOW_HOST_ENDINGS = Object.freeze([".microsoftonline.com"]);
const POPUP_HOSTS = Object.freeze(["onedrive.live.com", "docs.google.com", "drive.google.com"]);
const POPUP_HOST_ENDINGS = Object.freeze([".sharepoint.com"]);

const parse = (url) => {
  try {
    return new URL(url);
  } catch {
    return null;
  }
};
const listed = (host, exact, endings) => exact.includes(host) || endings.some((end) => host.endsWith(end));

const isAppUrl = (url, origin) => parse(url)?.origin === origin;

/** May the main window go to this page? */
function windowMayShow(url, origin) {
  const to = parse(url);
  if (!to) return false;
  if (to.origin === origin) return true;
  return to.protocol === "https:" && listed(to.hostname, WINDOW_HOSTS, WINDOW_HOST_ENDINGS);
}

/** A new window the page asks for: "popup", "browser" or "refuse". */
function newWindow(url, origin) {
  if (url === "" || url === "about:blank" || url.startsWith(`blob:${origin}/`)) return "popup";
  const to = parse(url);
  if (!to) return "refuse";
  if (windowMayShow(url, origin)) return "popup";
  if (to.protocol === "https:" && listed(to.hostname, POPUP_HOSTS, POPUP_HOST_ENDINGS)) return "popup";
  return ["https:", "http:", "mailto:", "tel:"].includes(to.protocol) ? "browser" : "refuse";
}

/** The browser's own name: some sign-in pages refuse one that says Electron. */
const browserUserAgent = (agent, appName) => agent
  .split(" ")
  .filter((part) => !part.startsWith("Electron/") && !part.toLowerCase().startsWith(`${appName.toLowerCase()}/`) && !/-desktop\//i.test(part))
  .join(" ");

/** The page a OneDrive or Google Drive sign-in ends on (public/google-connected.html). */
const isFinishPage = (url, origin) => isAppUrl(url, origin) && parse(url).pathname === "/google-connected.html";

/** A sign-in page as the person's browser shows it: from Kal Voe's own address (KAL-1059). */
function browserAddress(url) {
  const to = parse(url);
  if (to?.origin !== `https://${WINDOW_HOSTS[0]}` || to.pathname !== "/auth/v1/authorize") return url;
  return `https://accounts.kalvoe.com${to.pathname}${to.search}`;
}

/** The app's page `back` with what the sign-in left in `answer`: a code, or why not. */
function answeredPage(back, answer) {
  const page = new URL(back);
  for (const [name, value] of new URL(answer).searchParams) page.searchParams.set(name, value);
  return page.href;
}

/** A bundled file for a page address; every page of the app is index.html. */
function siteFile(url) {
  let path;
  try {
    path = decodeURIComponent(new URL(url).pathname);
  } catch {
    return "index.html";
  }
  if (path.split(/[\\/]/).includes("..")) return "index.html";
  return /\.[a-z0-9]+$/i.test(path) ? path.replace(/^\/+/, "") : "index.html";
}

/** A size no larger than the screen's free area: a full HD laptop at 200% is 960 by 540 (KAL-1056). */
const fitScreen = (width, height, area) => ({ width: Math.min(width, area?.width || width), height: Math.min(height, area?.height || height) });

module.exports = { isAppUrl, windowMayShow, newWindow, browserUserAgent, isFinishPage, browserAddress, answeredPage, siteFile, fitScreen };
