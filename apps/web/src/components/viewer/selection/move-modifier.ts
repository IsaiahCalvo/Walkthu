/** Survey's "hold Command / Control to move" key (src/utils/moveModifier.js). */
import {
  isMacLikePlatform,
  isMoveModifierEvent,
  type ModifierEvent,
} from "@/vendor/survey-viewer/src/utils/moveModifier.js";

export {
  getMoveModifierHeld,
  isCopyDragEvent,
  isMacLikePlatform,
  isMoveModifierEvent,
  useMoveModifierHeld,
} from "@/vendor/survey-viewer/src/utils/moveModifier.js";

/**
 * Survey's ctrl-lasso (lassoSelection.js isCtrlLassoPress; Drawboard's
 * "Ctrl+Click: Lasso Select"): under Box Select, a mouse drag started on bare
 * page with Command (Mac) or Control held draws a lasso for that one drag.
 */
export function isCtrlLassoPress(
  event: ModifierEvent & { pointerType?: string; button?: number },
  selectMode: string,
  mac = isMacLikePlatform(),
): boolean {
  if (selectMode !== "rectangle") return false;
  if ((event.pointerType || "mouse") !== "mouse") return false;
  if (event.button != null && event.button !== 0) return false;
  return isMoveModifierEvent(event, mac);
}
