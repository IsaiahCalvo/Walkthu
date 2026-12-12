import { PHONE_LAYOUT_MEDIA, isPhoneLayout, usePhoneLayout } from "@/lib/phone-layout";

/**
 * The phone layout (lib/phone-layout.ts: the screen's short side under
 * 600 px, as Survey decides it). There the side panels cover the drawing
 * instead of pushing it: a 272-380 px panel on a 390 px screen left the sheet
 * a sliver, or less than nothing. A desktop window dragged narrow keeps the
 * desktop layout.
 *
 * The names stay for the viewer files that already import them.
 */
export const PHONE_WIDTH_QUERY = PHONE_LAYOUT_MEDIA;

export function isPhoneWidth(): boolean {
  return isPhoneLayout();
}

export function usePhoneWidth(): boolean {
  return usePhoneLayout();
}
