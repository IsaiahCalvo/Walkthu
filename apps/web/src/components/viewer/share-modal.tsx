"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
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
import {
  InviteSection,
  PublicLinksSection,
  ShareTabStrip,
} from "./share-modal-sections";
import { SHARE_MODAL_CLASS } from "./share-modal-styles";
import { GuestLinksSection } from "./guest-links-section";
import { useWebFeatureOn } from "@/lib/use-web-feature";
import { orUnreachable } from "@/lib/server-reach";

type Props = {
  walkthroughId: string;
  open: boolean;
  onClose: () => void;
};

export function ShareModal({ walkthroughId, open, onClose }: Props) {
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

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  const refresh = useCallback(() => {
    startTransition(async () => {
      const result = await orUnreachable(listShareLinksAction({ walkthroughId }));
      if (!result.ok) {
        setError(result.reason);
        return;
      }
      setActive(result.active);
      setRevoked(result.revoked);
      setError(null);
    });
  }, [walkthroughId]);

  useEffect(() => {
    if (open) refresh();
  }, [open, refresh]);

  function handleCreate() {
    setError(null);
    setCopyFeedback(null);
    const policy = buildExpiryPolicy(expiryChoice, customExpiry);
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
      <div className="flex items-start justify-between gap-3">
        <h2 className="text-[15px] font-medium">Share walkthrough</h2>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close share dialog"
          className="rounded-[2px] px-1 text-[18px] leading-none text-[var(--ink-muted)] hover:bg-[var(--state-hover)] hover:text-[var(--ink)] active:bg-[var(--state-pressed)] active:transition-none"
        >
          ×
        </button>
      </div>

      <ShareTabStrip
        section={section}
        onSectionChange={setSection}
        guestLinksOn={guestLinksOn}
      />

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
        <InviteSection walkthroughId={walkthroughId} />
      )}
    </dialog>
  );
}
