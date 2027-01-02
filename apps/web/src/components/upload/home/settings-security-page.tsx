"use client";

import { useCallback, useEffect, useState } from "react";
import type { UserIdentity } from "@supabase/supabase-js";
import { useRouter } from "next/navigation";
import { BrandLogo } from "@/components/ui/brand-logo";
import { useTryAgainWhenBack } from "@/components/try-again-button";
import { getPublicSupabaseEnv } from "@/lib/env";
import { askToChangeSignIns } from "@/lib/password-change";
import { createClient } from "@/utils/supabase/client";
import { failureWords } from "@/vendor/survey-home/failureWords.js";
import { accountsUrl, goToAccounts, usesAccountsPage } from "@/vendor/survey-home/kalvoeAccounts";
import {
  SECURITY_UNREAD, SIGN_OUT_ELSEWHERE, readSignInSecurity, removeLoginWords, signInRows, signInSecurityRows, signOutEverywhereElse,
  type SignInRow, type SignInSecurity, type SignInSecurityRow, type SignInServer,
} from "@/vendor/survey-home/settingsSecurity.js";
import { logoGoogle, logoMicrosoft } from "@/vendor/survey-look/brandLogos";
import { PasswordForm } from "./settings-password-form";
import { Button, Failed, LinkButton, Part, Row, useSettings, useFocusBack } from "./settings-rows";

async function signInServer(): Promise<SignInServer> {
  const { url, publishableKey } = getPublicSupabaseEnv("Sign-in and security");
  const { data } = await createClient().auth.getSession();
  if (!data.session) throw new Error("Your sign-in has ended.");
  return { url, publicKey: publishableKey, token: data.session.access_token };
}

/** Back from the accounts page, onto this very section. */
const backHere = () => `${window.location.origin}/?section=settings&tab=security`;

/**
 * Settings > Sign-in and security, as Survey's SettingsSecurity.jsx
 * (KAL-1088). What there is and the words come from settingsSecurity.js, which
 * all three apps share. Passkeys and two-step sign-in change on the accounts
 * page only; the password does too, but for the desktop and phone apps, which
 * keep their own form. Google and Microsoft are added on the accounts page.
 */
export function SecurityPage() {
  const { user, ask, fail, say, showValue } = useSettings();
  const [now, setNow] = useState<SignInSecurity | null>(null);
  const [failed, setFailed] = useState(false);
  const [changingPassword, setChangingPassword] = useState(false);
  const passwordButton = useFocusBack(changingPassword);
  const [busy, setBusy] = useState("");
  const [onAccountsPage] = useState(() => usesAccountsPage());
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

  const rows = signInSecurityRows(now);
  const logins = now?.company ? [] : signInRows({ identities: now?.identities ?? null });
  useEffect(() => {
    if (!now) return;
    for (const row of signInSecurityRows(now)) if (row.state) showValue(row.key, row.state);
    if (!now.company) for (const one of signInRows({ identities: now.identities })) showValue(one.key, one.on ? "On" : "Off");
  }, [now, showValue]);

  async function signOutOthers() {
    if (!(await ask({ title: SIGN_OUT_ELSEWHERE.title, message: SIGN_OUT_ELSEWHERE.ask, confirmLabel: SIGN_OUT_ELSEWHERE.confirm }))) return;
    fail("");
    setBusy("others");
    try {
      await signOutEverywhereElse(await signInServer());
      say(SIGN_OUT_ELSEWHERE.done);
    } catch (error) {
      fail(failureWords(SIGN_OUT_ELSEWHERE.failed, error));
    } finally {
      setBusy("");
    }
  }

  async function takeOff(login: SignInRow) {
    if (!(await ask(removeLoginWords(login)))) return;
    fail("");
    setBusy(login.key);
    try {
      const client = createClient();
      for (const identity of login.identities) {
        await askToChangeSignIns(client);
        const { error } = await client.auth.unlinkIdentity(identity as unknown as UserIdentity);
        if (error) throw error;
      }
      await read();
    } catch (error) {
      fail(failureWords(`Could not remove ${login.name}.`, error));
    } finally {
      setBusy("");
    }
  }

  function action(row: SignInSecurityRow) {
    // The form proves it is them by the old password, so it needs one; with
    // two-step sign-in on, the accounts page also asks for the code.
    if (row.key === "password" && !onAccountsPage && now?.password && !now.twoStep) {
      return changingPassword ? null : <Button ref={passwordButton} onClick={() => { fail(""); setChangingPassword(true); }}>{row.button}</Button>;
    }
    return row.button ? <LinkButton href={accountsUrl(row.page || "security", { returnTo: backHere() })} here={onAccountsPage}>{row.button}</LinkButton> : null;
  }

  function loginAction(login: SignInRow) {
    const label = `${login.action === "add" ? "Add" : "Remove"} ${login.name} sign-in`;
    if (login.action === "remove") return <Button kind="danger" disabled={Boolean(busy) || Boolean(login.why)} busy={busy === login.key} doing="Removing…" aria-label={label} onClick={() => void takeOff(login)}>Remove</Button>;
    if (login.action !== "add") return null;
    // A web page leaves for the accounts page; an app opens it beside itself.
    return onAccountsPage
      ? <Button disabled={Boolean(busy)} aria-label={label} onClick={() => goToAccounts("link", { provider: login.provider, returnTo: backHere() })}>Add</Button>
      : <LinkButton href={accountsUrl("link", { provider: login.provider, returnTo: backHere() })} label={label}>Add</LinkButton>;
  }

  return (
    <>
      <Part title="Signing in">
        {failed && !now ? <Failed onRetry={() => void read()}>{SECURITY_UNREAD}</Failed> : null}
        {rows.flatMap((row) => [
          <Row key={row.key} {...(row.key === "company" ? { name: row.name } : { id: row.key })} line={row.line} state={row.state}>{action(row)}</Row>,
          ...(row.key === "password" && changingPassword ? [
            <PasswordForm
              key="form" email={user?.email ?? ""} name={user?.displayName ?? ""}
              onDone={(words) => { setChangingPassword(false); say(words); router.refresh(); }} onCancel={() => { fail(""); setChangingPassword(false); }} onError={fail} onMessage={say}
            />,
          ] : []),
        ])}
      </Part>
      {logins.length ? (
        <Part title="Other ways to sign in">
          {logins.map((login) => (
            <Row key={login.key} id={login.key} service logo={<BrandLogo logo={login.icon === "google" ? logoGoogle : logoMicrosoft} size={login.icon === "google" ? 20 : 22} />} line={login.why || login.line}>
              {loginAction(login)}
            </Row>
          ))}
        </Part>
      ) : null}
      <Part title="Your devices">
        <Row id="sign-out-others" line={SIGN_OUT_ELSEWHERE.line}>
          <Button disabled={Boolean(busy)} busy={busy === "others"} doing="Signing out…" onClick={() => void signOutOthers()}>{SIGN_OUT_ELSEWHERE.button}</Button>
        </Row>
      </Part>
    </>
  );
}
