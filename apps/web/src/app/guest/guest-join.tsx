"use client";

// Someone with no seat types a name; Walkthru signs them in as an anonymous
// guest and opens the shared walkthrough. Someone already signed in joins
// under the name they type. The secret stays in the #fragment, which the
// browser never sends to a server.

import { FIELD_FOCUS } from "@/components/upload/home/home-control-classes";
import Link from "next/link";
import { useEffect, useState } from "react";
import { cleanGuestName, GUEST_NAME_MAX, guestTokenFromHash, guestLinkUrl, readGuestLink } from "@/lib/guest-links";
import { useGuestNeedsAccount } from "@/lib/guest-sign-in";
import { buttonClass } from "@/components/upload/home/home-control-classes";
import { LinkPasswordForm } from "@/components/link-password-form";
import { isLinkPasswordStatus, isMissingFunction, linkPasswordMessage, type LinkPasswordStatus } from "@/lib/link-password";
import { createClient } from "@/utils/supabase/client";
import { failureWords } from "@/vendor/survey-home/failureWords.js";

type Redeemed = { status?: string; walkthrough_id?: string };

// "Sign in instead" leaves for /auth and comes back to /guest. The secret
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
    setBusy(true);
    setError(null);
    try {
      const supabase = createClient();
      // Asked again when the first look has not come back: a guest sign-in
      // would replace the account they are already signed in to.
      const known = signedIn ?? Boolean((await supabase.auth.getSession()).data.session);
      if (!known) {
        const { error: signInError } = await supabase.auth.signInAnonymously({
          options: { data: { display_name: clean, guest: true } },
        });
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
      <section className="w-full max-w-md rounded-lg border border-[var(--border-1)] bg-[var(--bg-elev-1)] p-6">
        <h1 className="text-xl font-semibold">This guest link is not whole</h1>
        <p className="mt-3 text-[13px] leading-6 text-[var(--text-muted)]">
          Open the full link you were sent, or ask for a new one.
        </p>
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
      <section
        data-testid="guest-sign-in"
        className="w-full max-w-md rounded-lg border border-[var(--border-1)] bg-[var(--bg-elev-1)] p-6"
      >
        <h1 className="text-xl font-semibold">Join a walkthrough as a guest</h1>
        <p className="mt-3 text-[13px] leading-6 text-[var(--text-muted)]">
          Sign in or make an account to open it. You can change this one walkthrough until the link
          ends.
        </p>
        <div className="mt-5 flex items-center gap-3">
          <Link
            href={`/auth?next=${next}`}
            onClick={() => stashToken(token)}
            className={buttonClass("primary", "md")}
            data-state-control
          >
            Sign in
          </Link>
          <Link
            href={`/auth?view=create&next=${next}`}
            onClick={() => stashToken(token)}
            className={buttonClass("ghost", "md")}
            data-state-control
          >
            Create account
          </Link>
        </div>
      </section>
    );
  }

  return (
    <form
      onSubmit={join}
      data-testid="guest-join"
      className="w-full max-w-md rounded-lg border border-[var(--border-1)] bg-[var(--bg-elev-1)] p-6"
    >
      <h1 className="text-xl font-semibold">Join a walkthrough as a guest</h1>
      <p className="mt-3 text-[13px] leading-6 text-[var(--text-muted)]">
        You can change this one walkthrough until the link ends. Others see your name on what you
        add.
      </p>
      <label className="mt-5 block text-[13px] font-medium">
        Your name
        <input
          value={name}
          maxLength={GUEST_NAME_MAX}
          autoFocus
          onChange={(e) => setName(e.target.value)}
          className={`mt-1 w-full rounded-md border border-[var(--border-2)] bg-[var(--bg-elev-2)] px-3 py-2 text-[13px] outline-none ${FIELD_FOCUS}`}
        />
      </label>
      {error ? (
        <p role="alert" className="mt-3 text-[13px] text-[var(--danger-text)]">
          {error}
        </p>
      ) : null}
      <div className="mt-5 flex items-center gap-3">
        <button
          type="submit"
          disabled={busy}
          className="rounded-md bg-[var(--accent)] px-4 py-2 text-[13px] font-semibold text-[var(--on-accent)] disabled:opacity-50"
        >
          {busy ? "Opening…" : "Open walkthrough"}
        </button>
        {signedIn !== false ? null : (
          <Link
            href={`/auth?next=${encodeURIComponent("/guest")}`}
            onClick={() => stashToken(token)}
            className="text-[13px] text-[var(--text-muted)] underline hover:text-[var(--text-primary)] active:text-[var(--accent)]"
          >
            Sign in instead
          </Link>
        )}
      </div>
    </form>
  );
}
