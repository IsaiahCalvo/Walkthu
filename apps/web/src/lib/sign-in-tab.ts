/**
 * The tab a Microsoft or Google consent page goes in. Open it during the
 * click itself: opened after the server answers, Safari always blocks it and
 * Chrome does after a few seconds. Null when the browser blocked it.
 */
export function openSignInTab(): Window | null {
  try {
    const tab = window.open("about:blank", "_blank");
    if (tab) tab.opener = null;
    return tab;
  } catch {
    return null;
  }
}
