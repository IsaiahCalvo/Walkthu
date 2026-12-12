import { useSyncExternalStore } from "react";

/**
 * Home's two-pane screens (Documents with its Preview, Projects with the
 * picked project beside the list) are for a desktop window. Below this width
 * Home is the phone layout: one list, and a tap opens, as Survey's phone does.
 */
export const HOME_WIDE_QUERY = "(min-width: 768px)";

function wideNow(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return true;
  return window.matchMedia(HOME_WIDE_QUERY).matches;
}

function subscribe(onChange: () => void): () => void {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return () => {};
  }
  const query = window.matchMedia(HOME_WIDE_QUERY);
  query.addEventListener?.("change", onChange);
  return () => query.removeEventListener?.("change", onChange);
}

/** True in a desktop-wide window. The server and first paint count as wide. */
export function useHomeWide(): boolean {
  return useSyncExternalStore(subscribe, wideNow, () => true);
}

/**
 * A click that should open at once instead of picking the row for the
 * Preview: a finger or a pen (a tablet has no double-click, as Survey found),
 * or any click in the phone layout.
 */
export function opensOnTap(
  event: { nativeEvent?: Event } | undefined,
  lastPointerType: string,
): boolean {
  const native = event?.nativeEvent as (Event & { pointerType?: string }) | undefined;
  const pointerType = native?.pointerType || lastPointerType;
  if (pointerType === "touch" || pointerType === "pen") return true;
  return !wideNow();
}

/** The phone layout (Tailwind's max-sm), where Home lists rows only, as
 * Survey's phone does: its column heads, and the grid switch in them, hide. */
const HOME_PHONE_QUERY = "(max-width: 639.98px)";

function subscribePhone(onChange: () => void): () => void {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return () => {};
  }
  const query = window.matchMedia(HOME_PHONE_QUERY);
  query.addEventListener?.("change", onChange);
  return () => query.removeEventListener?.("change", onChange);
}

export function useHomePhone(): boolean {
  return useSyncExternalStore(
    subscribePhone,
    () =>
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia(HOME_PHONE_QUERY).matches,
    () => false,
  );
}
