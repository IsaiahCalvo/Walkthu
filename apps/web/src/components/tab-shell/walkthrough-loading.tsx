import { createContext, useContext, useLayoutEffect, useState } from "react";
import { openingLabel, QuietLoading } from "@/components/skeleton/quiet-loading";
import { paintWalkRails } from "@/lib/painted-rails";
import { PhoneBackBar, usePhoneWalkFrame } from "@/components/viewer/phone-walk-frame";
import type { PageBox } from "./opening-picture";

/** The walk that is opening, for the loading steps that are not told its name. */
const OpeningNameContext = createContext<string | undefined>(undefined);
export const OpeningNameProvider = OpeningNameContext.Provider;

export function WalkthroughLoading({
  name: nameProp,
  previewUrl,
  pageBox,
  onPreviewError,
}: {
  name?: string;
  previewUrl?: string;
  /** Where the page itself stands, once it is laid out behind this frame. */
  pageBox?: PageBox | null;
  onPreviewError?: () => void;
}) {
  const phoneFrame = usePhoneWalkFrame();
  const [shape, setShape] = useState(0);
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

      <div data-opening-frame className="relative flex flex-1 min-h-0 overflow-hidden">
        <div
          aria-hidden="true"
          className="relative z-[1] flex w-12 shrink-0 flex-col border-r phone:w-9 border-[var(--rule)] bg-[var(--bg-chrome)]"
        />

        <div className="relative flex flex-1 min-w-0 items-center justify-center p-6">
          <QuietLoading
            testId="walkthrough-loading-progress"
            label={openingLabel(name)}
          />
        </div>
        <div
          aria-hidden="true"
          className="relative z-[1] flex w-12 shrink-0 flex-col border-l phone:hidden border-[var(--rule)] bg-[var(--bg-chrome)]"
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
            className={`absolute object-contain ${pageBox ? "" : PAGE_ROOM}`}
            style={
              pageBox
                ? { ...pageBox, maxWidth: "none", visibility: sameShape(shape, pageBox) ? undefined : "hidden" }
                : ({
                    "--page-gap": isLetterShape(shape) ? "2.5%" : "0.9%",
                    // Its size hangs on its shape, known once it has loaded.
                    visibility: shape ? undefined : "hidden",
                  } as React.CSSProperties)
            }
            onLoad={({ currentTarget: { naturalWidth, naturalHeight } }) =>
              setShape(naturalHeight ? naturalWidth / naturalHeight : 0)}
            onError={(event) => {
              event.currentTarget.hidden = true;
              onPreviewError?.();
            }}
          />
        ) : null}
      </div>
      {/* The bottom bar's own room, so the words, the picture and the rail
          stand where they will once the bar is up. */}
      {phoneFrame ? <div aria-hidden="true" data-testid="phone-opening-bar" className="phone-opening-bar" /> : null}
    </div>
  );
}

/**
 * The room a fitted page has: between the rails, under the row kept for a
 * tool's settings, 20px from the sides (PdfjsViewerContainer's PAD). On a phone
 * a page sits 14px from the 36px rail and from the edge, in the middle of the
 * free height (MOBILE_PAD_X). So the picture stands where the page will.
 */
const PAGE_ROOM =
  "left-[68px] top-[calc(var(--kv-size-tool-bar)+var(--page-gap))] h-[calc(100%-var(--kv-size-tool-bar)-2*var(--page-gap))] w-[calc(100%-136px)] phone:left-[50px] phone:top-3.5 phone:h-[calc(100%-1.75rem)] phone:w-[calc(100%-4rem)]";

/**
 * The engine keeps 16pt over and under a page: 2.5% of the height for a Letter
 * or A4 page, under 1% for a drawing sheet. The picture only knows its shape.
 */
function isLetterShape(shape: number) {
  const long = shape < 1 ? 1 / shape : shape;
  return Math.abs(long - 11 / 8.5) < 0.01 || Math.abs(long - Math.SQRT2) < 0.01;
}

/** A page of another shape is another page, or this one turned: never stretched over it. */
function sameShape(shape: number, box: PageBox) {
  return !shape || Math.abs(box.width / box.height / shape - 1) < 0.02;
}
