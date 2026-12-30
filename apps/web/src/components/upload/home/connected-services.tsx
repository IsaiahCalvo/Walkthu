"use client";

import { useTryAgainWhenBack } from "@/components/try-again-button";
import { useCallback, useEffect, useRef, useState } from "react";
import type { UserIdentity } from "@supabase/supabase-js";
import { connectDrive, driveCall, driveConnectionStatus, isDriveError, type DriveProvider } from "@/lib/microsoft-drive";
import { createClient } from "@/utils/supabase/client";
import { LoadFailed } from "@/components/viewer/load-failed";
import { useConfirmDialog, type ConfirmOptions } from "@/components/confirm-dialog";
import { SETTINGS_BUTTON_PRIMARY, SETTINGS_BUTTON_SM } from "./settings-row-primitives";
import { failureWords } from "@/vendor/survey-home/failureWords.js";

// Settings > Connected services, built as Survey's (KAL-917, Isaiah
// 2026-12-08): one row per account, each with ONE state and ONE button.
// Survey showed Microsoft twice (OneDrive "Reconnect" and a sign-in "Unlink"),
// so it read as linked and not linked at once. A row here joins the drive
// (OneDrive or Google Drive) and the sign-in method of the same company.

type Drive = { connected: boolean; email: string | null; reconnect?: boolean; unknown?: boolean };
type Company = { key: "microsoft" | "google"; label: string; identity: "azure" | "google"; drive: DriveProvider; driveName: string };

const COMPANIES: Company[] = [
  { key: "microsoft", label: "Microsoft", identity: "azure", drive: "msgraph", driveName: "OneDrive" },
  { key: "google", label: "Google", identity: "google", drive: "google", driveName: "Google Drive" },
];

export type AccountRow = {
  key: "kalvoe" | Company["key"];
  label: string;
  state: "signed-in" | "linked" | "reconnect" | "unknown" | "none";
  status: string;
  action: "link" | "unlink" | "reconnect" | "check" | null;
  unlinkBlocked?: boolean;
  usedToSignIn?: boolean;
  usesDrive?: boolean;
};

/** Unlink asks first, as Survey's does: one stray click used to drop the
 *  account at once. Says only what this person really loses. */
export function unlinkConfirmWords(row: AccountRow): ConfirmOptions {
  const driveName = COMPANIES.find(({ key }) => key === row.key)?.driveName;
  const lost = [
    row.usesDrive ? `open your ${driveName} files` : null,
    row.usedToSignIn ? `sign in with ${row.label}` : null,
  ].filter(Boolean).join(" or ");
  return {
    title: `Unlink ${row.label}?`,
    message: `You won’t be able to ${lost} until you link it again.`,
    confirmLabel: "Unlink",
  };
}

/** The rows, from what the account has linked. Pure, so tests can pin it. */
export function accountRows(
  email: string,
  identities: readonly Pick<UserIdentity, "provider" | "identity_data">[],
  drives: Partial<Record<Company["key"], Drive>>,
): AccountRow[] {
  const rows: AccountRow[] = [
    { key: "kalvoe", label: "Kal Voe account", state: "signed-in", status: `Signed in as ${email}`, action: null },
  ];
  for (const company of COMPANIES) {
    const signIns = identities.filter(({ provider }) => provider === company.identity);
    const drive = drives[company.key];
    if (drive?.reconnect) {
      rows.push({
        key: company.key, label: company.label, state: "reconnect", action: "reconnect",
        status: `Sign-in ran out. Reconnect to keep ${company.driveName} working.`,
      });
    } else if (drive?.unknown) {
      // No answer is not "Not linked": saying so sent people to link again.
      rows.push({
        key: company.key, label: company.label, state: "unknown", action: "check",
        status: `Could not check ${company.driveName}. Check your connection.`,
      });
    } else if (drive?.connected || signIns.length) {
      const who = drive?.email || (signIns[0]?.identity_data?.email as string | undefined) || `your ${company.label} account`;
      const uses = [signIns.length ? "sign-in" : null, drive?.connected ? company.driveName : null].filter(Boolean).join(" and ");
      rows.push({
        key: company.key, label: company.label, state: "linked", action: "unlink",
        status: `Linked as ${who} · ${uses}`,
        // Its only way in, and no drive to let go of: unlinking would lock them out.
        unlinkBlocked: !drive?.connected && signIns.length > 0 && identities.length <= 1,
        // The last sign-in stays even when its drive is let go (act() below).
        usedToSignIn: signIns.length > 0 && identities.length > 1,
        usesDrive: Boolean(drive?.connected),
      });
    } else {
      rows.push({ key: company.key, label: company.label, state: "none", action: "link", status: "Not linked" });
    }
  }
  return rows;
}

export function ConnectedServices({ email }: { email: string }) {
  const [identities, setIdentities] = useState<UserIdentity[] | null>(null);
  const [drives, setDrives] = useState<Partial<Record<Company["key"], Drive>>>({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<AccountRow["key"] | null>(null);
  // Waiting for Microsoft's or Google's page; Cancel ends the wait.
  const [waiting, setWaiting] = useState(false);
  const round = useRef(0);
  useEffect(() => () => {
    round.current += 1;
  }, []);
  const { confirm, dialog } = useConfirmDialog();

  const load = useCallback(async () => {
    const client = createClient();
    const [ids, ...statuses] = await Promise.all([
      client.auth.getUserIdentities(),
      ...COMPANIES.map((company) => driveConnectionStatus(client, company.drive)),
    ]);
    if (ids.error) throw ids.error;
    setIdentities(ids.data.identities);
    const next: Partial<Record<Company["key"], Drive>> = {};
    COMPANIES.forEach((company, index) => {
      const status = statuses[index];
      // An error here is about the check itself, for both companies at once:
      // it never says that one company's sign-in ran out (#1061).
      next[company.key] = isDriveError(status) ? { connected: false, email: null, unknown: true } : status;
    });
    setDrives(next);
  }, []);

  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let cancelled = false;
    load().catch(() => { if (!cancelled) setError("Could not load your linked accounts."); });
    return () => { cancelled = true; };
  }, [load, attempt]);

  // A drive that could not be asked is asked again when the signal returns.
  useTryAgainWhenBack(!busy && Object.values(drives).some((drive) => drive?.unknown), () => setAttempt((value) => value + 1));

  async function act(row: AccountRow) {
    const company = COMPANIES.find(({ key }) => key === row.key);
    if (!company) return;
    if (row.action === "unlink" && !(await confirm(unlinkConfirmWords(row)))) return;
    const mine = (round.current += 1);
    const stopped = () => round.current !== mine;
    setBusy(row.key);
    setError("");
    try {
      const client = createClient();
      if (row.action === "link" || row.action === "reconnect") {
        setWaiting(true);
        // Straight from the click: connectDrive opens the sign-in tab itself.
        const done = await connectDrive(client, company.drive, { cancelled: stopped });
        if (stopped()) return;
        setWaiting(false);
        if (!done.ok) throw new Error(done.error);
      } else if (row.action === "unlink") {
        if (drives[company.key]?.connected) {
          const off = await driveCall(client, "disconnect", { provider: company.drive });
          if (isDriveError(off)) throw new Error(off.error);
        }
        const latest = await client.auth.getUserIdentities();
        if (latest.error) throw latest.error;
        for (const identity of latest.data.identities.filter(({ provider }) => provider === company.identity)) {
          if (latest.data.identities.length < 2) break;
          const { error: unlinkError } = await client.auth.unlinkIdentity(identity);
          if (unlinkError) throw unlinkError;
        }
      }
      await load();
    } catch (err) {
      if (!stopped()) setError(failureWords(`Could not update ${row.label}.`, err));
    } finally {
      if (!stopped()) {
        setBusy(null);
        setWaiting(false);
      }
    }
  }

  function cancelWait() {
    round.current += 1;
    setBusy(null);
    setWaiting(false);
  }

  const rows = identities ? accountRows(email, identities, drives) : null;
  return (
    <section aria-labelledby="connected-services-heading">
      <h3 id="connected-services-heading" className="mb-4 text-[15px] font-bold tracking-[-0.02em] text-[var(--ink)]">Connected services</h3>
      <p className="-mt-2 mb-4 text-[12.5px] leading-[1.5] text-[var(--text-3)]">The accounts linked to your Kal Voe account.</p>
      {error && !identities ? (
        <div className="-mx-3"><LoadFailed words={error} onRetry={() => { setError(""); setAttempt((value) => value + 1); }} /></div>
      ) : error ? <p role="alert" className="mb-3 text-[12px] text-[var(--danger-text)]">{error}</p> : null}
      <div className="grid gap-3">
        {rows ? rows.map((row) => {
          const waits = waiting && busy === row.key;
          return (
          <div key={row.key} data-linked-account={row.key} data-state={row.state}
            className="flex items-center justify-between gap-3 rounded-[10px] border border-[var(--rule)] bg-[var(--paper)] p-3 max-[376px]:flex-col max-[376px]:items-stretch phone:bg-[var(--panel-well)] transition-colors duration-[var(--motion-state)] ease-[var(--ease-state)] hover:bg-[var(--hover)]">
            <div className="flex min-w-0 flex-1 items-center gap-3">
              <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-[6px] border border-[var(--rule)] bg-[var(--bg-elev-3)]">
                {row.key === "kalvoe" ? <span className="size-2.5 rounded-full bg-[var(--accent)]" /> : row.key === "microsoft" ? <MicrosoftMark /> : <GoogleMark />}
              </span>
              <span className="min-w-0">
                <span className="mb-0.5 block text-[14px] font-semibold text-[var(--ink)]">{row.label}</span>
                <span className={`block text-[12px] ${!waits && row.state === "reconnect" ? "text-[var(--warn)]" : "text-[var(--ink-muted)]"}`}>
                  {waits ? `Say yes on the ${row.label} page in the new tab.` : <>{row.state === "reconnect" ? "⚠ " : ""}{row.status}</>}
                  {row.unlinkBlocked && !waits ? <span className="block">Link another sign-in method before unlinking this one.</span> : null}
                </span>
              </span>
            </div>
            {row.action ? (
              <button type="button" className={row.action === "reconnect" && !waits ? `${SETTINGS_BUTTON_PRIMARY} !px-3 !py-1 !text-[12px]` : SETTINGS_BUTTON_SM}
                disabled={(busy !== null && !waits) || row.unlinkBlocked}
                aria-label={waits ? `Cancel linking ${row.label}` : row.action === "unlink" ? `Unlink ${row.label}` : row.action === "check" ? `Try ${row.label} again` : undefined}
                onClick={() => waits ? cancelWait() : void act(row)}>
                {waits ? "Cancel" : row.action === "reconnect" ? "Reconnect" : row.action === "unlink" ? "Unlink" : row.action === "check" ? "Try again" : `Link ${row.label}`}
              </button>
            ) : null}
          </div>
          );
        }) : !error ? (
          [0, 1, 2].map((n) => <div key={n} aria-hidden="true" className="h-[62px] rounded-[10px] bg-[var(--bg-elev-2)]" />)
        ) : null}
      </div>
      {dialog}
    </section>
  );
}

/** With no account there is one row, as in Survey: the account to sign in to. */
export function GuestServices({ onSignIn }: { onSignIn?: () => void }) {
  return (
    <section aria-labelledby="connected-services-heading">
      <h3 id="connected-services-heading" className="mb-4 text-[15px] font-bold tracking-[-0.02em] text-[var(--ink)]">Connected services</h3>
      <p className="-mt-2 mb-4 text-[12.5px] leading-[1.5] text-[var(--text-3)]">The accounts linked to your Kal Voe account.</p>
      <div data-linked-account="kalvoe" data-state="none"
        className="flex items-center justify-between gap-3 rounded-[10px] border border-[var(--rule)] bg-[var(--paper)] p-3 max-[376px]:flex-col max-[376px]:items-stretch phone:bg-[var(--panel-well)]">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-[6px] border border-[var(--rule)] bg-[var(--bg-elev-3)]">
            <span className="size-2.5 rounded-full bg-[var(--accent)]" />
          </span>
          <span className="min-w-0">
            <span className="mb-0.5 block text-[14px] font-semibold text-[var(--ink)]">Kal Voe account</span>
            <span className="block text-[12px] text-[var(--ink-muted)]">Not signed in</span>
          </span>
        </div>
        <button type="button" className={SETTINGS_BUTTON_SM} onClick={onSignIn}>Sign in</button>
      </div>
    </section>
  );
}

function MicrosoftMark() {
  return <svg width="20" height="20" viewBox="0 0 16 16"><rect width="7.5" height="7.5" fill="#f25022" /><rect x="8.5" width="7.5" height="7.5" fill="#7fba00" /><rect y="8.5" width="7.5" height="7.5" fill="#00a4ef" /><rect x="8.5" y="8.5" width="7.5" height="7.5" fill="#ffb900" /></svg>;
}

function GoogleMark() {
  return <svg width="22" height="22" viewBox="0 0 48 48"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" /><path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" /><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" /><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" /></svg>;
}
