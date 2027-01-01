"use client";

// Someone with no seat types a name; Walkthru signs them in as an anonymous
// guest and opens the shared walkthrough. Someone already signed in joins
// under the name they type. The secret stays in the #fragment, which the
// browser never sends to a server.

import Link from "next/link";
import { useEffect, useState } from "react";
import { cleanGuestName, GUEST_NAME_MAX, guestTokenFromHash, guestLinkUrl, readGuestLink } from "@/lib/guest-links";
import { useGuestNeedsAccount } from "@/lib/guest-sign-in";
import { TermsLinks } from "@/components/auth/auth-terms-note";
import {
  LINK_BUTTONS,
  LINK_CARD,
  LINK_ERROR,
  LINK_FIELD,
  LINK_LABEL,
  LINK_TEXT,
  LINK_TITLE,
  linkButton,
  LinkPasswordForm,
} from "@/components/link-password-form";
import { HUMAN_CHECK_FAILED } from "@/lib/human-check";
import { isLinkPasswordStatus, isMissingFunction, linkPasswordMessage, type LinkPasswordStatus } from "@/lib/link-password";
import { createClient } from "@/utils/supabase/client";
import { failureWords } from "@/vendor/survey-home/failureWords.js";
import { wantsHuman, withHumanCheck } from "@/vendor/survey-home/humanCheck.js";
import BusyLabel from "@/vendor/survey-viewer/src/components/BusyLabel.jsx";

type Redeemed = { status?: string; walkthrough_id?: string };

// The server's own words for a dead link (Survey's GuestLinkGate).
const LINK_IS_OVER = /ended or was turned off/i;

// "I have an account" leaves for /auth and comes back to /guest. The secret
// rides along in this tab's sessionStorage, never in a URL a server sees.
const STASH_KEY = "walkthru.guest-link-pending";

function stashToken(token: string) {
  try {
    window.sessionStorage.setItem(STASH_KEY, token);
  } catch {
    // Storage blocked: the person can open the link again after signing in.
  }
}

function takeStashedToken(): string | null {
  try {
    const value = window.sessionStorage.getItem(STASH_KEY);
    window.sessionStorage.removeItem(STASH_KEY);
    return guestTokenFromHash(value);
  } catch {
    return null;
  }
}

export function GuestJoin() {
  const [token, setToken] = useState<string | null | undefined>(undefined);
  // undefined until the session is known.
  const [signedIn, setSignedIn] = useState<boolean | undefined>(undefined);
  const [name, setName] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Set once the link has asked for its password.
  const [asked, setAsked] = useState<Exclude<LinkPasswordStatus, "ok"> | null>(null);
  const needsAccount = useGuestNeedsAccount();

  useEffect(() => {
    let found = readGuestLink(new URL(window.location.href), window.history);
    if (!found) {
      found = takeStashedToken();
      if (found) window.history.replaceState(null, "", guestLinkUrl("", found));
    }
    // A half link says so at once, and a whole one shows the form: neither
    // waits for the sign-in service, which can be slow or out of reach (#1036).
    setToken(found);
    let live = true;
    void createClient()
      .auth.getSession()
      .then(({ data }) => {
        if (!live) return;
        const user = data.session?.user;
        setSignedIn(Boolean(user));
        const meta = (user?.user_metadata ?? {}) as Record<string, unknown>;
        const known = typeof meta.display_name === "string" ? meta.display_name : "";
        // Never over a name they have started to type.
        if (known) setName((typed) => typed || cleanGuestName(known));
      })
      .catch(() => {
        if (live) setSignedIn(false);
      });
    return () => {
      live = false;
    };
  }, []);

  /** Joins and opens the walkthrough, or says what the link's password still needs. */
  async function redeem(as: string, password: string | null): Promise<LinkPasswordStatus> {
    const supabase = createClient();
    let { data, error: redeemError } = await supabase.rpc("redeem_walkthrough_guest_link_checked", {
      p_token: token,
      p_name: as,
      p_password: password,
    });
    if (isMissingFunction(redeemError)) {
      ({ data, error: redeemError } = await supabase.rpc("redeem_walkthrough_guest_link", { p_token: token, p_name: as }));
    }
    const row = (Array.isArray(data) ? data[0] : data) as Redeemed | null | undefined;
    if (!redeemError && isLinkPasswordStatus(row?.status) && row.status !== "ok") return row.status;
    if (redeemError || !row?.walkthrough_id) {
      throw new Error(redeemError?.message || "This guest link has ended or was turned off.");
    }
    window.location.replace(`/walkthroughs/${encodeURIComponent(row.walkthrough_id)}`);
    return "ok";
  }

  async function join(event: React.FormEvent) {
    event.preventDefault();
    if (!token) return;
    const clean = cleanGuestName(name);
    if (!clean) {
      setError("Type your name so others know who made each change.");
      return;
    }
    // An account agreed when it was made.
    if (!signedIn && !agreed) {
      setError("Agree to the terms to go on.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const supabase = createClient();
      // Asked again when the first look has not come back: a guest sign-in
      // would replace the account they are already signed in to.
      const known = signedIn ?? Boolean((await supabase.auth.getSession()).data.session);
      if (!known) {
        const { error: signInError } = await withHumanCheck((pass) => supabase.auth.signInAnonymously({
          options: { data: { display_name: clean, guest: true }, ...(pass ? { captchaToken: pass } : {}) },
        }), { action: "guest" });
        if (wantsHuman(signInError)) throw new Error(HUMAN_CHECK_FAILED);
        if (signInError?.code === "human_check_failed") throw signInError;
        if (signInError) {
          throw new Error(
            "Guest sign-in is not open right now. Sign in with an account, then open the link again.",
          );
        }
        setSignedIn(true);
      }
      const status = await redeem(clean, null);
      if (status === "ok") return;
      // Signed in now; the link wants its password next.
      setAsked(status);
      setBusy(false);
    } catch (err) {
      setError(failureWords("Could not open the guest link.", err));
      setBusy(false);
    }
  }

  if (token === undefined) return null;

  if (!token) {
    return (
      <section className={LINK_CARD}>
        <h1 className={LINK_TITLE}>Part of this link is missing</h1>
        <p className={LINK_TEXT}>Open the full link you were sent, or ask for a new one.</p>
      </section>
    );
  }

  // Pressing the button again can't help here, so it goes.
  if (error && LINK_IS_OVER.test(error)) {
    return (
      <section className={LINK_CARD}>
        <h1 className={LINK_TITLE}>This link no longer works</h1>
        <p role="alert" className={LINK_TEXT}>
          {error.replace(/\.?$/, ".")} Ask the person who sent it for a new one.
        </p>
        <div className={LINK_BUTTONS}>
          <Link href="/" className={linkButton("ghost")} data-state-control>
            Go home
          </Link>
        </div>
      </section>
    );
  }

  if (asked) {
    return <LinkPasswordForm startError={linkPasswordMessage(asked)} send={(password) => redeem(cleanGuestName(name), password)} />;
  }

  // No guests without an account right now: ask for the sign-in at once, not
  // after a name is typed. Signing in comes back here with the link.
  if (needsAccount && !signedIn) {
    const next = encodeURIComponent("/guest");
    return (
      <section data-testid="guest-sign-in" className={LINK_CARD}>
        <h1 className={LINK_TITLE}>You&apos;re invited as a guest</h1>
        <p className={LINK_TEXT}>
          Someone shared a walkthrough with you. Sign in or make an account to open it.
        </p>
        <div className={LINK_BUTTONS}>
          <Link
            href={`/auth?view=create&next=${next}`}
            onClick={() => stashToken(token)}
            className={linkButton("ghost")}
            data-state-control
          >
            Create account
          </Link>
          <Link
            href={`/auth?next=${next}`}
            onClick={() => stashToken(token)}
            className={linkButton("primary")}
            data-state-control
          >
            Sign in
          </Link>
        </div>
      </section>
    );
  }

  return (
    <form data-keyboard-room="" onSubmit={join} noValidate data-testid="guest-join" className={LINK_CARD}>
      <h1 className={LINK_TITLE}>You&apos;re invited as a guest</h1>
      <p className={LINK_TEXT}>
        {signedIn
          ? "Someone shared a walkthrough with you. Others see your name on what you add."
          : "Someone shared a walkthrough with you. You don't need an account: type your name and you're in."}
      </p>
      <label className={LINK_LABEL}>
        Your name
        <input
          value={name}
          maxLength={GUEST_NAME_MAX}
          autoComplete="name"
          autoFocus
          onChange={(e) => setName(e.target.value)}
          className={LINK_FIELD}
        />
      </label>
      {signedIn ? null : (
        <label className="flex cursor-pointer items-start gap-2 text-[13px] leading-5 text-[var(--text-secondary)]">
          <input
            type="checkbox"
            checked={agreed}
            onChange={(e) => setAgreed(e.target.checked)}
            className="mt-[3px] shrink-0 accent-[var(--accent)]"
          />
          <span>
            I agree to the <TermsLinks />.
          </span>
        </label>
      )}
      {error ? (
        <p role="alert" className={LINK_ERROR}>
          {error}
        </p>
      ) : null}
      <div className={LINK_BUTTONS}>
        {signedIn !== false ? null : (
          <Link
            href={`/auth?next=${encodeURIComponent("/guest")}`}
            onClick={() => stashToken(token)}
            className={linkButton("ghost")}
            data-state-control
          >
            I have an account
          </Link>
        )}
        <button type="submit" disabled={busy} data-tone="accent" className={`${linkButton("primary")} ml-auto`}>
          <BusyLabel busy={busy} doing="Opening…">{signedIn ? "Open walkthrough" : "Join as guest"}</BusyLabel>
        </button>
      </div>
    </form>
  );
}
