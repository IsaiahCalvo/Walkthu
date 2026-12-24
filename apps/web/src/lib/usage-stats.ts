// Settings > Privacy > "Send usage statistics", as Survey's: kept on this
// device, on until the person turns it off. Walkthru counts no tool use at
// all; the notes it sends are the ones on what failed (browser-crash-report),
// so off stops those.
export const USAGE_STATS_OFF_KEY = "walkthru-usage-stats-off";

export function usageStatsOn(): boolean {
  try {
    return window.localStorage.getItem(USAGE_STATS_OFF_KEY) !== "1";
  } catch {
    return true;
  }
}

/** Saves the choice; answers what is now true. */
export function setUsageStatsOn(on: boolean): boolean {
  try {
    if (on) window.localStorage.removeItem(USAGE_STATS_OFF_KEY);
    else window.localStorage.setItem(USAGE_STATS_OFF_KEY, "1");
  } catch {
    // Private mode keeps nothing: the switch shows what still holds.
  }
  return usageStatsOn();
}
