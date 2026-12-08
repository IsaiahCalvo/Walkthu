// Runs before the first paint, from index.html's head (#954). An inline
// script would need its own CSP hash, so it lives here under 'self'.
// Only where the tab strip will show: Home or a walk, for someone
// signed in (the sign-in cookie, kalvoe-shared-auth-storage.ts). Anyone
// else sees the ground, never a strip that then goes away.
(function () {
  try {
    var bootPath = location.pathname;
    var bootCookies = document.cookie;
    var bootPage = bootPath === "/" ? "home" : /^\/walkthroughs\/[^/]+\/?$/.test(bootPath) ? "walk" : null;
    if (
      bootPage &&
      /(?:^|;\s*)(?:kv_sb_auth|sb-[^=;]+-auth-token)(?:\.\d+)?=/.test(bootCookies) &&
      !/(?:^|;\s*)wt_preview_signed_out=/.test(bootCookies)
    ) {
      document.documentElement.setAttribute("data-boot-frame", "shell");
      document.documentElement.setAttribute("data-boot-page", bootPage);
    }
  } catch (error) {}
})();
