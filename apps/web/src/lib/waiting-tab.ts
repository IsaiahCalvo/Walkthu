const LEFT_ALONE = "This stopped, because Walkthru was closed or loaded again. Go back to Walkthru and try again.";

/**
 * A new tab for a page whose address isn't known yet. Open it during the
 * click itself: opened after the server answers, Safari always blocks it and
 * Chrome does after a few seconds. It says what it waits for, in the app's
 * own colours, as Survey's and Plot's do (a big job file takes a while to
 * send, and the tab was a white page until then). Null when the browser
 * blocked it.
 */
export function openWaitingTab(name: string, words: string): Window | null {
  let tab: Window | null = null;
  try {
    tab = window.open("about:blank", "_blank");
    if (!tab) return null;
    tab.opener = null;
    const look = getComputedStyle(document.documentElement);
    const page = tab.document;
    page.title = `${name} | Walkthru`;
    page.body.style.cssText = "margin:0;font:14px system-ui,sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;padding:0 24px;box-sizing:border-box;text-align:center";
    page.body.style.background = look.getPropertyValue("--bg-canvas-deep").trim() || "#131315";
    page.body.style.color = look.getPropertyValue("--text-secondary").trim() || "#d2d1cc";
    page.body.textContent = words;
    const waiting = tab;
    // The page that fills this tab may go first. Its own address is its answer.
    window.addEventListener("pagehide", () => {
      try {
        if (!waiting.closed && waiting.location.href === "about:blank") waiting.document.body.textContent = LEFT_ALONE;
      } catch {
        // It is on another site by now.
      }
    });
  } catch {
    // A blank tab still works.
  }
  return tab;
}
