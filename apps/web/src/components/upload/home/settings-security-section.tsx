"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useConfirmDialog } from "@/components/confirm-dialog";
import { useTryAgainWhenBack } from "@/components/try-again-button";
import { NoteFold } from "@/components/ui/note-fold";
import { getPublicSupabaseEnv } from "@/lib/env";
import { createClient } from "@/utils/supabase/client";
import { failureWords } from "@/vendor/survey-home/failureWords.js";
import { accountsUrl, usesAccountsPage } from "@/vendor/survey-home/kalvoeAccounts";
import {
  SECURITY_UNREAD, SIGN_OUT_ELSEWHERE, readSignInSecurity, signInSecurityRows, signOutEverywhereElse,
  type SignInSecurity, type SignInSecurityRow, type SignInServer,
} from "@/vendor/survey-home/settingsSecurity.js";
import BusyLabel from "@/vendor/survey-viewer/src/components/BusyLabel.jsx";
import type { SettingsUser } from "./home-types";
import { PasswordForm } from "./settings-password-form";
import { PrefRow, SETTINGS_BUTTON_SM, SETTINGS_LINK_SM, SettingsSection } from "./settings-row-primitives";

async function signInServer(): Promise<SignInServer> {
  const { url, publishableKey } = getPublicSupabaseEnv("Sign-in and security");
  const { data } = await createClient().auth.getSession();
  if (!data.session) throw new Error("Your sign-in has ended.");
  return { url, publicKey: publishableKey, token: data.session.access_token };
}

/**
 * Settings > Sign-in and security, as Survey's SettingsSecurity.jsx
 * (KAL-1088). What there is and the words come from settingsSecurity.js, which
 * all three apps share. Passkeys and two-step sign-in change on the accounts
 * page only; the password does too, but for the desktop and phone apps, which
 * keep their own form. Survey also lists connected AI agents here: Walkthru
 * has none to list.
 */
export function SecuritySection({ user, onCompanies }: { user: SettingsUser; onCompanies: () => void }) {
  const [now, setNow] = useState<SignInSecurity | null>(null);
  const [failed, setFailed] = useState(false);
  const [changingPassword, setChangingPassword] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [passwordNote, setPasswordNote] = useState("");
  const [signOutNote, setSignOutNote] = useState<{ failed: boolean; text: string } | null>(null);
  const [onAccountsPage] = useState(() => usesAccountsPage());
  const { confirm, dialog } = useConfirmDialog();
  const router = useRouter();

  const read = useCallback(async () => {
    try {
      const answer = await readSignInSecurity(await signInServer());
      setNow(answer);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);
  // Again on the way back from the accounts page, which an app opens beside it.
  useEffect(() => {
    const look = () => void read();
    queueMicrotask(look);
    window.addEventListener("focus", look);
    return () => window.removeEventListener("focus", look);
  }, [read]);
  useTryAgainWhenBack(failed, () => void read());

  async function signOutOthers() {
    if (!(await confirm({ title: `${SIGN_OUT_ELSEWHERE.title}?`, message: SIGN_OUT_ELSEWHERE.ask, confirmLabel: SIGN_OUT_ELSEWHERE.button }))) return;
    setSignOutNote(null);
    setSigningOut(true);
    try {
      await signOutEverywhereElse(await signInServer());
      setSignOutNote({ failed: false, text: SIGN_OUT_ELSEWHERE.done });
    } catch (error) {
      setSignOutNote({ failed: true, text: failureWords(SIGN_OUT_ELSEWHERE.failed, error) });
    } finally {
      setSigningOut(false);
    }
  }

  function action(row: SignInSecurityRow) {
    if (row.key === "companies") return <button type="button" className={SETTINGS_BUTTON_SM} onClick={onCompanies}>{row.button}</button>;
    // The form proves it is them by the old password, so it needs one; with
    // two-step sign-in on, the accounts page also asks for the code.
    if (row.key === "password" && !onAccountsPage && now?.password && !now.twoStep) {
      return changingPassword ? null : (
        <button type="button" className={SETTINGS_BUTTON_SM} onClick={() => { setPasswordNote(""); setChangingPassword(true); }}>{row.button}</button>
      );
    }
    return row.button ? (
      <a
        className={SETTINGS_LINK_SM}
        href={accountsUrl(row.page as "password" | "security")}
        {...(onAccountsPage ? {} : { target: "_blank", rel: "noreferrer" })}
      >
        {row.button}
      </a>
    ) : null;
  }

  return (
    <>
      <SettingsSection title="Signing in" labelId="settings-security-heading">
        {failed && !now ? (
          <p role="status" className="mb-3.5 text-[12.5px] leading-[1.5] text-[var(--text-3)]">
            {SECURITY_UNREAD}{" "}
            <button
              type="button"
              className="cursor-pointer rounded-[4px] py-0.5 text-[12px] font-semibold text-[var(--accent)] underline hover:text-[var(--accent-hover)]"
              onClick={() => void read()}
            >
              Try again
            </button>
          </p>
        ) : null}
        {signInSecurityRows(now).map((row) => (
          <div key={row.key} className="[&+&]:mt-[18px]">
            <PrefRow title={row.title} state={row.state} description={row.hint} action rowKey={`security-${row.key}`}>
              {action(row)}
            </PrefRow>
            {row.key === "password" && changingPassword ? (
              <PasswordForm
                email={user.email ?? ""}
                name={user.displayName ?? ""}
                onDone={(words) => { setChangingPassword(false); setPasswordNote(words); router.refresh(); }}
                onCancel={() => setChangingPassword(false)}
              />
            ) : null}
            {row.key === "password" ? (
              <NoteFold note={passwordNote}>
                {(words) => <p role="status" className="pt-2 text-[12px] text-[var(--text-2)]">{words}</p>}
              </NoteFold>
            ) : null}
          </div>
        ))}
      </SettingsSection>
      <SettingsSection title="Your devices" labelId="settings-devices-heading">
        <PrefRow title={SIGN_OUT_ELSEWHERE.title} description={SIGN_OUT_ELSEWHERE.hint} action rowKey="security-sign-out-others">
          <button type="button" className={SETTINGS_BUTTON_SM} disabled={signingOut} aria-busy={signingOut || undefined} onClick={() => void signOutOthers()}>
            <BusyLabel busy={signingOut} doing="Signing out…">{SIGN_OUT_ELSEWHERE.button}</BusyLabel>
          </button>
        </PrefRow>
        <NoteFold note={signOutNote}>
          {(said) => (
            <p
              role={said.failed ? "alert" : "status"}
              className="pt-2 text-[12px] leading-[1.45]"
              style={{ color: said.failed ? "var(--danger-text)" : "var(--text-2)" }}
            >
              {said.text}
            </p>
          )}
        </NoteFold>
      </SettingsSection>
      {dialog}
    </>
  );
}
