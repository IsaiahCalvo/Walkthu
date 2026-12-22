"use client";

import { useEffect, useRef, useState, useTransition, type RefObject } from "react";
import {
  createShareLinkAction,
  listShareLinksAction,
  revokeShareLinkAction,
  type ShareLinkRecord,
} from "@/app/actions/share-actions";
import { isClickOutsideDialog } from "./share-modal-behavior";
import {
  buildExpiryPolicy,
  moveShareLinkToRevoked,
  type ExpiryChoice,
  type ShareModalSection,
} from "./share-modal-model";
import { withLocalEndOfDay } from "./share-expiry-day";
import { InviteSection } from "./invite-section";
import {
  PublicLinksSection,
  ShareTabStrip,
} from "./share-modal-sections";
import { SHARE_MODAL_CLASS } from "./share-modal-styles";
import { DialogCloseButton } from "../dialog-close-button";
import {
  DIALOG_FOOT,
  DIALOG_HEAD,
  DIALOG_SUB,
  DIALOG_TITLE,
  buttonClass,
} from "../dialog-look";
import { GuestLinksSection } from "./guest-links-section";
import { useWebFeatureOn } from "@/lib/use-web-feature";
import { orUnreachable } from "@/lib/server-reach";
import { useNativeDialogPresence } from "@/components/use-dialog-exit";

type Props = {
  walkthroughId: string;
  open: boolean;
  onClose: () => void;
  /** Takes focus back on close when what opened it is gone (a menu row). */
  returnFocusRef?: RefObject<HTMLElement | null>;
};

export function ShareModal({ walkthroughId, open, onClose, returnFocusRef }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [section, setSection] = useState<ShareModalSection>("public-link");
  const [active, setActive] = useState<ShareLinkRecord[]>([]);
  const [revoked, setRevoked] = useState<ShareLinkRecord[]>([]);
  const [showRevoked, setShowRevoked] = useState(false);
  const [expiryChoice, setExpiryChoice] = useState<ExpiryChoice>("7d");
  const [customExpiry, setCustomExpiry] = useState("");
  const [busy, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [copyFeedback, setCopyFeedback] = useState<string | null>(null);
  const guestLinksOn = useWebFeatureOn("guest-edit-links");

  // showModal, and a close that fades out on the dialog exit time.
  useNativeDialogPresence(dialogRef, open, returnFocusRef);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    void orUnreachable(listShareLinksAction({ walkthroughId })).then((result) => {
      if (cancelled) return;
      if (!result.ok) {
        setError(result.reason);
        return;
      }
      setActive(result.active);
      setRevoked(result.revoked);
      setError(null);
    });
    return () => {
      cancelled = true;
    };
  }, [open, walkthroughId]);

  function handleCreate() {
    setError(null);
    setCopyFeedback(null);
    const policy = withLocalEndOfDay(buildExpiryPolicy(expiryChoice, customExpiry));
    if (!policy) {
      setError("Pick a custom expiry date.");
      return;
    }
    startTransition(async () => {
      const result = await orUnreachable(createShareLinkAction({
        walkthroughId,
        expiryPolicy: policy,
      }));
      if (!result.ok) {
        setError(result.reason);
        return;
      }
      setActive((prev) => [result.link, ...prev]);
      if (result.link.url) {
        try {
          await navigator.clipboard.writeText(result.link.url);
          setCopyFeedback("Link copied to clipboard.");
        } catch {
          setCopyFeedback("Link created.");
        }
      }
    });
  }

  function handleCopy(url: string) {
    void navigator.clipboard
      .writeText(url)
      .then(() => setCopyFeedback("Link copied to clipboard."))
      .catch(() => setCopyFeedback("Couldn't copy - select and copy manually."));
  }

  function handleRevoke(shareLinkId: string) {
    setError(null);
    setCopyFeedback(null);
    startTransition(async () => {
      const result = await orUnreachable(revokeShareLinkAction({ shareLinkId }));
      if (!result.ok) {
        setError(result.reason);
        return;
      }
      const revokedAt = new Date().toISOString();
      setActive((prev) => {
        const next = moveShareLinkToRevoked({
          active: prev,
          revoked,
          shareLinkId,
          revokedAt,
        });
        setRevoked(next.revoked);
        return next.active;
      });
    });
  }

  return (
    <dialog
      ref={dialogRef}
      data-testid="share-modal"
      onClose={onClose}
      // Escape closes it, like every other dialog. The parent unmounts the
      // dialog, so the browser's own close is not needed.
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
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
      <div className={`${DIALOG_HEAD} shrink-0 [&>button]:h-11 [&>button]:w-11`}>
        <div className="min-w-0">
          <h2 className={DIALOG_TITLE}>Share walkthrough</h2>
          <p className={DIALOG_SUB}>
            {guestLinksOn
              ? "Send a view link, invite people by email, or let a guest edit."
              : "Send a view link or invite people by email."}
          </p>
        </div>
        <DialogCloseButton onClick={onClose} label="Close share dialog" touchTarget />
      </div>

      <div className="shrink-0 px-[18px]">
        <ShareTabStrip
          section={section}
          onSectionChange={setSection}
          guestLinksOn={guestLinksOn}
          invitesOn
        />
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-[18px] pb-[18px]">
        {section === "public-link" ? (
          <PublicLinksSection
            active={active}
            revoked={revoked}
            showRevoked={showRevoked}
            expiryChoice={expiryChoice}
            customExpiry={customExpiry}
            busy={busy}
            error={error}
            copyFeedback={copyFeedback}
            onExpiryChoiceChange={setExpiryChoice}
            onCustomExpiryChange={setCustomExpiry}
            onCreate={handleCreate}
            onCopy={handleCopy}
            onRevoke={handleRevoke}
            onToggleRevoked={() => setShowRevoked((value) => !value)}
          />
        ) : section === "guest-edit" && guestLinksOn ? (
          <GuestLinksSection walkthroughId={walkthroughId} open={open} />
        ) : (
          <InviteSection walkthroughId={walkthroughId} open={open} />
        )}
      </div>

      <div className={`${DIALOG_FOOT} shrink-0`}>
        <button type="button" onClick={onClose} className={buttonClass("ghost")}>
          Done
        </button>
      </div>
    </dialog>
  );
}
