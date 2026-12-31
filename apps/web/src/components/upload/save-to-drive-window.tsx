"use client";

import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { DialogCloseButton } from "@/components/dialog-close-button";
import { DIALOG_BODY, DIALOG_CARD, DIALOG_FOOT, DIALOG_HEAD, DIALOG_INPUT, DIALOG_TITLE, buttonClass } from "@/components/dialog-look";
import { DialogScrim } from "@/components/dialog-presence";
import { failureWords } from "@/vendor/survey-home/failureWords.js";
import { mountSaveToDrive, type SaveProblem, type SaveToDriveOptions } from "@/vendor/survey-home/saveToDrive.js";

/** A refusal in the shared window's own words: connect again, or the folder has gone. */
export function driveProblem(message: string, code?: string): SaveProblem {
  const problem: SaveProblem = new Error(message);
  if (code === "reconnect" || code === "not_connected") problem.kind = "connect";
  else if (code === "gone") problem.kind = "gone";
  else if (code === "taken") problem.kind = "taken";
  return problem;
}

export type SaveToDriveAsk<Id, Made> = Omit<SaveToDriveOptions<Id, Made>, "classes" | "close" | "connectHelp" | "onBusy" | "words">;

/**
 * Save to OneDrive and Save to Google Drive (KAL-1073): the one small window
 * all three apps share (saveToDrive.js), in Walkthru's dialog. `ask` is read
 * once, when it opens.
 */
export function SaveToDriveWindow<Id, Made>({ heading, logo, ask, help, onClose }: {
  heading: string;
  logo?: ReactNode;
  ask: SaveToDriveAsk<Id, Made>;
  /** Under the fields while not connected. `done` says the sign-in finished here. */
  help?: (done: () => void) => ReactNode;
  onClose: () => void;
}) {
  const latest = useRef({ ask, onClose });
  useLayoutEffect(() => {
    latest.current = { ask, onClose };
  });
  const body = useRef<HTMLDivElement>(null);
  const foot = useRef<HTMLDivElement>(null);
  const view = useRef<ReturnType<typeof mountSaveToDrive> | null>(null);
  const [helpHost, setHelpHost] = useState<HTMLElement | null>(null);
  const [busy, setBusy] = useState(false);

  useLayoutEffect(() => {
    const mounted = mountSaveToDrive<Id, Made>({ body: body.current!, foot: foot.current! }, {
      ...latest.current.ask,
      make: (type, how) => latest.current.ask.make(type, how),
      save: (file, to) => latest.current.ask.save(file, to),
      saved: (saved) => {
        latest.current.ask.saved(saved);
        latest.current.onClose();
      },
      connectHelp: (host) => {
        setHelpHost(host);
        return () => setHelpHost(null);
      },
      close: () => latest.current.onClose(),
      words: (error, fallback) => failureWords(fallback, error),
      onBusy: setBusy,
      classes: { button: buttonClass("ghost"), primary: buttonClass("primary"), field: DIALOG_INPUT },
    });
    view.current = mounted;
    return () => {
      view.current = null;
      mounted.destroy();
    };
  }, []);

  return createPortal(
    <DialogScrim
      onClose={onClose}
      busy={busy}
      data-share-menu-dialog=""
      className="z-[1000]"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) onClose();
      }}
    >
      <div role="dialog" aria-modal="true" aria-label={heading} data-save-to-drive="" data-own-glide=""
        className={`${DIALOG_CARD} flex max-h-[calc(100dvh-32px)] max-w-[420px] flex-col`}>
        <div className={`${DIALOG_HEAD} shrink-0`}>
          <p className={`${DIALOG_TITLE} save-drive-title min-w-0`}>{logo}{heading}</p>
          <DialogCloseButton onClick={onClose} disabled={busy} touchTarget />
        </div>
        <div ref={body} className={`${DIALOG_BODY} min-h-0 overflow-y-auto`} />
        <div ref={foot} className={`${DIALOG_FOOT} shrink-0`} />
        {help && helpHost ? createPortal(help(() => view.current?.connected()), helpHost) : null}
      </div>
    </DialogScrim>,
    document.body,
  );
}
