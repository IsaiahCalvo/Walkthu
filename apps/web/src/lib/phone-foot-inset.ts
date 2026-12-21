/**
 * KAL-962: on the phone, a picked mark's bar sits fixed at the foot of the
 * page area, as Drawboard's does. Walkthru's phone app floats its own pinned
 * tools bar over that foot, outside this page, so it tells the page how many
 * points that bar covers (phone-plan bridge, BridgeLook.footInset) and the
 * docked bar stands on it.
 */
export const PHONE_FOOT_INSET_VAR = "--phone-foot-inset";

export function phoneFootInset(root: HTMLElement = document.documentElement): number {
  const value = Number.parseFloat(root.style.getPropertyValue(PHONE_FOOT_INSET_VAR));
  return Number.isFinite(value) && value > 0 ? value : 0;
}
