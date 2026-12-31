"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Spinner } from "@/components/spinner";
import { FIELD, buttonClass } from "@/components/upload/home/home-control-classes";
import { UNREADABLE_PICTURE } from "@/lib/plan-file-words";
import { useWalkFrame } from "./phone-walk-frame";
import type { FloorOpenFailure } from "./survey-engine/use-sheet-document";

export type FailedPdf = { floorId: string; name: string; why: FloorOpenFailure; picture?: boolean };

// Survey's two buttons on this card: 13px words, 10px and 18px of room.
const PRIMARY =
  "cursor-pointer rounded-md border border-transparent bg-[var(--accent)] px-[18px] py-[9px] text-[13px] font-semibold text-[var(--on-accent)] transition-colors duration-[var(--motion-state)] hover:bg-[var(--accent-hover)] active:bg-[var(--accent-pressed)] active:duration-0 disabled:cursor-not-allowed disabled:bg-[var(--bg-elev-2)] disabled:text-[var(--text-muted)] phone:min-h-11";
const SECOND =
  "cursor-pointer rounded-md border border-[var(--edge)] px-[18px] py-[9px] text-[13px] font-medium text-[var(--text-secondary)] transition-shadow duration-[var(--motion-state)] hover:shadow-[inset_0_0_0_100px_var(--state-hover)] active:shadow-[inset_0_0_0_100px_var(--state-pressed)] active:duration-0 phone:min-h-11";

function words({ why, picture }: FailedPdf): string {
  switch (why) {
    case "locked":
    case "wrong-password":
      return "Type its password to open it. The file keeps its password.";
    case "offline":
      return "This document isn’t kept on this device, so it needs a connection to open. It opens by itself when you’re back online.";
    // Survey's utils/pdfServerTrouble.js.
    case "unreached":
      return "We can’t reach the server. Check your connection and try again.";
    case "server":
      return "The problem is on our side, not yours. Try again in a minute.";
    case "blocked":
      return "The file didn’t come through. Your network may be blocking it. Try again, or use another connection.";
    case "missing":
      return "Walkthru can’t find this file. It may have been deleted, or you may no longer have access to it.";
    default:
      if (picture) return UNREADABLE_PICTURE;
      return "Walkthru can’t read that PDF. It may be damaged. Open it in a PDF viewer, save it again, and try that copy.";
  }
}

/**
 * A PDF or a picture that did not open: Survey's card, words and two buttons (its
 * PDFViewer.jsx pdfLoadError), with a box for the password of a locked file
 * (its LockedPdfForm.jsx): a wrong one stays typed under a red line.
 * When other files of the walk did open, it stands in the corner instead, so
 * the pages that work can still be used.
 */
export function PdfOpenFailure({
  walkthroughId,
  failed,
  corner,
  busy = false,
  onRetry,
}: {
  walkthroughId: string;
  failed: FailedPdf;
  corner: boolean;
  /** The typed password is being tried. */
  busy?: boolean;
  onRetry: (floorId: string, password?: string) => void;
}) {
  const [password, setPassword] = useState("");
  const frame = useWalkFrame();
  const textId = useId();
  const locked = failed.why === "locked" || failed.why === "wrong-password";
  const offline = failed.why === "offline";
  // Typing again takes the red line away.
  const [retyped, setRetyped] = useState(false);
  const wrong = failed.why === "wrong-password" && !retyped && !busy;
  const boxRef = useRef<HTMLInputElement | null>(null);
  useEffect(() => {
    if (!corner) boxRef.current?.focus({ preventScroll: true });
  }, [corner]);
  const back = (look: string) =>
    !corner && frame && !frame.noHome ? (
      <button type="button" onClick={() => (frame.onCloseWalk ? frame.onCloseWalk(walkthroughId) : frame.onBack())} className={look}>
        Back to documents
      </button>
    ) : null;
  return (
    <div
      data-testid="pdf-open-failure"
      data-corner={corner ? "" : undefined}
      className={
        corner
          ? "absolute right-3 top-12 z-50 w-[320px] max-w-[calc(100%-24px)]"
          : // In the middle, but clear of the pinned tools at the foot; a screen
            // too short for the card (a phone held sideways) scrolls.
            "absolute inset-0 z-50 grid grid-rows-[minmax(12px,1fr)_auto_minmax(24px,1fr)] justify-items-center overflow-y-auto bg-[var(--bg-canvas-deep)] px-6 phone:grid-rows-[minmax(12px,1fr)_auto_minmax(68px,1fr)]"
      }
    >
      <form
        role={locked ? undefined : "alert"}
        onSubmit={(event) => {
          event.preventDefault();
          if (locked && (busy || !password)) return;
          setRetyped(false);
          onRetry(failed.floorId, locked ? password : undefined);
        }}
        className={`${corner ? "" : "row-start-2"} ${locked || corner ? "w-full" : ""} max-w-[480px] rounded-[8px] border border-[var(--border-1)] bg-[var(--bg-elev-1)] text-center shadow-[var(--shadow-float)] ${
          corner ? "p-4" : "p-8 phone:p-5"
        }`}
      >
        {corner ? null : (
          <svg aria-hidden="true" viewBox="0 0 24 24" width={48} height={48} fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" className="mx-auto mb-4 text-[var(--text-secondary)] [@media(max-height:480px)]:hidden">
            <path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z" />
            <path d="M14 2v5h5" />
          </svg>
        )}
        <h2 className={`font-medium text-[var(--text-secondary)] ${corner ? "text-[14px]" : "text-[18px]"}`}>
          {offline ? "You’re offline" : locked ? "This PDF is locked" : failed.picture ? "Couldn’t open this picture" : "Couldn’t open this PDF"}
        </h2>
        <p className="mt-2 break-words text-[13px] text-[var(--text-muted)]">{failed.name}</p>
        <p id={textId} className="mt-2 text-[13px] leading-[1.5] text-[var(--text-muted)]">{words(failed)}</p>
        {locked ? (
          <>
            <input
              ref={boxRef}
              type="password"
              // This is the file's password, not the person's own.
              autoComplete="off"
              aria-label="Password for this PDF"
              aria-describedby={textId}
              aria-invalid={wrong || undefined}
              placeholder="Password"
              value={password}
              onChange={(event) => {
                setPassword(event.target.value);
                setRetyped(true);
              }}
              className={`${FIELD} mx-auto ${corner ? "mt-3" : "mt-6"} block h-8 w-full max-w-[280px] rounded-[6px] bg-[var(--bg-canvas-deep)] px-2.5 text-[13px] text-[var(--ink)] phone:h-11 phone:text-[16px]`}
            />
            <p role="alert" className="mb-3 mt-2 min-h-[18px] text-[12px] leading-[18px] text-[var(--danger-text)]">
              {wrong ? "That password isn’t right. Check it and try again." : ""}
            </p>
          </>
        ) : null}
        <div className={`${corner ? "mt-3" : locked ? "" : "mt-6"} flex flex-wrap justify-center gap-3`}>
          {locked ? (
            <>
              {back(buttonClass("ghost"))}
              <button type="submit" disabled={busy || !password} className={buttonClass("primary")}>
                {busy ? (
                  <>
                    <Spinner size={12} color="currentColor" />
                    Opening…
                  </>
                ) : (
                  "Open"
                )}
              </button>
            </>
          ) : (
            <>
              <button type="submit" className={PRIMARY}>
                Try again
              </button>
              {back(SECOND)}
            </>
          )}
        </div>
      </form>
    </div>
  );
}
