"use client";

import React, { useEffect, useRef, useState, type ReactNode } from "react";
import { SUITE_ACCOUNT_NAME } from "@walkthrough/shared";
import {
  requestPasswordResetAction,
  resendConfirmationAction,
  signInAction,
  signInWithCompanyAction,
  signInWithOAuthAction,
  signUpAction,
} from "@/app/auth/actions";
import { Spinner } from "@/components/spinner";
import { authCallbackUrl, enabledOAuthProviders, OAUTH_PROVIDER_LABELS, type OAuthProvider } from "@/lib/auth-redirect";
import { addDesktopReturn } from "@/lib/desktop/desktop-app";
import { askForDesktopPasskey, finishDesktopPasskey, offersPasskey, passkeyErrorMessage } from "@/lib/desktop/desktop-passkey";
import type { HumanCheckWanted } from "@/lib/human-check";
import Link from "@/lib/web-runtime/link";
import { SuiteIcon } from "@/components/ui/suite-icon";
import { browserKeepsNothing, KEEPS_NOTHING_MESSAGE } from "@/vendor/survey-home/browserKeepsNothing.js";
import { withHumanCheck } from "@/vendor/survey-home/humanCheck.js";
import { iconPasskey } from "@/vendor/survey-look/suiteIcons";
import { formatAuthActionError } from "./auth-action-error";
import {
  AUTH_CARD,
  AUTH_ERROR,
  AUTH_FOOT,
  AUTH_INPUT,
  AUTH_LABEL,
  AUTH_LINK,
  AUTH_NOTE,
  AUTH_PROVIDER,
  AUTH_SUB,
  AUTH_TITLE,
} from "./auth-look";
import { EMAIL_NOT_CONFIRMED_MESSAGE } from "@/lib/auth-errors";
import { AuthSubmitButton } from "./auth-submit-button";
import { AuthTermsNote } from "./auth-terms-note";
import { OAuthProviderIcon } from "./oauth-provider-icon";
import { pageAfterSignIn, SecondStepCard, useWaitingSignIn } from "./second-step-card";
import { SignInPasswordField } from "./sign-in-form";
import { SignUpFields } from "./sign-up-fields";
import { TURNSTILE_FIELD, TurnstileWidget, turnstileSiteKey } from "./turnstile-widget";

export type AuthView = "create" | "forgot" | "company";

/** The sign-in page's address for one of its cards, with the way back. */
export function authHref(next: string, view?: AuthView): string {
  const query = new URLSearchParams();
  if (view) query.set("view", view);
  if (next !== "/") query.set("next", next);
  const text = query.toString();
  return text ? `/auth?${text}` : "/auth";
}

// How many sign-in buttons the last visit showed. Production shows two
// (Google and Microsoft), so a first visit reserves two.
const KEPT_OAUTH_COUNT = "walkthru:auth-provider-count";
const DEFAULT_OAUTH_COUNT = 2;

function keptOAuthProviderCount(): number {
  try {
    const raw = globalThis.localStorage?.getItem(KEPT_OAUTH_COUNT);
    const count = raw === null || raw === undefined ? NaN : Number(raw);
    return Number.isInteger(count) && count >= 0 && count <= 3 ? count : DEFAULT_OAUTH_COUNT;
  } catch {
    return DEFAULT_OAUTH_COUNT;
  }
}

function keepOAuthProviderCount(count: number) {
  try {
    globalThis.localStorage?.setItem(KEPT_OAUTH_COUNT, String(count));
  } catch {
    // Private mode: the next visit reserves the default.
  }
}

const RESEND_WAIT_SECONDS = 30;

/** The sign-in form's other button: it needs the same email and security check. */
const signInOrResend = (formData: FormData) =>
  formData.get("intent") === "resend" ? resendConfirmationAction(formData) : signInAction(formData);

/** "Resend confirmation email", with Survey's 30 seconds between two. */
function ResendConfirmation({ wait, busy, disabled }: { wait: boolean; busy: boolean; disabled: boolean }) {
  const [left, setLeft] = useState(wait ? RESEND_WAIT_SECONDS : 0);
  useEffect(() => {
    if (!wait) return;
    const until = Date.now() + RESEND_WAIT_SECONDS * 1000;
    const timer = window.setInterval(() => {
      const seconds = Math.max(0, Math.ceil((until - Date.now()) / 1000));
      setLeft(seconds);
      if (!seconds) window.clearInterval(timer);
    }, 500);
    return () => window.clearInterval(timer);
  }, [wait]);
  return (
    <button
      type="submit"
      name="intent"
      value="resend"
      // It sends no password, so an empty one must not stop it.
      formNoValidate
      disabled={disabled || left > 0}
      aria-busy={busy || undefined}
      className={`${AUTH_PROVIDER} mt-3 tabular-nums disabled:cursor-not-allowed aria-busy:!cursor-progress ${left > 0 ? "!text-[var(--text-off)]" : ""}`}
    >
      {busy ? "Sending…" : left > 0 ? `Resend available in ${left}s` : "Resend confirmation email"}
    </button>
  );
}

/**
 * The sign-in card: sign in, create an account, reset a password, company
 * sign-in. The /auth page shows it for links; Home shows the same card as a
 * dialog over itself (auth-dialog.tsx, KAL-1001), as Survey does.
 */
export function AuthForms({
  view,
  error,
  notice,
  justSignedUp = false,
  next,
  domain,
  oauthProviders: bootstrapOAuthProviders,
  noAccount = null,
  onView,
  answer = 0,
  titleId,
  dialog = false,
}: {
  view?: string;
  error?: string;
  /** A note that is not an error (sign-up received, reset link sent). */
  notice?: string;
  justSignedUp?: boolean;
  /** Where to go once signed in; "/" is Home. */
  next: string;
  domain?: string;
  oauthProviders?: OAuthProvider[];
  /** "Continue without an account", where it is offered. */
  noAccount?: ReactNode;
  /** In the dialog: show another card in place. */
  onView?: (view?: AuthView) => void;
  /** Goes up with each answer shown in place, so the same error twice still ends the wait. */
  answer?: number;
  titleId?: string;
  /** Inside a dialog's card, which draws the box itself. */
  dialog?: boolean;
}) {
  const Title = dialog ? "h2" : "h1";
  const card = dialog ? undefined : AUTH_CARD;
  const [typedEmail, setTypedEmail] = useState("");
  // The email typed on one card waits on the next one (Forgot password?,
  // Create an account, back), as in Survey's dialog.
  const [keptEmail, setKeptEmail] = useState("");
  const startEmail = typedEmail || keptEmail;
  const [authStateFailed, setAuthStateFailed] = useState(false);
  const [serverOAuthProviders, setServerOAuthProviders] = useState<OAuthProvider[] | null>(
    bootstrapOAuthProviders ?? null,
  );
  // Which button is waiting on the server: "form" for a form's main button,
  // else the provider pressed.
  const [busyWith, setBusyWith] = useState<string | null>(null);
  const busy = busyWith !== null;
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [challengeAttempt, setChallengeAttempt] = useState(0);

  useEffect(() => {
    setSubmitError(null);
    // An answer shown in place (a wrong password) ends the wait.
    setBusyWith(null);
  }, [view, error, notice, answer]);

  useEffect(() => {
    // That answer also used up the security check, so ask for a fresh one.
    if (answer) setChallengeAttempt((attempt) => attempt + 1);
  }, [answer]);

  useEffect(() => {
    // Back from Google or Microsoft: the browser can show this page again
    // just as it was left, spinner and all.
    const wake = (event: PageTransitionEvent) => {
      if (event.persisted) setBusyWith(null);
    };
    window.addEventListener("pageshow", wake);
    return () => window.removeEventListener("pageshow", wake);
  }, []);

  useEffect(() => {
    if (bootstrapOAuthProviders !== undefined) {
      setServerOAuthProviders(bootstrapOAuthProviders);
    }
  }, [bootstrapOAuthProviders]);

  useEffect(() => {
    // The email typed before an error or a notice is kept in a cookie.
    const keepsEmail = Boolean(error || notice);
    const needsAuthState = keepsEmail || bootstrapOAuthProviders === undefined;
    if (!keepsEmail) {
      setTypedEmail("");
    }
    if (!needsAuthState) {
      return;
    }
    let cancelled = false;
    const read = () => fetch("/api/_page-data/auth-state", { credentials: "same-origin" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled) return;
        setAuthStateFailed(!data);
        if (!data) return;
        if (keepsEmail && typeof data.typedEmail === "string") {
          setTypedEmail(data.typedEmail);
        }
        if (Array.isArray(data.oauthProviders)) {
          setServerOAuthProviders(data.oauthProviders);
        }
      })
      .catch(() => {
        if (!cancelled) setAuthStateFailed(true);
      });
    void read();
    // Opened with no connection: the Google and Microsoft buttons come with it.
    window.addEventListener("online", read);
    return () => {
      cancelled = true;
      window.removeEventListener("online", read);
    };
  }, [error, notice, bootstrapOAuthProviders]);

  const pageRef = useRef<HTMLDivElement>(null);
  const nextField = next === "/" ? null : <input type="hidden" name="next" value={next} />;
  const go = (nextView?: AuthView) => ({
    href: authHref(next, nextView),
    // The dialog changes its own card; the page follows the link.
    onClick: (event: React.MouseEvent) => {
      const typed = pageRef.current?.querySelector<HTMLInputElement>("input[type=email]");
      if (typed) setKeptEmail(typed.value.trim());
      if (!onView) return;
      event.preventDefault();
      onView(nextView);
    },
  });
  const isCreateView = view === "create";
  const isForgotView = view === "forgot";
  const isCompanyView = view === "company";
  const knownOAuthProviders = bootstrapOAuthProviders ?? serverOAuthProviders;
  const oauthProviders = knownOAuthProviders ?? enabledOAuthProviders();
  // Until the server says which sign-in buttons exist, hold their space so
  // the box does not grow when they arrive (layout shift, KAL-936). With no
  // answer there is nothing to hold it for.
  const reservedProviderSlots =
    !authStateFailed && knownOAuthProviders === null && oauthProviders.length === 0
      ? keptOAuthProviderCount()
      : 0;
  useEffect(() => {
    if (knownOAuthProviders) keepOAuthProviderCount(knownOAuthProviders.length);
  }, [knownOAuthProviders]);
  useEffect(() => {
    // As Survey: a card opens with the cursor in its first empty field. Not on
    // a touch screen, where that throws the keyboard over half the page.
    const page = pageRef.current;
    if (!page || window.matchMedia?.("(pointer: coarse), (hover: none)").matches) return;
    if (document.activeElement instanceof HTMLInputElement) return;
    const fields = [...page.querySelectorAll<HTMLInputElement>("input:not([type=hidden], [type=checkbox])")];
    (fields.find((field) => !field.value) ?? fields[0])?.focus();
  }, [view, startEmail]);
  // The desktop app: a passkey is asked for in the person's own browser, and the
  // answer opens this page again at ?view=passkey.
  const [passkeys, setPasskeys] = useState(false);
  useEffect(() => {
    let gone = false;
    void offersPasskey().then((on) => { if (!gone) setPasskeys(on); }, () => {});
    return () => { gone = true; };
  }, []);
  const backFromPasskey = view === "passkey";
  const passkeyRead = useRef(false);
  useEffect(() => {
    if (!backFromPasskey || passkeyRead.current) return;
    passkeyRead.current = true;
    const address = window.location.href;
    window.history.replaceState(window.history.state, "", authHref(next));
    setBusyWith("passkey");
    void finishDesktopPasskey(address)
      .then(async (signedIn) => {
        if (signedIn) window.location.assign(await pageAfterSignIn(next));
        else setBusyWith(null);
      })
      .catch((caught) => {
        setSubmitError(passkeyErrorMessage(caught));
        setBusyWith(null);
      });
  }, [backFromPasskey, next]);
  const signInWithPasskey = async () => {
    if (busy) return;
    setSubmitError(null);
    setBusyWith("passkey");
    try {
      const back = new URL("/auth?view=passkey", window.location.origin);
      if (next !== "/") back.searchParams.set("next", next);
      await askForDesktopPasskey(back.href);
    } catch (caught) {
      setSubmitError(passkeyErrorMessage(caught));
      setBusyWith(null);
    }
  };
  // A sign-in that still wants the code from the authenticator app (KAL-1086),
  // from this form or on the way back from Google, a company or a mail link.
  const [left, setLeft] = useState(0);
  const waiting = useWaitingSignIn(`${view} ${answer} ${left}`);
  // Set to keep no site data, a sign-in ends with the page and the form came
  // back empty with no word why.
  const [keepsNothing] = useState(() => browserKeepsNothing());
  const displayError = submitError ?? (backFromPasskey ? undefined : error) ?? (keepsNothing ? KEEPS_NOTHING_MESSAGE : undefined);
  const errorBox = displayError ? (
    <p role="alert" className={AUTH_ERROR}>
      {displayError}
    </p>
  ) : notice ? (
    <p role="status" className={AUTH_NOTE}>
      {notice}
    </p>
  ) : null;
  const backToSignIn = (
    <div className={AUTH_FOOT}>
      <Link {...go()} className={AUTH_LINK}>
        ← Back to sign in
      </Link>
      {noAccount}
    </div>
  );

  const handleActionSubmit =
    (
      action: (formData: FormData) => Promise<HumanCheckWanted | void>,
      networkFallback: string,
      serviceFallback: string,
      humanCheck = false,
    ) =>
    async (event: React.FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      if (busy) return;
      const formData = new FormData(event.currentTarget);
      if (humanCheck && turnstileSiteKey && !formData.get(TURNSTILE_FIELD)) {
        setSubmitError("Complete the security check and try again.");
        return;
      }
      const submitter = (event.nativeEvent as SubmitEvent).submitter as
        | HTMLButtonElement
        | HTMLInputElement
        | null;
      if (submitter?.name) {
        formData.set(submitter.name, submitter.value);
      }
      setSubmitError(null);
      setBusyWith(submitter?.value || "form");
      try {
        // It ends by leaving this page, so the spinner stays up until the
        // next page takes over.
        if (action === signInWithOAuthAction || action === signInWithCompanyAction) {
          await addDesktopReturn(formData, authCallbackUrl(window.location.origin, next === "/" ? undefined : next));
        }
        // The sign-in server can ask whether a person is here; the same form
        // then goes again with the pass. Google and Microsoft ask for themselves.
        const answer = action === signInWithOAuthAction ? await action(formData) : await withHumanCheck((pass) => {
          if (pass) formData.set(TURNSTILE_FIELD, pass);
          return action(formData);
        }, { action: view ?? "login", pass: String(formData.get(TURNSTILE_FIELD) ?? "") });
        if (!answer?.error) return;
        setSubmitError(answer.error.message);
        setChallengeAttempt((attempt) => attempt + 1);
        setBusyWith(null);
      } catch (caught) {
        console.error("[auth] Form action failed:", caught);
        setSubmitError(formatAuthActionError(caught, networkFallback, serviceFallback));
        if (humanCheck) setChallengeAttempt((attempt) => attempt + 1);
        setBusyWith(null);
      }
    };

  const showPasskey = passkeys && !isCreateView;

  // Read in a moment; the sign-in form would only flash by.
  if (view === "code" && waiting === undefined) return null;
  if (waiting) {
    return (
      <SecondStepCard
        waiting={waiting}
        next={next}
        dialog={dialog}
        titleId={titleId}
        onLeave={() => setLeft((count) => count + 1)}
      />
    );
  }

  return (
    <div ref={pageRef}>
      {isForgotView ? (
        <form
          onSubmit={handleActionSubmit(
            requestPasswordResetAction,
            "Could not send a reset link right now. Check your connection and try again.",
            "Could not send a reset link right now. The sign-in service is unavailable. Please try again in a moment.",
            true,
          )}
          className={card}
        >
          {nextField}
          <Title id={titleId} className={AUTH_TITLE}>Reset password</Title>
          <p className={AUTH_SUB}>
            We&apos;ll send you a password reset link
          </p>
          {errorBox}
          <label className={AUTH_LABEL} htmlFor="forgot-email">
            Email
          </label>
          <input
            id="forgot-email"
            name="email"
            type="email"
            required
            autoComplete="email"
            defaultValue={startEmail}
            placeholder="you@example.com"
            className={AUTH_INPUT}
          />
          <TurnstileWidget key={challengeAttempt} />
          <AuthSubmitButton busy={busyWith === "form"} disabled={busy} busyLabel="Sending link…">
            Send reset link
          </AuthSubmitButton>
          {backToSignIn}
        </form>
      ) : isCompanyView ? (
        <form
          onSubmit={handleActionSubmit(
            signInWithCompanyAction,
            "Could not start company sign-in right now. Check your connection and try again.",
            "Could not start company sign-in right now. The sign-in service is unavailable. Please try again in a moment.",
          )}
          className={card}
        >
          {nextField}
          <Title id={titleId} className={AUTH_TITLE}>Company sign-in</Title>
          <p className={AUTH_SUB}>
            Sign in with your company credentials
          </p>
          {errorBox}
          <label className={AUTH_LABEL} htmlFor="company-domain">
            Work email or company domain
          </label>
          <input
            id="company-domain"
            name="company"
            required
            autoComplete="email"
            placeholder="you@company.com"
            defaultValue={domain ?? ""}
            className={AUTH_INPUT}
          />
          <AuthTermsNote />
          <AuthSubmitButton busy={busyWith === "form"} disabled={busy} busyLabel="Continuing…">
            Continue with SSO
          </AuthSubmitButton>
          {backToSignIn}
        </form>
      ) : (
        <div className={card}>
          {isCreateView ? (
            <form
              onSubmit={handleActionSubmit(
                signUpAction,
                "Could not create your account right now. Check your connection and try again.",
                "Could not create your account right now. The sign-in service is unavailable. Please try again in a moment.",
                true,
              )}
            >
              {nextField}
              <Title id={titleId} className={AUTH_TITLE}>Create account</Title>
              <p className={AUTH_SUB}>
                One free {SUITE_ACCOUNT_NAME} for Survey, Walkthru and Plot
              </p>
              {errorBox}
              <SignUpFields email={startEmail} />
              <TurnstileWidget key={challengeAttempt} />
              <AuthSubmitButton busy={busyWith === "form"} disabled={busy} busyLabel="Creating account…">
                Create account
              </AuthSubmitButton>
            </form>
          ) : (
            <form
              onSubmit={handleActionSubmit(
                signInOrResend,
                "Could not sign in right now. Check your connection and try again.",
                "Could not sign in right now. The sign-in service is unavailable. Please try again in a moment.",
                true,
              )}
            >
              {nextField}
              <Title id={titleId} className={AUTH_TITLE}>{justSignedUp ? "Check your email" : "Welcome back"}</Title>
              <p className={AUTH_SUB}>
                {justSignedUp
                  ? "Verify your account to finish signing up"
                  : `Sign in to your ${SUITE_ACCOUNT_NAME}`}
              </p>
              {errorBox}
              <label className={AUTH_LABEL} htmlFor="signin-email">
                Email
              </label>
              <input
                id="signin-email"
                name="email"
                type="email"
                required
                autoComplete="email"
                defaultValue={startEmail}
                key={startEmail ? `email-${startEmail}` : "email-empty"}
                placeholder="you@example.com"
                className={AUTH_INPUT}
              />
              <SignInPasswordField forgotHref={go("forgot").href} onForgot={go("forgot").onClick} />
              <TurnstileWidget key={challengeAttempt} />
              <AuthSubmitButton busy={busyWith === "form"} disabled={busy} busyLabel="Signing in…">
                Sign in
              </AuthSubmitButton>
              {justSignedUp || error === EMAIL_NOT_CONFIRMED_MESSAGE ? (
                <ResendConfirmation
                  // Each email sent starts the wait again.
                  key={`${justSignedUp}-${answer}`}
                  wait={justSignedUp}
                  busy={busyWith === "resend"}
                  disabled={busy}
                />
              ) : null}
            </form>
          )}

          {/* "or" belongs to the buttons under it: without them
              (none set up, or the list not loaded yet) it stood alone. */}
          {oauthProviders.length || showPasskey ? (
            <div
              className="my-5 flex items-center gap-3.5 text-[12px] text-[var(--ink-muted)]"
              aria-hidden="true"
            >
              <span className="h-px flex-1 bg-[var(--rule)]" />
              or
              <span className="h-px flex-1 bg-[var(--rule)]" />
            </div>
          ) : null}

          {showPasskey ? (
            <button
              type="button"
              onClick={() => void signInWithPasskey()}
              disabled={busy}
              aria-busy={busyWith === "passkey" || undefined}
              className={`${AUTH_PROVIDER} disabled:cursor-not-allowed aria-busy:!cursor-progress`}
            >
              {busyWith === "passkey" ? <Spinner size={18} /> : <SuiteIcon icon={iconPasskey} />}
              Sign in with a passkey
            </button>
          ) : null}

          {oauthProviders.length ? (
            <form
              onSubmit={handleActionSubmit(
                signInWithOAuthAction,
                "Could not start sign-in right now. Check your connection and try again.",
                "Could not start sign-in right now. The sign-in service is unavailable. Please try again in a moment.",
              )}
            >
              {nextField}
              {oauthProviders.map((provider) => (
                <button
                  key={provider}
                  name="provider"
                  value={provider}
                  disabled={busy}
                  aria-busy={busyWith === provider || undefined}
                  className={`${AUTH_PROVIDER} disabled:cursor-not-allowed aria-busy:!cursor-progress`}
                >
                  {busyWith === provider ? <Spinner size={18} /> : <OAuthProviderIcon provider={provider} />}
                  {OAUTH_PROVIDER_LABELS[provider]}
                </button>
              ))}
            </form>
          ) : reservedProviderSlots ? (
            <div data-testid="oauth-placeholder" aria-hidden="true" className="invisible">
              <div className="my-5 flex items-center gap-3.5 text-[12px] text-[var(--ink-muted)]">
                <span className="h-px flex-1 bg-[var(--rule)]" />
                or
                <span className="h-px flex-1 bg-[var(--rule)]" />
              </div>
              {Array.from({ length: reservedProviderSlots }, (_, index) => (
                <div key={index} className={AUTH_PROVIDER} />
              ))}
            </div>
          ) : null}
          {oauthProviders.length ? <AuthTermsNote providers={oauthProviders} /> : null}
          {isCreateView ? null : (
            <p className="mt-3 text-center text-[12.5px]">
              <Link {...go("company")} className={AUTH_LINK}>
                Sign in with company SSO
              </Link>
            </p>
          )}

          <div className={AUTH_FOOT}>
            {isCreateView ? (
              <p>
                Already have an account?{" "}
                <Link {...go()} className={AUTH_LINK}>
                  Sign in
                </Link>
              </p>
            ) : (
              <p>
                Don&apos;t have an account?{" "}
                <Link {...go("create")} className={AUTH_LINK}>
                  Create an account
                </Link>
              </p>
            )}
            {noAccount}
          </div>
        </div>
      )}
    </div>
  );
}
