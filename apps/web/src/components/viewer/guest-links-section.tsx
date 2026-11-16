"use client";

// Share > Guest edit (Nightly, flag "guest-edit-links"). A manager makes a
// link that lets someone with no seat open this one walkthrough and change
// it like a team member until the link ends. The secret is shown once, right
// after the link is made; later only its ending, use count and guests show.

import { useCallback, useEffect, useState, useTransition } from "react";
import {
  createGuestEditLinkAction,
  listGuestEditLinksAction,
  revokeGuestEditLinkAction,
} from "@/app/actions/guest-link-actions";
import {
  GUEST_LINK_EXPIRY_CHOICES,
  guestLinkUrl,
  isGuestLinkLive,
  type GuestEditLinkRecord,
  type GuestLinkExpiry,
} from "@/lib/guest-links";
import { formatExpiryLabel } from "@/lib/share-links";

const FIELD =
  "rounded-[2px] border border-[var(--rule,#2c2c2f)] bg-[var(--paper-deep,#131315)] px-2 py-1.5 text-[13px] text-[var(--ink,#e8e7e2)] outline-none";
const HEADING =
  "font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--ink-quiet,#5c5c5a)]";

export function GuestLinksSection({ walkthroughId, open }: { walkthroughId: string; open: boolean }) {
  const [links, setLinks] = useState<GuestEditLinkRecord[]>([]);
  const [expiresIn, setExpiresIn] = useState<GuestLinkExpiry>("1 week");
  const [fresh, setFresh] = useState<{ id: string; url: string } | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, startTransition] = useTransition();

  const refresh = useCallback(() => {
    startTransition(async () => {
      const result = await listGuestEditLinksAction({ walkthroughId });
      if (!result.ok) {
        setError(result.reason);
        return;
      }
      setLinks(result.links);
      setError(null);
    });
  }, [walkthroughId]);

  useEffect(() => {
    if (open) refresh();
  }, [open, refresh]);

  function copy(url: string) {
    void navigator.clipboard
      .writeText(url)
      .then(() => setNote("Link copied."))
      .catch(() => setNote("Couldn't copy. Select the link and copy it."));
  }

  function create() {
    setError(null);
    setNote(null);
    startTransition(async () => {
      const result = await createGuestEditLinkAction({ walkthroughId, expiresIn });
      if (!result.ok) {
        setError(result.reason);
        return;
      }
      const url = guestLinkUrl(window.location.origin, result.token);
      setFresh({ id: result.link.id, url });
      setLinks((prev) => [result.link, ...prev]);
      copy(url);
    });
  }

  function revoke(linkId: string) {
    setError(null);
    startTransition(async () => {
      const result = await revokeGuestEditLinkAction({ linkId });
      if (!result.ok) {
        setError(result.reason);
        return;
      }
      const revokedAt = new Date().toISOString();
      setLinks((prev) => prev.map((link) => (link.id === linkId ? { ...link, revokedAt } : link)));
      setFresh((prev) => (prev?.id === linkId ? null : prev));
    });
  }

  const live = links.filter((link) => isGuestLinkLive(link));
  const ended = links.length - live.length;

  return (
    <section className="mt-4 space-y-4" data-testid="guest-links-section">
      <div>
        <h3 className={HEADING}>New guest edit link</h3>
        <p className="mt-1 text-[12px] leading-5 text-[var(--ink-muted,#8c8c8a)]">
          Anyone with the link types a name and can change this walkthrough like a team member:
          nodes, pages, marks, photos and recordings. Their files count against your storage.
        </p>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <select
            aria-label="Link works for"
            value={expiresIn}
            onChange={(e) => setExpiresIn(e.target.value as GuestLinkExpiry)}
            className={FIELD}
          >
            {GUEST_LINK_EXPIRY_CHOICES.map((choice) => (
              <option key={choice} value={choice}>
                Works for {choice}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={create}
            disabled={busy}
            className="rounded-[2px] border border-[var(--accent,#e07a5e)] bg-[var(--accent,#e07a5e)] px-3 py-1.5 text-[13px] font-medium text-white disabled:opacity-50"
          >
            Make link
          </button>
        </div>
        {fresh ? (
          <div className="mt-2 flex items-center gap-2" data-testid="guest-link-fresh">
            <input
              readOnly
              aria-label="New guest link"
              value={fresh.url}
              onFocus={(e) => e.currentTarget.select()}
              className={`flex-1 ${FIELD} text-[12px]`}
            />
            <button type="button" onClick={() => copy(fresh.url)} className={`${FIELD} text-[12px]`}>
              Copy
            </button>
          </div>
        ) : null}
        {fresh ? (
          <p className="mt-1 text-[12px] text-[var(--ink-muted,#8c8c8a)]">
            Copy it now: the link is shown only once.
          </p>
        ) : null}
        {note ? <p className="mt-1 text-[12px] text-[var(--ink-muted,#8c8c8a)]">{note}</p> : null}
        {error ? (
          <p className="mt-1 text-[12px] text-[var(--accent,#e07a5e)]" role="alert">
            {error}
          </p>
        ) : null}
      </div>

      <div>
        <h3 className={HEADING}>Live guest links ({live.length})</h3>
        {live.length === 0 ? (
          <p className="mt-2 text-[12px] text-[var(--ink-muted,#8c8c8a)]">No live guest links.</p>
        ) : (
          <ul className="mt-2 space-y-2">
            {live.map((link) => (
              <li
                key={link.id}
                data-testid="guest-link-row"
                className="flex items-center gap-2 rounded-[2px] border border-[var(--rule,#2c2c2f)] bg-[var(--paper-deep,#131315)] p-2 text-[12px]"
              >
                <div className="min-w-0 flex-1 text-[var(--ink-muted,#8c8c8a)]">
                  <div className="text-[var(--ink,#e8e7e2)]">{formatExpiryLabel(link.expiresAt)}</div>
                  <div className="truncate">
                    {link.guests.length === 0
                      ? "No one has used it yet"
                      : `Guests: ${link.guests.join(", ")}`}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => revoke(link.id)}
                  disabled={busy}
                  className="rounded-[2px] border border-[var(--accent,#e07a5e)] px-2 py-1 text-[12px] text-[var(--accent,#e07a5e)] disabled:opacity-50"
                >
                  Turn off
                </button>
              </li>
            ))}
          </ul>
        )}
        {ended > 0 ? (
          <p className="mt-2 text-[12px] text-[var(--ink-quiet,#5c5c5a)]">
            {ended} ended or turned off.
          </p>
        ) : null}
      </div>
    </section>
  );
}
