"use client";

// The "Guest links" part of Document access, as Survey's GuestLinksSection:
// pick what a guest may do and how long, make the link (copied at once; it
// shows only this one time), see who came in, and turn a link off. A guest
// needs no seat. Editing needs the flag "guest-edit-links".

import { useCallback, useEffect, useRef, useState } from "react";
import { listGuestEditLinksAction, revokeGuestEditLinkAction } from "@/app/actions/guest-link-actions";
import { listShareLinksAction, revokeShareLinkAction } from "@/app/actions/share-actions";
import { ValueSelect } from "@/components/ui/value-select";
import { isGuestLinkLive, type GuestLinkExpiry } from "@/lib/guest-links";
import { useGuestNeedsAccount } from "@/lib/guest-sign-in";
import { LINK_PASSWORD_MAX, LINK_PASSWORD_MIN, typedLinkPassword } from "@/lib/link-password";
import { orUnreachable, refusalWords } from "@/lib/server-reach";
import { LoadFailed } from "./load-failed";
import { useWebFeatureOn } from "@/lib/use-web-feature";
import { useDefaultLinkExpiry } from "./use-default-link-expiry";
import { DIALOG_INPUT, buttonClass } from "../dialog-look";
import { makeShareLink } from "./make-share-link";
import {
  clampLinkExpiry,
  editLinkRow,
  linkEnds,
  linkExpiryChoices,
  viewLinkRow,
  type LinkRole,
  type LiveLink,
} from "./share-link-kinds";

const VIEW_OPTION = { value: "viewer", label: "Can view" } as const;
const EDIT_OPTION = { value: "editor", label: "Can edit" } as const;

export function GuestLinksSection({
  walkthroughId,
  onLiveCount,
}: {
  walkthroughId: string;
  /** The dialog's foot counts these. */
  onLiveCount?: (count: number | null) => void;
}) {
  const editOn = useWebFeatureOn("guest-edit-links");
  const needsAccount = useGuestNeedsAccount(editOn);
  const [links, setLinks] = useState<LiveLink[]>([]);
  const [role, setRole] = useState<LinkRole>("viewer");
  // Until a time is picked here, a link starts from the one in Settings.
  const settingsExpiry = useDefaultLinkExpiry();
  const [picked, setPicked] = useState<GuestLinkExpiry | null>(null);
  const expiresIn = clampLinkExpiry(role, picked ?? settingsExpiry);
  // An optional password the guest types after opening the link, as Survey's.
  const [password, setPassword] = useState("");
  const [made, setMade] = useState<{ id: string; url: string; copied: boolean; hasPassword: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loadFailed, setLoadFailed] = useState<string | null>(null);
  const [round, setRound] = useState(0);
  // The new link shows once, so it never lands out of sight below the fold.
  const madeRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (made?.id) madeRef.current?.scrollIntoView?.({ block: "nearest" });
  }, [made?.id]);

  const load = useCallback(async () => {
    const [view, edit] = await Promise.all([
      orUnreachable(listShareLinksAction({ walkthroughId })),
      editOn ? orUnreachable(listGuestEditLinksAction({ walkthroughId })) : null,
    ]);
    const refused = !view.ok ? view : edit && !edit.ok ? edit : null;
    const failed = refused && refusalWords("Could not load the guest links", refused);
    const rows = [
      ...(view.ok ? view.active.map(viewLinkRow) : []),
      ...(edit?.ok ? edit.links.filter((link) => isGuestLinkLive(link)).map(editLinkRow) : []),
    ].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
    return { rows, failed };
  }, [walkthroughId, editOn]);

  useEffect(() => {
    let gone = false;
    void load().then(({ rows, failed }) => {
      if (gone) return;
      setLinks(rows);
      setLoadFailed(failed);
    });
    return () => {
      gone = true;
    };
  }, [load, round]);

  // None when they did not load: the foot of the window then leaves them out.
  const count = loadFailed ? null : links.length;
  useEffect(() => onLiveCount?.(count), [onLiveCount, count]);

  async function make() {
    const lock = typedLinkPassword(password);
    if (lock && lock.length < LINK_PASSWORD_MIN) {
      setError(`Use a password of at least ${LINK_PASSWORD_MIN} characters, or leave it empty.`);
      return;
    }
    setBusy(true);
    setError(null);
    const result = await makeShareLink({ walkthroughId, role, expiresIn, password: lock });
    setBusy(false);
    if (!result.ok) {
      setError(refusalWords("Could not make the guest link", result));
      return;
    }
    setPassword("");
    setMade({ id: result.link.id, url: result.url, copied: result.copied, hasPassword: Boolean(lock) });
    setLinks((prev) => [result.link, ...prev]);
  }

  async function turnOff(link: LiveLink) {
    setBusy(true);
    setError(null);
    const result = await orUnreachable(
      link.role === "editor"
        ? revokeGuestEditLinkAction({ linkId: link.id })
        : revokeShareLinkAction({ shareLinkId: link.id }),
    );
    setBusy(false);
    if (!result.ok) {
      setError(refusalWords("Could not turn the link off", result));
      return;
    }
    setMade((now) => (now?.id === link.id ? null : now));
    setLinks((prev) => prev.filter((row) => row.id !== link.id));
  }

  const field = `${DIALOG_INPUT} h-[30px]! px-2! text-[12px]! phone:text-[16px]!`;
  return (
    <section
      aria-label="Guest links"
      data-testid="guest-links-section"
      className="mx-1.5 mb-1 mt-2 grid gap-2.5 border-t border-dashed border-[var(--rule)] px-1 py-3"
    >
      <div className="grid gap-0.5">
        <span className="text-[13px] font-semibold text-[var(--ink)]">Guest links</span>
        <span className="text-[12px] text-[var(--ink-muted)]">
          {role === "viewer"
            ? "No account needed. Guests see this document only and cannot change it."
            : needsAccount
              ? "Guests sign in first, then can change this document only. Their files count against your storage."
              : "No account needed. Guests can change this document only. Their files count against your storage."}
        </span>
      </div>
      {/* On a phone the keyboard leaves Make link in sight, not only the password. */}
      <div data-keyboard-reveal-target="" className="grid grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)_auto] items-center gap-2 max-[599px]:phone:grid-cols-1">
        <ValueSelect
          size="sm"
          label="Guests"
          value={role}
          options={editOn ? [VIEW_OPTION, EDIT_OPTION] : [VIEW_OPTION]}
          onChange={(next: LinkRole) => setRole(next)}
        />
        <ValueSelect
          size="sm"
          label="Link works"
          value={expiresIn}
          options={linkExpiryChoices(role).map((choice) => ({ value: choice, label: `For ${choice}` }))}
          onChange={(next: GuestLinkExpiry) => setPicked(next)}
        />
        <input
          type="password"
          aria-label="Password for the link (optional)"
          placeholder="Password (optional)"
          autoComplete="new-password"
          maxLength={LINK_PASSWORD_MAX}
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          className={field}
        />
        <button type="button" onClick={() => void make()} disabled={busy} data-tone="accent" className={buttonClass("primary")}>
          Make link
        </button>
      </div>
      {made ? (
        <div ref={madeRef} role="status" data-testid="guest-link-fresh" className="grid gap-1 text-[12px] text-[var(--ink-soft)]">
          <input readOnly aria-label="Guest link" value={made.url} onFocus={(event) => event.currentTarget.select()} className={field} />
          <span>{made.copied ? "Copied. This is the only time it shows." : "Copy it now: this is the only time it shows."}{made.hasPassword ? " Send the password separately." : ""}</span>
        </div>
      ) : null}
      {error ? <p role="alert" className="text-[12px] text-[var(--danger-text)]">{error}</p> : null}
      {loadFailed ? <div className="-mx-3"><LoadFailed words={loadFailed} onRetry={() => { setLoadFailed(null); setRound((now) => now + 1); }} /></div> : null}
      {links.length ? (
        <ul className="grid gap-1 max-[599px]:phone:gap-4">
          {links.map((link) => (
            <li
              key={link.id}
              data-testid="guest-link-row"
              className="grid min-h-[34px] grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)_auto] items-center gap-2.5 text-[12px] max-[599px]:phone:grid-cols-[minmax(0,1fr)_auto] max-[599px]:phone:gap-x-3 max-[599px]:phone:gap-y-1"
            >
              <span className="font-medium text-[var(--ink)]">{link.role === "editor" ? "Edit" : "View"}{link.hasPassword ? ", password" : ""}</span>
              <span className="text-[var(--ink-muted)]">{linkEnds(link.expiresAt)}</span>
              <span className="truncate text-[var(--ink-muted)]">{link.who}</span>
              <button type="button" onClick={() => void turnOff(link)} disabled={busy} className={`${buttonClass("ghost")} max-[599px]:phone:col-start-2 max-[599px]:phone:row-span-3 max-[599px]:phone:row-start-1`}>
                Turn off
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
