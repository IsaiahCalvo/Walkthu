// Right after a release the site can serve the new page up to a minute before
// all its files (seen live 2026-12-22, KAL-983): Walkthru then sat blank until
// someone reloaded. Until the app has drawn, a missing file is asked for every
// two seconds and the page loads again as soon as it is there (KAL-1054; it
// used to wait up to ten seconds more). After six seconds it says it is still
// trying, after two minutes that it gave up; with no internet it says that.
// Survey's index.html and Plot's site-load-boot.js do much the same. A file of
// its own because the CSP blocks inline scripts; first in the head so it hears
// every file after it.
(function () {
  var KEY = "walkthru:boot-first-miss";
  var LOAD = /dynamically imported module|Importing a module script failed|Unable to preload/i;
  var waiting = false;
  function empty() {
    var root = document.getElementById("root");
    return !root || root.childElementCount === 0;
  }
  // The workspace loads in a second step, after #root has its first content.
  // Until it marks the page's stand-in frame done, the app has not started:
  // a file missing then left the bars and rails up with nothing behind them.
  function starting() {
    var html = document.documentElement;
    return empty() || (html.getAttribute("data-boot-frame") === "shell" && !html.hasAttribute("data-frame-ready"));
  }
  var note = null;
  // On the body, not in #root: a word in there would read as the app drawn.
  function say(text, reload) {
    if (!document.body) return;
    hush();
    // boot-frame.js has set Light or Dark by now; the app's colours may be
    // among the missing files, so these are written out.
    var light = document.documentElement.getAttribute("data-theme") === "light";
    note = document.createElement("div");
    note.setAttribute("role", "status");
    note.style.cssText =
      "position:fixed;inset:0;z-index:2147483647;display:flex;flex-direction:column;gap:12px;align-items:center;justify-content:center;text-align:center;padding:24px;font:14px/20px Geist,system-ui,sans-serif;" +
      (light ? "color:#666666;background:#f4f4f6" : "color:#9a9a97;background:#131315");
    var words = document.createElement("p");
    words.style.margin = "0";
    words.textContent = text;
    note.append(words);
    document.body.append(note);
    if (!reload) return;
    var button = document.createElement("button");
    button.type = "button";
    button.textContent = "Reload";
    button.style.cssText =
      "font:inherit;color:inherit;background:none;border-radius:6px;padding:6px 14px;cursor:pointer;border:1px solid " + (light ? "#8a8a8f" : "#737378");
    button.addEventListener("click", function () { window.location.reload(); });
    note.append(button);
  }
  function hush() {
    if (note) note.remove();
    note = null;
  }
  // `bare`: the page's own stylesheet is missing, so the app draws with no
  // looks at all. That page is no use to anyone, drawn or not.
  function miss(file, bare) {
    if (waiting || !(bare || starting())) return;
    waiting = true;
    function again() { if (bare || starting()) window.location.reload(); else hush(); }
    if (window.navigator.onLine === false) {
      say("You're offline. Walkthru opens when your internet is back.", false);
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
      say("Walkthru didn't load. Reload the page to try again.", true);
      return;
    }
    setTimeout(function () {
      if (bare || starting()) say("Walkthru is taking a while to load. Still trying.", true);
    }, first ? Math.max(0, first + 6000 - now) : 6000);
    // Ten seconds on, the page loads again whatever the file answers: another
    // one may be what is wrong.
    var left = 5;
    function ask() {
      left -= 1;
      if (!file || left <= 0) { again(); return; }
      window.fetch(file, { method: "HEAD", cache: "no-store" }).then(function (answer) {
        var page = /html/i.test(answer.headers.get("content-type") || "");
        if (answer.ok && !page) again();
        else setTimeout(ask, 2000);
      }, function () { setTimeout(ask, 2000); });
    }
    setTimeout(ask, file ? (now === first ? 1500 : 2500) : now === first ? 1500 : 10000);
  }
  function named(error) {
    var words = String((error && error.message) || "");
    if (!LOAD.test(words)) return null;
    var found = words.match(/https?:\/\/\S+/);
    return { file: found ? found[0] : "" };
  }
  window.addEventListener("error", function (event) {
    var el = event.target;
    if (!el || el === window || !el.tagName) return;
    var sheet = el.tagName === "LINK" && el.rel === "stylesheet";
    var file = el.tagName === "SCRIPT" ? el.src : sheet || (el.tagName === "LINK" && el.rel === "modulepreload") ? el.href : "";
    if (!file || file.indexOf(window.location.origin + "/") !== 0) return;
    // A sheet that a later step brings in is not the page's own.
    miss(file, sheet && document.readyState !== "complete");
  }, true);
  window.addEventListener("unhandledrejection", function (event) {
    var gone = named(event.reason);
    if (gone) miss(gone.file, false);
  });
  // A part that loads later and fails: the build tells of it here, also when
  // the app catches the error itself.
  window.addEventListener("vite:preloadError", function (event) {
    var gone = named(event.payload);
    if (gone) miss(gone.file, false);
  });
})();
