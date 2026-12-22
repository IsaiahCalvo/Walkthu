// Right after a release the site can serve the new page up to a minute before
// all its files (seen live 2026-12-22, KAL-983): Walkthru then sat blank until
// someone reloaded. Until the app has drawn, a missing file loads the page
// again: soon, then every ten seconds for two minutes. Then it says so.
// Survey's index.html and Plot's site-load-boot.js do the same. A file of its
// own because the CSP blocks inline scripts; first in the head so it hears
// every file after it.
(function () {
  var KEY = "walkthru:boot-first-miss";
  var LOAD = /dynamically imported module|Importing a module script failed|Unable to preload/i;
  var waiting = false;
  function starting() {
    var root = document.getElementById("root");
    return !root || root.childElementCount === 0;
  }
  function say() {
    var root = document.getElementById("root");
    if (!root) return;
    // boot-frame.js has set Light or Dark by now; the app's colours may be
    // among the missing files, so these are written out.
    var light = document.documentElement.getAttribute("data-theme") === "light";
    var note = document.createElement("div");
    note.setAttribute("role", "alert");
    note.style.cssText =
      "position:fixed;inset:0;display:flex;flex-direction:column;gap:12px;align-items:center;justify-content:center;text-align:center;padding:24px;font:14px/20px Geist,system-ui,sans-serif;" +
      (light ? "color:#666666;background:#f4f4f6" : "color:#9a9a97;background:#131315");
    var words = document.createElement("p");
    words.textContent = "Walkthru didn't load. Reload the page to try again.";
    var button = document.createElement("button");
    button.type = "button";
    button.textContent = "Reload";
    button.style.cssText =
      "font:inherit;color:inherit;background:none;border-radius:6px;padding:6px 14px;cursor:pointer;border:1px solid " + (light ? "#8a8a8f" : "#737378");
    button.addEventListener("click", function () { window.location.reload(); });
    note.append(words, button);
    root.append(note);
  }
  // `bare`: the page's own stylesheet is missing, so the app draws with no
  // looks at all. That page is no use to anyone, drawn or not.
  function miss(bare) {
    if (waiting || !(bare || starting())) return;
    waiting = true;
    function again() { if (bare || starting()) window.location.reload(); }
    if (window.navigator.onLine === false) {
      window.addEventListener("online", again);
      return;
    }
    var now = Date.now();
    var first = 0;
    try {
      first = Number(window.sessionStorage.getItem(KEY)) || 0;
      if (now - first > 600000) {
        first = now;
        window.sessionStorage.setItem(KEY, String(now));
      }
    } catch (error) { /* no memory between loads, so never loop */ }
    if (now - first > 120000) {
      if (starting()) say();
      return;
    }
    setTimeout(again, now === first ? 1500 : 10000);
  }
  window.addEventListener("error", function (event) {
    var el = event.target;
    if (!el || el === window || !el.tagName) return;
    var sheet = el.tagName === "LINK" && el.rel === "stylesheet";
    var file = el.tagName === "SCRIPT" ? el.src : sheet || (el.tagName === "LINK" && el.rel === "modulepreload") ? el.href : "";
    if (!file || file.indexOf(window.location.origin + "/") !== 0) return;
    // A sheet that a later step brings in is not the page's own.
    miss(sheet && document.readyState !== "complete");
  }, true);
  window.addEventListener("unhandledrejection", function (event) {
    if (LOAD.test(String((event.reason && event.reason.message) || ""))) miss(false);
  });
})();
