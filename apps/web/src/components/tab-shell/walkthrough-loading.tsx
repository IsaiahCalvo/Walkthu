import { createContext, useContext, useLayoutEffect } from "react";
import { openingLabel, QuietLoading } from "@/components/skeleton/quiet-loading";
import { paintWalkRails } from "@/lib/painted-rails";
import { PhoneBackBar, usePhoneWalkFrame } from "@/components/viewer/phone-walk-frame";

/** The walk that is opening, for the loading steps that are not told its name. */
const OpeningNameContext = createContext<string | undefined>(undefined);
export const OpeningNameProvider = OpeningNameContext.Provider;

export function WalkthroughLoading({
  name: nameProp,
  previewUrl,
  onPreviewError,
}: {
  name?: string;
  previewUrl?: string;
  onPreviewError?: () => void;
}) {
  const phoneFrame = usePhoneWalkFrame();
  const known = useContext(OpeningNameContext);
  // No name yet (a link opened before anything is known) says "Opening…".
  const name = nameProp || known || "";
  // The rails stand as they last looked until the walk's own are up (public/rail-paint.js).
  useLayoutEffect(() => {
    paintWalkRails();
  }, []);
  return (
    <div
      data-testid="walkthrough-viewer"
      data-loading="true"
      aria-busy="true"
      aria-label="Loading walkthrough"
      className="viewer-editorial viewer-surfaces flex h-full flex-1 flex-col bg-[var(--bg-canvas)]"
    >
      {/* Survey's opening look (QuietLoading, KAL-850): the 36px toolbar and
          48px side rails stay calm, with no fake page and no pulsing blocks,
          while a thin grey bar over "Opening <name>…" fades in after 300ms. */}
      {phoneFrame ? <PhoneBackBar /> : (
      <div className="flex h-9 shrink-0 items-center gap-3 border-b border-[var(--rule)] bg-[var(--bg-chrome)] px-3">
        <div className="min-w-0 flex-1 truncate text-[13px] font-medium text-[var(--ink)]">
          {name}
          <span className="sr-only"> Loading floor plan…</span>
        </div>
      </div>
      )}

      <div className="relative flex flex-1 min-h-0 overflow-hidden">
        <div
          aria-hidden="true"
          className="flex w-12 shrink-0 flex-col border-r phone:w-9 border-[var(--rule)] bg-[var(--bg-chrome)]"
        />

        <div className="relative flex flex-1 min-w-0 items-center justify-center p-6">
          <QuietLoading
            testId="walkthrough-loading-progress"
            label={openingLabel(name)}
          />
          {previewUrl ? (
            // A direct same-origin image preserves the already-fetched private
            // response across the bootstrap-to-PDF.js handoff.
            <img
              src={previewUrl}
              alt=""
              data-testid="pdf-first-page-preview"
              data-pdf-first-page-preview="true"
              fetchPriority="high"
              decoding="async"
              // On a phone a page sits 14px from each side, in the middle of the
              // free height (MOBILE_PAD_X), so a one-page plan never moves.
              className="absolute inset-6 h-[60vh] w-[calc(100%-3rem)] bg-[var(--bg-canvas)] object-contain phone:inset-3.5 phone:h-[calc(100%-1.75rem)] phone:w-[calc(100%-1.75rem)] phone:bg-transparent"
              onError={(event) => {
                event.currentTarget.hidden = true;
                onPreviewError?.();
              }}
            />
          ) : null}
        </div>
        <div
          aria-hidden="true"
          className="flex w-12 shrink-0 flex-col border-l phone:hidden border-[var(--rule)] bg-[var(--bg-chrome)]"
        />
      </div>
    </div>
  );
}
