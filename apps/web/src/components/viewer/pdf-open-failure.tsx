"use client";

import { useId, useState } from "react";
import { FIELD } from "@/components/upload/home/home-control-classes";
import { useWalkFrame } from "./phone-walk-frame";
import type { FloorOpenFailure } from "./survey-engine/use-sheet-document";

export type FailedPdf = { floorId: string; name: string; why: FloorOpenFailure };

// Survey's two buttons on this card: 13px words, 10px and 18px of room.
const PRIMARY =
  "cursor-pointer rounded-md border border-transparent bg-[var(--accent)] px-[18px] py-[9px] text-[13px] font-semibold text-[var(--on-accent)] transition-colors duration-[var(--motion-state)] hover:bg-[var(--accent-hover)] active:bg-[var(--accent-pressed)] active:duration-0 disabled:cursor-not-allowed disabled:bg-[var(--bg-elev-2)] disabled:text-[var(--text-muted)] phone:min-h-11";
const SECOND =
  "cursor-pointer rounded-md border border-[var(--edge)] px-[18px] py-[9px] text-[13px] font-medium text-[var(--text-secondary)] transition-shadow duration-[var(--motion-state)] hover:shadow-[inset_0_0_0_100px_var(--state-hover)] active:shadow-[inset_0_0_0_100px_var(--state-pressed)] active:duration-0 phone:min-h-11";

function words(why: FloorOpenFailure): string {
  switch (why) {
    case "locked":
      return "This PDF is locked with a password. Type the password to open it.";
    case "wrong-password":
      return "That password didn’t open this PDF. Check it and try again.";
    case "offline":
      return "This document isn’t kept on this device, so it needs a connection to open. Try again when you’re back online.";
    case "missing":
      return "Walkthru can’t find this file. It may have been deleted, or you may no longer have access to it.";
    default:
      return "The file couldn’t be parsed. It may be corrupted or not a valid PDF.";
  }
}

/**
 * A PDF that did not open: Survey's card, words and two buttons (its
 * PDFViewer.jsx pdfLoadError), with a box for the password of a locked file.
 * When other files of the walk did open, it stands in the corner instead, so
 * the pages that work can still be used.
 */
export function PdfOpenFailure({
  walkthroughId,
  failed,
  corner,
  onRetry,
}: {
  walkthroughId: string;
  failed: FailedPdf;
  corner: boolean;
  onRetry: (floorId: string, password?: string) => void;
}) {
  const [password, setPassword] = useState("");
  const frame = useWalkFrame();
  const textId = useId();
  const locked = failed.why === "locked" || failed.why === "wrong-password";
  const offline = failed.why === "offline";
  return (
    <div
      data-testid="pdf-open-failure"
      data-corner={corner ? "" : undefined}
      className={
        corner
          ? "absolute right-3 top-12 z-50 w-[320px] max-w-[calc(100%-24px)]"
          : "absolute inset-0 z-50 flex items-center justify-center overflow-y-auto bg-[var(--bg-canvas)] p-6"
      }
    >
      <form
        role="alert"
        onSubmit={(event) => {
          event.preventDefault();
          if (locked && !password) return;
          onRetry(failed.floorId, locked ? password : undefined);
        }}
        className={`w-full max-w-[480px] rounded-[8px] border border-[var(--border-1)] bg-[var(--bg-canvas-deep)] text-center shadow-[var(--shadow-float)] ${
          corner ? "p-4" : "p-8 phone:p-5"
        }`}
      >
        {corner ? null : (
          <svg aria-hidden="true" viewBox="0 0 24 24" width={48} height={48} fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" className="mx-auto mb-4 text-[var(--text-secondary)]">
            <path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z" />
            <path d="M14 2v5h5" />
          </svg>
        )}
        <h2 className={`font-medium text-[var(--text-secondary)] ${corner ? "text-[14px]" : "text-[18px]"}`}>
          {offline ? "You’re offline" : "Couldn’t open this PDF"}
        </h2>
        <p className="mt-2 break-words text-[13px] text-[var(--text-muted)]">{failed.name}</p>
        <p id={textId} className="mt-2 text-[13px] leading-[1.5] text-[var(--text-muted)]">{words(failed.why)}</p>
        {locked ? (
          <input
            type="password"
            // This is the file's password, not the person's own.
            autoComplete="off"
            aria-label="PDF password"
            aria-describedby={textId}
            aria-invalid={failed.why === "wrong-password" || undefined}
            placeholder="Password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            className={`${FIELD} mx-auto mt-4 block h-9 w-full max-w-[280px] rounded-md bg-[var(--bg-canvas)] px-2.5 text-[13px] text-[var(--ink)] phone:h-11 phone:text-[16px]`}
          />
        ) : null}
        <div className={`${corner ? "mt-3" : locked ? "mt-4" : "mt-6"} flex flex-wrap justify-center gap-3`}>
          <button type="submit" disabled={locked && !password} className={PRIMARY}>
            {locked ? "Open" : "Try again"}
          </button>
          {!corner && frame ? (
            <button type="button" onClick={() => (frame.onCloseWalk ? frame.onCloseWalk(walkthroughId) : frame.onBack())} className={SECOND}>
              Back to documents
            </button>
          ) : null}
        </div>
      </form>
    </div>
  );
}
