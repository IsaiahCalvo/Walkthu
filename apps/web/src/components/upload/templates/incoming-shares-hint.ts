// Whether the last load of "Shared with me" found any shares, kept on this
// device. Loading rows show only when it did: an account with no shares saw
// two loading rows, then the whole Templates page jumped up 170px when they
// went away.
const KEY = "walkthrough.templates.hadIncomingShares";

export function readHadIncomingShares(): boolean {
  try {
    return window.localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}

export function rememberIncomingShares(count: number): void {
  try {
    if (count > 0) window.localStorage.setItem(KEY, "1");
    else window.localStorage.removeItem(KEY);
  } catch {
    // Storage can be blocked (private mode); loading rows then stay hidden.
  }
}

export function showIncomingShares(
  shareCount: number,
  loading: boolean,
  hadShares: boolean,
): boolean {
  return shareCount > 0 || (loading && hadShares);
}
