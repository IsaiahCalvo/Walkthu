// Source utils/layoutMode.js: screen size selects the page rail's phone target,
// never a narrow desktop window or touch support. Electron stays desktop.
export const PHONE_PAGE_RAIL_MEDIA = "screen and (max-device-width: 599px), screen and (max-device-height: 599px)";
export function isPhonePageRail() {
  if (typeof window === "undefined") return false;
  if ((window as Window & {electronAPI?: unknown}).electronAPI || /\bElectron\//.test(navigator.userAgent)) return false;
  if (typeof window.matchMedia === "function") return window.matchMedia(PHONE_PAGE_RAIL_MEDIA).matches;
  const {width, height} = window.screen;
  return width > 0 && height > 0 && Math.min(width, height) < 600;
}
export function subscribePhonePageRail(onChange: () => void) {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return () => {};
  const query = window.matchMedia(PHONE_PAGE_RAIL_MEDIA);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}
