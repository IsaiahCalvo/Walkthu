"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import {
  generateReadOnlyShareLinkAction,
  inviteViewerAction,
} from "@/app/actions";
import { isClickOutsideDialog } from "./share-modal-behavior";
import { SHARE_MODAL_CLASS } from "./share-modal-styles";

type Props = {
  walkthroughId: string;
  open: boolean;
  onClose: () => void;
};

type LinkStatus =
  | { kind: "idle" }
  | { kind: "copied"; url: string }
  | { kind: "error"; message: string };

export function ShareModal({ walkthroughId, open, onClose }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [linkBusy, startLinkTransition] = useTransition();
  const [linkStatus, setLinkStatus] = useState<LinkStatus>({ kind: "idle" });

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  function handleCopyLink() {
    startLinkTransition(async () => {
      const result = await generateReadOnlyShareLinkAction({ walkthroughId });
      if (!result.ok) {
        setLinkStatus({ kind: "error", message: result.reason });
        return;
      }
      try {
        await navigator.clipboard.writeText(result.url);
        setLinkStatus({ kind: "copied", url: result.url });
        onClose();
      } catch (e) {
        setLinkStatus({
          kind: "error",
          message: e instanceof Error ? e.message : "Couldn't copy link.",
        });
      }
    });
  }

  return (
    <dialog
      ref={dialogRef}
      data-testid="share-modal"
      onClose={onClose}
      onCancel={(e) => e.preventDefault()}
      onClick={(e) => {
        if (
          e.target === e.currentTarget &&
          isClickOutsideDialog(e.currentTarget.getBoundingClientRect(), e)
        ) {
          onClose();
        }
      }}
      className={SHARE_MODAL_CLASS}
    >
      <div className="flex items-start justify-between gap-3">
        <h2 className="text-[15px] font-semibold">Share walkthrough</h2>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close share dialog"
          className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-elev-1)]"
        >
          ×
        </button>
      </div>

      <section className="mt-5">
        <h3 className="text-[12px] uppercase tracking-[0.5px] text-[var(--text-muted)]">
          Invite by email
        </h3>
        <form
          action={inviteViewerAction}
          className="mt-2 flex items-center gap-2"
        >
          <input type="hidden" name="walkthroughId" value={walkthroughId} />
          <input
            name="inviteeEmail"
            type="email"
            required
            placeholder="name@example.com"
            className="flex-1 rounded-md border border-[var(--border-2)] bg-[var(--bg-canvas)] px-3 py-2 text-[13px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
          />
          <button
            type="submit"
            className="rounded-md bg-[var(--accent)] px-4 py-2 text-[13px] font-semibold text-white"
          >
            Send invite
          </button>
        </form>
      </section>

      <section className="mt-5">
        <h3 className="text-[12px] uppercase tracking-[0.5px] text-[var(--text-muted)]">
          Read-only link
        </h3>
        <button
          type="button"
          onClick={handleCopyLink}
          disabled={linkBusy}
          className="mt-2 rounded-md bg-[var(--accent)] px-4 py-2 text-[13px] font-semibold text-white disabled:opacity-50"
        >
          Copy link
        </button>
        {linkStatus.kind === "copied" ? (
          <p className="mt-2 text-[12px] text-[var(--text-muted)]">
            Link copied to clipboard.
          </p>
        ) : null}
        {linkStatus.kind === "error" ? (
          <p className="mt-2 text-[12px] text-[var(--destructive)]">
            {linkStatus.message}
          </p>
        ) : null}
      </section>
    </dialog>
  );
}
