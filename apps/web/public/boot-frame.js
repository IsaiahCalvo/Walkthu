// Runs before the first paint, from index.html's head (#954). An inline
// script would need its own CSP hash, so it lives here under 'self'.
// Only where the tab strip will show: Home or a walk for someone signed in
// (the sign-in cookie, kalvoe-shared-auth-storage.ts), and Home over this
// device's files for a visitor with no account (/ and /try, KAL-1001).
// Anywhere else shows the ground, never a strip that then goes away. The
// visitor's Home is named "try", so rail-paint.js keeps its drawing apart from
// an account's (KAL-999).
(function () {
  try {
    var bootPath = location.pathname;
    var bootCookies = document.cookie;
    var bootPage = bootPath === "/" ? "home" : /^\/walkthroughs\/[^/]+\/?$/.test(bootPath) ? "walk" : null;
    var signedIn =
      /(?:^|;\s*)(?:kv_sb_auth|sb-[^=;]+-auth-token)(?:\.\d+)?=/.test(bootCookies) &&
      !/(?:^|;\s*)wt_preview_signed_out=/.test(bootCookies);
    if (bootPage && signedIn) {
      document.documentElement.setAttribute("data-boot-frame", "shell");
      document.documentElement.setAttribute("data-boot-page", bootPage);
    } else if (!signedIn) {
      // Signed out: the rails drawn for the last account (rail-paint.js) go.
      // The ones of the page for no account stay: they are this visitor's own.
      Object.keys(window.localStorage).forEach(function (key) {
        if (key.indexOf("kalvoe.railPaint.") === 0 && key.indexOf(":try:") < 0) window.localStorage.removeItem(key);
      });
      if (/^\/(?:try\/?)?$/.test(bootPath) && !/[?&]file=/.test(location.search)) {
        document.documentElement.setAttribute("data-boot-frame", "shell");
        document.documentElement.setAttribute("data-boot-page", "try");
      }
    }
  } catch (error) {}
})();

// Appearance (lib/appearance.ts, KAL-907): Light, Dark or Match system, saved
// on this device under the key all three suite apps read. Set on <html>
// before the first paint so the app never flashes the wrong mode. Dark until
// the user picks; Match system follows the system's light or dark.
(function () {
  try {
    var choice = window.localStorage.getItem("kalvoe.appearance");
    var theme = "dark";
    if (choice === "light") theme = "light";
    else if (choice === "system" && window.matchMedia) {
      var dark = window.matchMedia("(prefers-color-scheme: dark)").matches;
      var light = window.matchMedia("(prefers-color-scheme: light)").matches;
      theme = !dark && light ? "light" : "dark";
    }
    document.documentElement.setAttribute("data-theme", theme);
  } catch (error) {}
})();
