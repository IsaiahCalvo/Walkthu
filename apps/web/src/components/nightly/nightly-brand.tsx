import { NIGHTLY_COLOR, NIGHTLY_NAME } from "@/lib/release-channel";

// Walkthrough Nightly shares the live database, so it must never pass for the
// normal app: a thin violet line with a "Nightly" tag on every screen. Both
// ignore clicks so they never get in the way of the app under them. On a
// phone, narrow window with an open walk tab, or short landscape screen, the
// tab strip and top bar's words run under the middle, so there the line alone
// marks Nightly, as it does in Survey Nightly.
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
        className="pointer-events-none fixed left-1/2 z-[2147483646] -translate-x-1/2 rounded-b-[6px] px-2 pb-[2px] pt-px text-[10px] font-semibold uppercase leading-[14px] tracking-[0.04em] text-white max-sm:rounded-b-[5px] max-sm:px-1.5 max-sm:pb-px max-sm:pt-0 max-sm:text-[8px] max-sm:leading-[9px] max-sm:[html:has([data-testid=tab-strip])_&]:hidden max-sm:[html:has([data-testid=global-workspace-panel])_&]:hidden max-md:[html:has([data-testid=tab-pill-walkthrough])_&]:hidden [@media(max-height:640px)]:[html:has([data-testid=global-workspace-panel])_&]:hidden [@media(max-height:640px)]:[html:has([data-testid=tab-pill-walkthrough])_&]:hidden print:hidden"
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
