/**
 * Seen in the iPhone simulator on Dec 22, right as a new web build went live:
 * the web view got back an empty page (an empty html, head and body), so
 * the app showed a blank screen until a reload. An empty answer raises no
 * load error, so the offline fallback never ran. After each load this checks
 * that the web app's root is there, and if not it reloads, at most twice in a
 * row, so a page that keeps coming back empty can't reload forever.
 */
export const EMPTY_PAGE_RELOAD_KEY = "walkthru.shell.emptyReloads";
export const EMPTY_PAGE_MAX_RELOADS = 2;

export const emptyPageReloadScript = `(function () {
  try {
    var key = ${JSON.stringify(EMPTY_PAGE_RELOAD_KEY)};
    if (document.getElementById("root")) {
      sessionStorage.removeItem(key);
      return;
    }
    var tries = Number(sessionStorage.getItem(key) || 0);
    if (tries >= ${EMPTY_PAGE_MAX_RELOADS}) return;
    sessionStorage.setItem(key, String(tries + 1));
    location.reload();
  } catch (e) {}
})();
true;`;
