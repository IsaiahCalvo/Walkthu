import { isPhoneLayout, usePanelsOverlay, usePhoneLayout } from "@/lib/phone-layout";

/**
 * Home's layout follows the suite's one phone rule (lib/phone-layout.ts,
 * Survey's layoutMode): the screen's short side under 600 px is the phone
 * layout, whatever the window's width. The stylesheets say the same with the
 * `phone:` and `desk:` variants, so the classes and the code never disagree.
 *
 * Two panes (Documents with its Preview, Projects with the picked project
 * beside the list) are for the desktop layout. A desktop window dragged so
 * narrow that two panes cannot fit (NARROW_DESK_MEDIA, the same width at
 * which the viewer's side panels start to cover the drawing) keeps the
 * desktop layout but shows one pane, as the phone does. Classes cannot see
 * that width (it is the window's, not the screen's), so the code decides it
 * and the classes only guard the phone's first paint (`phone:hidden` on a
 * second pane, `desk:` on a two-column grid).
 */
export function useHomeTwoPane(): boolean {
  return !usePanelsOverlay();
}

/**
 * A click that should open at once instead of picking the row: a finger or a
 * pen (a tablet has no double-click, as Survey found), or the phone layout,
 * where rows only open. A mouse in a desktop window too narrow for the
 * Preview still picks (double-click or Enter opens), as Survey's narrow
 * window does. A click with Shift, Cmd or Ctrl held never opens: it picks.
 */
export function opensOnTap(
  event: { nativeEvent?: Event; shiftKey?: boolean; metaKey?: boolean; ctrlKey?: boolean } | undefined,
  lastPointerType: string,
): boolean {
  if (event?.shiftKey || event?.metaKey || event?.ctrlKey) return false;
  const native = event?.nativeEvent as (Event & { pointerType?: string }) | undefined;
  const pointerType = native?.pointerType || lastPointerType;
  if (pointerType === "touch" || pointerType === "pen") return true;
  return isPhoneLayout();
}

/** The phone layout (lib/phone-layout.ts: the screen's short side under
 * 600 px, Survey's rule), where Home lists rows only, as Survey's phone does:
 * its column heads, and the grid switch in them, hide. A desktop window
 * dragged narrow stays desktop; useHomeTwoPane above decides one pane or
 * two. */
export function useHomePhone(): boolean {
  return usePhoneLayout();
}
