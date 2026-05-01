"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import {
  createShareLinkAction,
  inviteViewerAction,
  listShareLinksAction,
  revokeShareLinkAction,
  type ShareLinkRecord,
} from "@/app/actions";
import { formatExpiryLabel, type ExpiryPolicy } from "@/lib/share-links";
import { isClickOutsideDialog } from "./share-modal-behavior";
import { SHARE_MODAL_CLASS } from "./share-modal-styles";

type Props = {
  walkthroughId: string;
  open: boolean;
  onClose: () => void;
};

type Section = "invite" | "public-link";
type ExpiryChoice = "7d" | "30d" | "never" | "custom";

export function ShareModal({ walkthroughId, open, onClose }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [section, setSection] = useState<Section>("public-link");
  const [active, setActive] = useState<ShareLinkRecord[]>([]);
  const [revoked, setRevoked] = useState<ShareLinkRecord[]>([]);
  const [showRevoked, setShowRevoked] = useState(false);
  const [expiryChoice, setExpiryChoice] = useState<ExpiryChoice>("7d");
  const [customExpiry, setCustomExpiry] = useState<string>("");
  const [busy, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [copyFeedback, setCopyFeedback] = useState<string | null>(null);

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
      const result = await listShareLinksAction({ walkthroughId });
      if (!result.ok) {
        setError(result.reason);
        return;
      }
      setActive(result.active);
      setRevoked(result.revoked);
      setError(null);
    });
  }, [walkthroughId]);

  // Refresh whenever the modal opens.
  useEffect(() => {
    if (open) refresh();
  }, [open, refresh]);

  function buildPolicy(): ExpiryPolicy | null {
    if (expiryChoice === "7d") return "7d";
    if (expiryChoice === "30d") return "30d";
    if (expiryChoice === "never") return "never";
    if (!customExpiry) return null;
    return { customExpiresAt: customExpiry };
  }

  function handleCreate() {
    setError(null);
    setCopyFeedback(null);
    const policy = buildPolicy();
    if (!policy) {
      setError("Pick a custom expiry date.");
      return;
    }
    startTransition(async () => {
      const result = await createShareLinkAction({
        walkthroughId,
        expiryPolicy: policy,
      });
      if (!result.ok) {
        setError(result.reason);
        return;
      }
      setActive((prev) => [result.link, ...prev]);
      // Auto-copy on create.
      try {
        await navigator.clipboard.writeText(result.link.url);
        setCopyFeedback("Link copied to clipboard.");
      } catch {
        setCopyFeedback("Link created.");
      }
    });
  }

  function handleCopy(url: string) {
    void navigator.clipboard
      .writeText(url)
      .then(() => setCopyFeedback("Link copied to clipboard."))
      .catch(() => setCopyFeedback("Couldn't copy — select and copy manually."));
  }

  function handleRevoke(shareLinkId: string) {
    setError(null);
    startTransition(async () => {
      const result = await revokeShareLinkAction({ shareLinkId });
      if (!result.ok) {
        setError(result.reason);
        return;
      }
      // Move from active → revoked locally.
      setActive((prev) => {
        const found = prev.find((l) => l.id === shareLinkId);
        if (found) {
          setRevoked((r) => [
            { ...found, revokedAt: new Date().toISOString() },
            ...r,
          ]);
        }
        return prev.filter((l) => l.id !== shareLinkId);
      });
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

      {/* Tab strip */}
      <div className="mt-4 flex gap-1 border-b border-[var(--border-1)]">
        {(
          [
            ["public-link", "Public link"],
            ["invite", "Invite by email"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setSection(id)}
            data-active={section === id}
            className={`-mb-px rounded-t-md border border-b-0 px-3 py-1.5 text-[12px] font-medium ${
              section === id
                ? "border-[var(--border-1)] bg-[var(--bg-elev-1)] text-[var(--text-primary)]"
                : "border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {section === "public-link" ? (
        <section className="mt-4 space-y-4">
          <div>
            <h3 className="text-[12px] uppercase tracking-[0.5px] text-[var(--text-muted)]">
              Create new link
            </h3>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <select
                aria-label="Expiry"
                value={expiryChoice}
                onChange={(e) => setExpiryChoice(e.target.value as ExpiryChoice)}
                className="rounded-md border border-[var(--border-2)] bg-[var(--bg-canvas)] px-2 py-1.5 text-[13px] text-[var(--text-primary)]"
              >
                <option value="7d">Expires in 7 days</option>
                <option value="30d">Expires in 30 days</option>
                <option value="never">Never expires</option>
                <option value="custom">Custom date…</option>
              </select>
              {expiryChoice === "custom" ? (
                <input
                  type="date"
                  value={customExpiry}
                  onChange={(e) => setCustomExpiry(e.target.value)}
                  className="rounded-md border border-[var(--border-2)] bg-[var(--bg-canvas)] px-2 py-1.5 text-[13px] text-[var(--text-primary)]"
                />
              ) : null}
              <button
                type="button"
                onClick={handleCreate}
                disabled={busy}
                className="rounded-md bg-[var(--accent)] px-3 py-1.5 text-[13px] font-semibold text-white disabled:opacity-50"
              >
                Create link
              </button>
            </div>
            {copyFeedback ? (
              <p className="mt-2 text-[12px] text-[var(--text-muted)]">
                {copyFeedback}
              </p>
            ) : null}
            {error ? (
              <p className="mt-2 text-[12px] text-[var(--destructive,#dc2626)]">
                {error}
              </p>
            ) : null}
          </div>

          <div>
            <h3 className="text-[12px] uppercase tracking-[0.5px] text-[var(--text-muted)]">
              Active links ({active.length})
            </h3>
            {active.length === 0 ? (
              <p className="mt-2 text-[12px] text-[var(--text-muted)]">
                No active links yet.
              </p>
            ) : (
              <ul className="mt-2 space-y-2">
                {active.map((link) => (
                  <li
                    key={link.id}
                    data-testid="share-link-row"
                    className="rounded-md border border-[var(--border-2)] bg-[var(--bg-elev-1)] p-2 text-[12px]"
                  >
                    <div className="flex items-center gap-2">
                      <input
                        readOnly
                        value={link.url}
                        onFocus={(e) => e.currentTarget.select()}
                        className="flex-1 rounded border border-[var(--border-2)] bg-[var(--bg-canvas)] px-2 py-1 text-[12px] text-[var(--text-primary)]"
                      />
                      <button
                        type="button"
                        onClick={() => handleCopy(link.url)}
                        className="rounded border border-[var(--border-2)] bg-[var(--bg-elev-2)] px-2 py-1 text-[12px] hover:bg-[var(--bg-elev-1)]"
                      >
                        Copy
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRevoke(link.id)}
                        disabled={busy}
                        className="rounded border border-[var(--destructive,#dc2626)] px-2 py-1 text-[12px] text-[var(--destructive,#dc2626)] hover:bg-[var(--destructive,#dc2626)]/10 disabled:opacity-50"
                      >
                        Revoke
                      </button>
                    </div>
                    <div className="mt-1 flex items-center gap-3 text-[var(--text-muted)]">
                      <span>{formatExpiryLabel(link.expiresAt)}</span>
                      <span>· {link.viewCount} view{link.viewCount === 1 ? "" : "s"}</span>
                      {link.lastViewedAt ? (
                        <span>· last viewed {new Date(link.lastViewedAt).toLocaleString()}</span>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {revoked.length > 0 ? (
            <div>
              <button
                type="button"
                onClick={() => setShowRevoked((v) => !v)}
                className="text-[12px] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                {showRevoked ? "Hide" : "Show"} revoked / expired ({revoked.length})
              </button>
              {showRevoked ? (
                <ul className="mt-2 space-y-1 text-[12px] text-[var(--text-muted)]">
                  {revoked.map((link) => (
                    <li
                      key={link.id}
                      className="truncate rounded border border-[var(--border-2)] bg-[var(--bg-canvas)] px-2 py-1 line-through"
                      title={link.url}
                    >
                      {link.url}
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : null}
        </section>
      ) : (
        <section className="mt-4">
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
      )}
    </dialog>
  );
}
