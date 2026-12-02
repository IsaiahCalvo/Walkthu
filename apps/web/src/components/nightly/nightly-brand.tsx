import { NIGHTLY_COLOR, NIGHTLY_NAME } from "@/lib/release-channel";

// Walkthrough Nightly shares the live database, so it must never pass for the
// normal app: a thin violet line with a "Nightly" tag on every screen. When
// the signed-in tab strip is present, NightlyTabBadge renders in a fixed slot
// beside the avatar and this floating centered pill hides so it never covers
// tab titles. On signed-out or standalone screens without a tab strip, the
// centered pill stays visible (except on narrow or short viewer screens where
// the line alone marks Nightly, as it does in Survey Nightly).
export function NightlyBrand() {
  return (
    <>
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 z-[2147483646] h-[3px] print:hidden"
        style={{ top: "env(safe-area-inset-top, 0px)", background: NIGHTLY_COLOR }}
      />
      <div
        role="note"
        aria-label={`${NIGHTLY_NAME}: test copy with unfinished features`}
        className="pointer-events-none fixed left-1/2 z-[2147483646] -translate-x-1/2 rounded-b-[6px] px-2 pb-[2px] pt-px text-[10px] font-semibold uppercase leading-[14px] tracking-[0.04em] text-white [html:has([data-testid=tab-strip])_&]:hidden max-sm:rounded-b-[5px] max-sm:px-1.5 max-sm:pb-px max-sm:pt-0 max-sm:text-[8px] max-sm:leading-[9px] max-sm:[html:has([data-testid=tab-strip])_&]:hidden max-sm:[html:has([data-testid=global-workspace-panel])_&]:hidden max-md:[html:has([data-testid=tab-pill-walkthrough])_&]:hidden [@media(max-height:640px)]:[html:has([data-testid=global-workspace-panel])_&]:hidden [@media(max-height:640px)]:[html:has([data-testid=tab-pill-walkthrough])_&]:hidden print:hidden"
        style={{
          top: "calc(env(safe-area-inset-top, 0px) + 3px)",
          background: NIGHTLY_COLOR,
        }}
      >
        Nightly
      </div>
    </>
  );
}

/**
 * Fixed Nightly-only badge slot inside the signed-in tab strip, next to the
 * avatar menu. Keeping it in flex flow lets the tab scroller scroll
 * horizontally when tabs run out of room, so the badge stays visible and never
 * covers a tab title or control.
 */
export function NightlyTabBadge() {
  return (
    <span
      role="note"
      data-testid="nightly-tab-badge"
      aria-label={`${NIGHTLY_NAME}: test copy with unfinished features`}
      className="pointer-events-none mx-2 shrink-0 select-none rounded-[4px] px-1.5 py-[2px] text-[10px] font-semibold uppercase leading-[14px] tracking-[0.04em] text-white max-sm:mx-1.5 max-sm:px-1.5 max-sm:text-[9px] max-sm:leading-[12px] print:hidden"
      style={{ background: NIGHTLY_COLOR }}
    >
      Nightly
    </span>
  );
}
