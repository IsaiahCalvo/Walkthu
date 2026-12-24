"use client";

import { TURNSTILE_FIELD, TurnstileWidget, turnstileSiteKey } from "@/components/auth/turnstile-widget";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { PHONE_WEB_SHELL_GUEST_PATH, SUITE_ACCOUNT_NAME } from "@walkthrough/shared";
import { useReadAgainOnReturn } from "@/lib/read-again-on-return";
import { ServerActionError } from "@/lib/web-runtime/action-client";
import Link from "@/lib/web-runtime/link";
import {
  navigateTo,
  useRouterLocation,
  useSearchParams,
} from "@/lib/web-runtime/navigation";
import { WalkthroughLogo } from "@/components/brand/WalkthroughLogo";
import { SuiteAuthTrustFooter as AuthTrustFooter } from "@/components/auth/auth-trust-footer";
import { askShellToSignIn, inGuestShell } from "@/lib/native-shell-session";
import { walkthroughReturnPath } from "@/lib/walkthrough-return-path";
import { homeReturnPath } from "./home-return-path";
import { ImportTransfer } from "@/app/import/import-transfer";
import { importSignInHref } from "@/lib/suite/import-link";
import { DeviceCacheReset } from "@/components/device-cache-reset";
import { NewPasswordFields } from "@/components/auth/new-password-fields";
import { AuthSubmitButton } from "@/components/auth/auth-submit-button";
import { AuthTermsNote } from "@/components/auth/auth-terms-note";
import { SignUpFields } from "@/components/auth/sign-up-fields";
import { SignInPasswordField } from "@/components/auth/sign-in-form";
import { Spinner } from "@/components/spinner";
import { OAuthProviderIcon } from "@/components/auth/oauth-provider-icon";
import {
  AUTH_CARD,
  AUTH_COLUMN,
  AUTH_ERROR,
  AUTH_FOOT,
  AUTH_INPUT,
  AUTH_LABEL,
  AUTH_LINK,
  AUTH_NOTE,
  AUTH_PAGE,
  AUTH_PRIMARY,
  AUTH_PROVIDER,
  AUTH_SUB,
  AUTH_TITLE,
} from "@/components/auth/auth-look";
import { DeviceTry } from "@/components/device/device-try";
import { WalkthroughMount } from "@/components/tab-shell/walkthrough-mount";
import { HomeTabContent } from "@/components/upload/home-tab-content";
import { PublicShareViewer } from "@/components/viewer/public-share-viewer";
import { GuestJoin } from "@/app/guest/guest-join";
import DeleteAccountPage from "@/app/delete-account/page";
import NotFound from "@/app/not-found";
import { acceptOrganizationInviteAction } from "@/app/actions/account-actions";
import {
  requestPasswordResetAction,
  signInAction,
  signInWithCompanyAction,
  signInWithOAuthAction,
  signUpAction,
  updatePasswordAction,
} from "@/app/auth/actions";
import type { CurrentUser } from "@/lib/auth";
import {
  enabledOAuthProviders,
  OAUTH_PROVIDER_LABELS,
  safeNextPath,
  signInWaysText,
  type OAuthProvider,
} from "@/lib/auth-redirect";
import { isWebFeatureOn, nightlyTitle, webReleaseChannel } from "@/lib/release-channel";
import { KAL_VOE_SUITE_URL } from "@/lib/legal-info";
import { shareTitle } from "@/lib/share-links";
import { useAccessWatch, type AccessAnswer } from "@/lib/use-access-watch";
import { WALKTHRU_INTRO, WALKTHRU_TAGLINE } from "@/lib/walkthru-words";
import type { WalkthroughDetails } from "@/lib/walkthroughs";
import { QuietLoading } from "@/components/skeleton/quiet-loading";
import { BUTTON } from "@/components/upload/home/home-control-classes";
import { HomeSkeleton } from "@/components/upload/home/home-skeleton";

function formatAuthActionError(
  caught: unknown,
  networkFallback: string,
  serviceFallback: string,
): string {
  if (caught instanceof ServerActionError && typeof caught.status === "number") {
    return serviceFallback;
  }
  return networkFallback;
}

// Survey's quiet line (QuietLoading, KAL-850): "Loading…" in 13px grey that
// waits 300ms, then fades in, so a fast load shows nothing.
function LoadingScreen() {
  return (
    <main className="relative h-full bg-[var(--bg-canvas-deep)]">
      <QuietLoading />
    </main>
  );
}

const KEPT_HOME = "walkthru.home.data.v1:";

/** The last Home answer kept for this account, if it was a full Home. */
export function readKeptHome(userId: string): any | null {
  try {
    const raw = globalThis.localStorage?.getItem(KEPT_HOME + userId);
    const data = raw ? JSON.parse(raw) : null;
    return data?.kind === "home" && Array.isArray(data.walkthroughs) && data.user?.id === userId ? data : null;
  } catch {
    return null;
  }
}

export function keepHome(userId: string, data: any) {
  try {
    if (data?.kind === "home" && Array.isArray(data.walkthroughs) && data.user?.id === userId) {
      globalThis.localStorage?.setItem(KEPT_HOME + userId, JSON.stringify(data));
    } else {
      globalThis.localStorage?.removeItem(KEPT_HOME + userId);
    }
  } catch {
    // Storage full or blocked: Home still loads, only not at once.
  }
}

function ShellGuestHome() {
  useEffect(() => navigateTo(PHONE_WEB_SHELL_GUEST_PATH, { replace: true }), []);
  return <LoadingScreen />;
}

export function HomeRoute({
  user,
  bootstrapped = true,
  projectId,
  oauthProviders,
}: {
  user: CurrentUser | null;
  bootstrapped?: boolean;
  projectId?: string;
  oauthProviders?: OAuthProvider[];
}) {
  const { refreshNonce, search } = useRouterLocation();
  const [state, setState] = useState<any>(
    !bootstrapped ? null : user ? null : { kind: "signed-out" },
  );
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!bootstrapped) {
      setState(null);
      return;
    }
    if (!user) {
      setState({ kind: "signed-out" });
      return;
    }
    let cancelled = false;
    // Home shows at once, as Survey's does (KAL-917): this account's last
    // Home (documents, templates) is drawn first and the fresh one replaces
    // it when it comes. Offline, the kept one stays up.
    const keptHome = readKeptHome(user.id);
    if (keptHome) setState(keptHome);
    fetch("/api/_page-data/home", { credentials: "same-origin" })
      // A 503 (sign-in service stall) is no answer: keep the kept Home.
      .then((res) => {
        if (!res.ok) throw new Error(`Home answered ${res.status}`);
        return res.json();
      })
      .then((data) => {
        if (cancelled) return;
        if (data?.kind === "guest-redirect" && typeof data.redirectTo === "string") {
          navigateTo(data.redirectTo, { replace: true });
          return;
        }
        keepHome(user.id, data);
        setState(data);
      })
      .catch(() => {
        if (!cancelled && !keptHome) setState({ kind: "error" });
      });
    return () => {
      cancelled = true;
    };
  }, [attempt, bootstrapped, user, refreshNonce]);

  // Not a router refresh: that asks who is signed in again, and a bad line
  // right after sleep would draw the signed-out page.
  useReadAgainOnReturn(() => setAttempt((value) => value + 1), Boolean(user));

  // Home's first load: the real menu and title with skeleton rows (Survey's HubLoading).
  // With no account the next screen is the welcome page, so no Home first.
  if (!state) return bootstrapped && user ? <HomeSkeleton /> : <LoadingScreen />;

  // The phone app has no welcome page: with no account Home is /try.
  if (state.kind === "signed-out" && inGuestShell()) return <ShellGuestHome />;

  if (state.kind === "signed-out") {
    const destination = homeReturnPath(search, projectId);
    const next = destination ? encodeURIComponent(destination) : null;
    return (
      <main className={AUTH_PAGE}>
        <div className={AUTH_COLUMN}>
          <div className="mb-5 inline-flex self-center p-1 text-[var(--ink)]">
            <WalkthroughLogo size={24} />
          </div>
          <section className={AUTH_CARD}>
            <h1 className={AUTH_TITLE}>{WALKTHRU_TAGLINE}</h1>
            <p className={AUTH_SUB}>{WALKTHRU_INTRO}</p>
            <Link href={next ? `/auth?next=${next}` : "/auth"} className={AUTH_PRIMARY} data-state-control>
              Sign in
            </Link>
            <Link href={next ? `/auth?view=create&next=${next}` : "/auth?view=create"} className={AUTH_PROVIDER} data-state-control>
              Create account
            </Link>
            <div className={AUTH_FOOT}>
              <p>
                Just need to mark up a PDF?{" "}
                <Link href="/try" className={AUTH_LINK}>
                  Try it with no account
                </Link>
              </p>
            </div>
          </section>
          <p className="mt-4 text-center text-[12px] leading-[1.5] text-[var(--ink-muted)]">
            Sign in to your {SUITE_ACCOUNT_NAME} with{" "}
            {signInWaysText(oauthProviders ?? enabledOAuthProviders())}.
          </p>
          <AuthTrustFooter />
        </div>
      </main>
    );
  }

  if (state.kind === "guest-ended") {
    return (
      <main className="flex h-full items-center justify-center bg-[var(--bg-canvas-deep)] px-5 text-[var(--text-primary)]">
        <section className="w-full max-w-md rounded-lg border border-[var(--border-1)] bg-[var(--bg-elev-1)] p-6">
          <h1 className="text-xl font-semibold">Your guest link has ended</h1>
          <p className="mt-3 text-[13px] leading-6 text-[var(--text-muted)]">
            Ask the person who shared it for a new link.
          </p>
          <Link href="/auth" className={`${AUTH_PRIMARY} pointer-coarse:min-h-11`} data-state-control>
            Sign in
          </Link>
        </section>
      </main>
    );
  }

  if (state.kind === "error") {
    return (
      <main className="flex h-full flex-col items-center justify-center gap-3 bg-[var(--bg-canvas)] px-5 text-center text-[13px] text-[var(--text-muted)]">
        <p role="alert">Could not load your documents.</p>
        <button
          type="button"
          className={BUTTON}
          onClick={() => {
            setState(null);
            setAttempt((value) => value + 1);
          }}
        >
          Try again
        </button>
      </main>
    );
  }

  return (
    <HomeTabContent routeProjectId={projectId}
      initialUpdatedAtReferenceTimeMs={state.initialUpdatedAtReferenceTimeMs}
      user={state.user}
      walkthroughs={state.walkthroughs}
      initialWalkthroughPageInfo={state.initialWalkthroughPageInfo}
      templates={state.templates}
      initialWorkspace={null}
    />
  );
}

export function WalkthroughDetailRoute({
  walkthroughId,
  user,
  bootstrapped,
}: {
  walkthroughId: string;
  user: CurrentUser | null;
  bootstrapped: boolean;
}) {
  const { pathname, search } = useRouterLocation();
  useEffect(() => {
    if (bootstrapped && !user) {
      const next = walkthroughReturnPath(walkthroughId, new URLSearchParams(search), pathname);
      navigateTo(`/auth?next=${encodeURIComponent(next)}`, {
        replace: true,
      });
    }
  }, [bootstrapped, user, walkthroughId, pathname, search]);

  if (!bootstrapped || !user) return <LoadingScreen />;
  return <WalkthroughMount walkthroughId={walkthroughId} />;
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

/**
 * /auth in the phone app with no account: native shows its own sign-in over
 * Home, and the page the person was sent from is behind it.
 */
function ShellSignIn() {
  const nextParam = useSearchParams().get("next") ?? undefined;
  const next = safeNextPath(nextParam);
  useEffect(() => {
    askShellToSignIn(next === "/" ? null : next);
    navigateTo(PHONE_WEB_SHELL_GUEST_PATH, { replace: true });
  }, [next]);
  return <LoadingScreen />;
}

export function AuthRoute(props: { oauthProviders?: OAuthProvider[] } = {}) {
  return inGuestShell() ? <ShellSignIn /> : <AuthPageRoute {...props} />;
}

function AuthPageRoute({
  oauthProviders: bootstrapOAuthProviders,
}: {
  oauthProviders?: OAuthProvider[];
} = {}) {
  const searchParams = useSearchParams();
  const error = searchParams.get("error") ?? undefined;
  // A note that is not an error (sign-up received, reset link sent) comes in
  // ?notice=, with ?step=confirm after Create an account (Walkthu #928).
  const notice = searchParams.get("notice") ?? undefined;
  const justSignedUp = searchParams.get("step") === "confirm" && !error;
  const view = searchParams.get("view") ?? undefined;
  const nextParam = searchParams.get("next") ?? undefined;
  const domain = searchParams.get("domain") ?? undefined;
  const [typedEmail, setTypedEmail] = useState("");
  const [serverOAuthProviders, setServerOAuthProviders] = useState<OAuthProvider[] | null>(
    bootstrapOAuthProviders ?? null,
  );
  // Which button is waiting on the server: "form" for a form's main button,
  // else the provider pressed.
  const [busyWith, setBusyWith] = useState<string | null>(null);
  const busy = busyWith !== null;
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    setSubmitError(null);
  }, [view, error, notice]);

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
    fetch("/api/_page-data/auth-state", { credentials: "same-origin" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data) return;
        if (keepsEmail && typeof data.typedEmail === "string") {
          setTypedEmail(data.typedEmail);
        }
        if (Array.isArray(data.oauthProviders)) {
          setServerOAuthProviders(data.oauthProviders);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [error, notice, bootstrapOAuthProviders]);

  const next = safeNextPath(nextParam);
  const nextField = next === "/" ? null : <input type="hidden" name="next" value={next} />;
  const authHref = (nextView?: "create" | "forgot" | "company") => {
    const query = new URLSearchParams();
    if (nextView) query.set("view", nextView);
    if (next !== "/") query.set("next", next);
    const text = query.toString();
    return text ? `/auth?${text}` : "/auth";
  };
  const isCreateView = view === "create";
  const isForgotView = view === "forgot";
  const isCompanyView = view === "company";
  const knownOAuthProviders = bootstrapOAuthProviders ?? serverOAuthProviders;
  const oauthProviders = knownOAuthProviders ?? enabledOAuthProviders();
  // Until the server says which sign-in buttons exist, hold their space so
  // the box does not grow when they arrive (layout shift, KAL-936).
  const reservedProviderSlots =
    knownOAuthProviders === null && oauthProviders.length === 0
      ? keptOAuthProviderCount()
      : 0;
  useEffect(() => {
    if (knownOAuthProviders) keepOAuthProviderCount(knownOAuthProviders.length);
  }, [knownOAuthProviders]);
  const [challengeAttempt, setChallengeAttempt] = useState(0);
  const pageRef = useRef<HTMLElement>(null);
  useEffect(() => {
    // As Survey: a card opens with the cursor in its first empty field. Not on
    // a touch screen, where that throws the keyboard over half the page.
    const page = pageRef.current;
    if (!page || window.matchMedia?.("(pointer: coarse)").matches) return;
    if (document.activeElement instanceof HTMLInputElement) return;
    const fields = [...page.querySelectorAll<HTMLInputElement>("input:not([type=hidden], [type=checkbox])")];
    (fields.find((field) => !field.value) ?? fields[0])?.focus();
  }, [view, typedEmail]);
  const displayError = submitError ?? error;
  const errorBox = displayError ? (
    <p role="alert" className={AUTH_ERROR}>
      {displayError}
    </p>
  ) : notice ? (
    <p role="status" className={AUTH_NOTE}>
      {notice}
    </p>
  ) : null;
  // An invite or a shared page needs an account, so only plain sign-in offers it.
  const goOnWithNoAccount =
    next === "/" ? (
      <Link
        href="/try"
        className="p-2 text-[12px] text-[var(--ink-muted)] transition-colors duration-[var(--motion-state)] ease-[var(--ease-state)] hover:text-[var(--ink-soft)]"
      >
        Continue without an account
      </Link>
    ) : null;
  const backToSignIn = (
    <div className={AUTH_FOOT}>
      <Link href={authHref()} className={AUTH_LINK}>
        ← Back to sign in
      </Link>
      {goOnWithNoAccount}
    </div>
  );

  const handleActionSubmit =
    (
      action: (formData: FormData) => Promise<void>,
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
        await action(formData);
      } catch (caught) {
        console.error("[auth] Form action failed:", caught);
        setSubmitError(formatAuthActionError(caught, networkFallback, serviceFallback));
        if (humanCheck) setChallengeAttempt((attempt) => attempt + 1);
        setBusyWith(null);
      }
    };

  return (
    <main ref={pageRef} className={AUTH_PAGE}>
      <DeviceCacheReset />
      <div className={AUTH_COLUMN}>
        <Link
          href="/"
          aria-label="Walkthru home"
          className="mb-5 inline-flex self-center rounded-[6px] p-1 text-[var(--ink)]"
        >
          <WalkthroughLogo size={24} />
        </Link>

        {isForgotView ? (
          <form
            onSubmit={handleActionSubmit(
              requestPasswordResetAction,
              "Could not send a reset link right now. Check your connection and try again.",
              "Could not send a reset link right now. The sign-in service is unavailable—please try again in a moment.",
              true,
            )}
            className={AUTH_CARD}
          >
            {nextField}
            <h1 className={AUTH_TITLE}>Reset password</h1>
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
              "Could not start company sign-in right now. The sign-in service is unavailable—please try again in a moment.",
            )}
            className={AUTH_CARD}
          >
            {nextField}
            <h1 className={AUTH_TITLE}>Company sign-in</h1>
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
          <div className={AUTH_CARD}>
            {isCreateView ? (
              <form
                onSubmit={handleActionSubmit(
                  signUpAction,
                  "Could not create your account right now. Check your connection and try again.",
                  "Could not create your account right now. The sign-in service is unavailable—please try again in a moment.",
                  true,
                )}
              >
                {nextField}
                <h1 className={AUTH_TITLE}>Create account</h1>
                <p className={AUTH_SUB}>
                  One free {SUITE_ACCOUNT_NAME} for Survey, Walkthru and Plot
                </p>
                {errorBox}
                <SignUpFields />
                <TurnstileWidget key={challengeAttempt} />
                <AuthSubmitButton busy={busyWith === "form"} disabled={busy} busyLabel="Creating account…">
                  Create account
                </AuthSubmitButton>
              </form>
            ) : (
              <form
                onSubmit={handleActionSubmit(
                  signInAction,
                  "Could not sign in right now. Check your connection and try again.",
                  "Could not sign in right now. The sign-in service is unavailable—please try again in a moment.",
                  true,
                )}
              >
                {nextField}
                <h1 className={AUTH_TITLE}>{justSignedUp ? "Check your email" : "Welcome back"}</h1>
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
                  defaultValue={typedEmail}
                  key={typedEmail ? `email-${typedEmail}` : "email-empty"}
                  placeholder="you@example.com"
                  className={AUTH_INPUT}
                />
                <SignInPasswordField forgotHref={authHref("forgot")} />
                <TurnstileWidget key={challengeAttempt} />
                <AuthSubmitButton busy={busyWith === "form"} disabled={busy} busyLabel="Signing in…">
                  Sign in
                </AuthSubmitButton>
              </form>
            )}

            {/* "or" belongs to the Google and Microsoft buttons: without them
                (none set up, or the list not loaded yet) it stood alone. */}
            {oauthProviders.length ? (
              <div
                className="my-5 flex items-center gap-3.5 text-[12px] text-[var(--ink-muted)]"
                aria-hidden="true"
              >
                <span className="h-px flex-1 bg-[var(--rule)]" />
                or
                <span className="h-px flex-1 bg-[var(--rule)]" />
              </div>
            ) : null}

            {oauthProviders.length ? (
              <form
                onSubmit={handleActionSubmit(
                  signInWithOAuthAction,
                  "Could not start sign-in right now. Check your connection and try again.",
                  "Could not start sign-in right now. The sign-in service is unavailable—please try again in a moment.",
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
                    {busyWith === provider ? <Spinner size={16} /> : <OAuthProviderIcon provider={provider} />}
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
                <Link href={authHref("company")} className={AUTH_LINK}>
                  Sign in with company SSO
                </Link>
              </p>
            )}

            <div className={AUTH_FOOT}>
              {isCreateView ? (
                <p>
                  Already have an account?{" "}
                  <Link href={authHref()} className={AUTH_LINK}>
                    Sign in
                  </Link>
                </p>
              ) : (
                <p>
                  Don&apos;t have an account?{" "}
                  <Link href={authHref("create")} className={AUTH_LINK}>
                    Create an account
                  </Link>
                </p>
              )}
              {goOnWithNoAccount}
            </div>
          </div>
        )}
        <p className="mt-4 text-center text-[12px] leading-[1.5] text-[var(--ink-muted)]">
          The same {SUITE_ACCOUNT_NAME} works in Walkthru, Survey and Plot, on web and phone.
        </p>
        <AuthTrustFooter />
      </div>
    </main>
  );
}

export function UpdatePasswordRoute({
  user,
  bootstrapped,
}: {
  user: CurrentUser | null;
  bootstrapped: boolean;
}) {
  const searchParams = useSearchParams();
  const error = searchParams.get("error") ?? undefined;
  const [busy, setBusy] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    setSubmitError(null);
  }, [error]);

  useEffect(() => {
    if (bootstrapped && !user) {
      navigateTo(
        `/auth?view=forgot&error=${encodeURIComponent(
          "That reset link has expired. Ask for a new one.",
        )}`,
        { replace: true },
      );
    }
  }, [bootstrapped, user]);

  if (!bootstrapped || !user) return <LoadingScreen />;

  const displayError = submitError ?? error;

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    setSubmitError(null);
    setBusy(true);
    try {
      await updatePasswordAction(new FormData(event.currentTarget));
    } catch (caught) {
      console.error("[auth] Update password failed:", caught);
      setSubmitError(
        formatAuthActionError(
          caught,
          "Could not save your new password right now. Check your connection and try again.",
          "Could not save your new password right now. The account service is unavailable—please try again in a moment.",
        ),
      );
      setBusy(false);
    }
  };

  return (
    <main className={AUTH_PAGE}>
      <div className={AUTH_COLUMN}>
        <Link
          href="/"
          aria-label="Walkthru home"
          className="mb-5 inline-flex self-center rounded-[6px] p-1 text-[var(--ink)]"
        >
          <WalkthroughLogo size={24} />
        </Link>
        <form onSubmit={handleSubmit} className={AUTH_CARD}>
          <h1 className={AUTH_TITLE}>Choose a new password</h1>
          <p className={AUTH_SUB}>For {user.email}.</p>
          {displayError ? (
            <p role="alert" className={AUTH_ERROR}>
              {displayError}
            </p>
          ) : null}
          <NewPasswordFields
            idPrefix="new"
            label="New password"
            confirmLabel="Type it again"
            email={user.email ?? ""}
            inputClassName={AUTH_INPUT}
            labelClassName={AUTH_LABEL}
          />
          <AuthSubmitButton busy={busy} busyLabel="Saving…">
            Save password
          </AuthSubmitButton>
        </form>
      </div>
    </main>
  );
}

async function checkShareLink(token: string): Promise<AccessAnswer> {
  const res = await fetch(`/api/_page-data/shared/${encodeURIComponent(token)}/check`, {
    cache: "no-store",
  });
  if (!res.ok) return "unknown";
  const data = (await res.json()) as { open?: boolean };
  return data.open === false ? "ended" : data.open === true ? "open" : "unknown";
}

export function SharedWalkthroughRoute({ token }: { token: string }) {
  const [state, setState] = useState<
    | { status: "loading" }
    | { status: "not-found" }
    | {
        status: "ready";
        details: WalkthroughDetails;
        linkMeta: { createdAt: string; expiresAt: string | null };
      }
  >({ status: "loading" });

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/_page-data/shared/${encodeURIComponent(token)}`)
      .then(async (res) => {
        if (!res.ok) return null;
        return res.json();
      })
      .then((data) => {
        if (cancelled) return;
        if (!data?.details) {
          setState({ status: "not-found" });
          return;
        }
        document.title = shareTitle(
          data.details.name,
          webReleaseChannel() === "nightly",
        );
        setState({
          status: "ready",
          details: data.details,
          linkMeta: data.linkMeta,
        });
      })
      .catch(() => {
        if (!cancelled) setState({ status: "not-found" });
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  const ready = state.status === "ready";
  const check = useMemo(() => (ready ? () => checkShareLink(token) : null), [ready, token]);
  const linkEnded = useAccessWatch(check);

  if (state.status === "loading") return <LoadingScreen />;
  if (state.status === "not-found" || linkEnded) return <NotFound />;
  return (
    <PublicShareViewer
      initialData={state.details}
      mode="readonly"
      shareCreatedAt={state.linkMeta.createdAt}
      shareExpiresAt={state.linkMeta.expiresAt}
    />
  );
}

export function SurveyProjectWalkRoute({
  projectId,
  walkthroughId,
}: {
  projectId: string;
  walkthroughId: string;
}) {
  const [state, setState] = useState<
    | { status: "loading" }
    | { status: "not-found" }
    | {
        status: "ready";
        details: WalkthroughDetails;
        linkMeta: { createdAt: string; expiresAt: string | null };
      }
  >({ status: "loading" });

  useEffect(() => {
    let cancelled = false;
    fetch(
      `/api/_page-data/survey-project-walk/${encodeURIComponent(projectId)}/${encodeURIComponent(walkthroughId)}`,
      { credentials: "same-origin" },
    )
      .then(async (res) => {
        const data = await res.json().catch(() => null);
        if (res.status === 401 && data?.redirectTo) {
          navigateTo(data.redirectTo, { replace: true });
          return null;
        }
        return res.ok ? data : null;
      })
      .then((data) => {
        if (cancelled) return;
        if (!data?.details) {
          setState({ status: "not-found" });
          return;
        }
        document.title = shareTitle(
          data.details.name,
          webReleaseChannel() === "nightly",
        );
        setState({
          status: "ready",
          details: data.details,
          linkMeta: data.linkMeta,
        });
      })
      .catch(() => {
        if (!cancelled) setState({ status: "not-found" });
      });
    return () => {
      cancelled = true;
    };
  }, [projectId, walkthroughId]);

  if (state.status === "loading") return <LoadingScreen />;
  if (state.status === "not-found") return <NotFound />;
  return (
    <PublicShareViewer
      initialData={state.details}
      mode="readonly"
      shareCreatedAt={state.linkMeta.createdAt}
      shareExpiresAt={state.linkMeta.expiresAt}
    />
  );
}

export function InviteRoute({
  token,
  user,
}: {
  token: string;
  user: CurrentUser | null;
}) {
  const searchParams = useSearchParams();
  const [message, setMessage] = useState<string | null>(
    searchParams.get("message"),
  );
  const [busy, setBusy] = useState(false);
  const invitePath = `/invites/${encodeURIComponent(token)}`;
  const buttonClassName =
    "inline-flex h-10 items-center rounded-md bg-[var(--accent)] px-4 text-[13px] font-semibold text-[var(--on-accent)]";
  // A quiet second button; the shared state rules give it hover and press.
  const ghostButtonClassName =
    "inline-flex h-10 items-center rounded-md border border-[var(--edge)] px-4 text-[13px] font-semibold text-[var(--text-primary)]";

  useEffect(() => {
    const title = "Join a Company · Walkthru";
    document.title = webReleaseChannel() === "nightly" ? nightlyTitle(title) : title;
  }, []);

  const handleAccept = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setMessage(null);
    setBusy(true);
    try {
      const result = await acceptOrganizationInviteAction(token);
      if (!result.ok) {
        setMessage(result.reason);
        return;
      }
      navigateTo("/?section=settings&invite=accepted");
    } catch (caught) {
      console.error("[auth] Accept invite failed:", caught);
      setMessage(
        formatAuthActionError(
          caught,
          "Could not accept this invite right now. Check your connection and try again.",
          "Could not accept this invite right now. The invite service is unavailable—please try again in a moment.",
        ),
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="flex min-h-full items-center justify-center bg-[var(--bg-canvas-deep)] px-5 text-[var(--text-primary)]">
      <section className="w-full max-w-md rounded-lg border border-[var(--border-1)] bg-[var(--bg-elev-1)] p-6">
        <p className="text-[13px] font-semibold text-[var(--accent)]">Walkthru</p>
        <h1 className="mt-3 text-2xl font-semibold">Join a Company</h1>
        <p className="mt-3 text-[13px] leading-6 text-[var(--text-muted)]">
          {user
            ? "Accept to join the Company that invited you. It only works for the email the invite went to."
            : "Sign in, or make a free account, with the email the invite went to. You'll come back here to accept."}
        </p>
        {user?.email ? (
          <p className="mt-3 text-[13px] text-[var(--text-secondary)]">
            Signed in as {user.email}
          </p>
        ) : null}
        {message ? (
          <div
            role="alert"
            className="mt-4 rounded-md border border-[var(--border-1)] px-3 py-2 text-[13px] text-[var(--text-secondary)]"
          >
            {message}
          </div>
        ) : null}
        {user ? (
          <form onSubmit={handleAccept} className="mt-6">
            <button
              type="submit"
              disabled={busy}
              aria-busy={busy || undefined}
              className={`${buttonClassName} relative disabled:cursor-not-allowed aria-busy:!cursor-progress`}
            >
              {/* The spinner takes the words' place, so the button keeps its size. */}
              <span className={busy ? "opacity-0" : undefined}>Accept invite</span>
              {busy ? (
                <span className="absolute inset-0 flex items-center justify-center">
                  <Spinner
                    color="var(--on-accent)"
                    className="[--spinner-track:color-mix(in_srgb,var(--on-accent)_30%,transparent)]"
                  />
                </span>
              ) : null}
            </button>
          </form>
        ) : (
          <div className="mt-6 flex flex-wrap items-center gap-2">
            <Link
              href={`/auth?next=${encodeURIComponent(invitePath)}`}
              className={buttonClassName}
            >
              Sign in to accept
            </Link>
            {/* No account yet: make one with the invited email, then come back. */}
            <Link
              href={`/auth?view=create&next=${encodeURIComponent(invitePath)}`}
              className={ghostButtonClassName}
            >
              Create account
            </Link>
          </div>
        )}
      </section>
    </main>
  );
}

export function GuestRoute() {
  useEffect(() => {
    const title = "Join as a guest · Walkthru";
    document.title = webReleaseChannel() === "nightly" ? nightlyTitle(title) : title;
  }, []);

  return (
    <main className="flex min-h-full items-center justify-center bg-[var(--bg-canvas-deep)] px-5 text-[var(--text-primary)]">
      {isWebFeatureOn("guest-edit-links") ? (
        <GuestJoin />
      ) : (
        <p className="text-[13px] text-[var(--text-muted)]">
          Guest links are not on in this version.
        </p>
      )}
    </main>
  );
}

export function TryRoute({ signedIn }: { signedIn: boolean }) {
  useEffect(() => {
    document.title = "Try Walkthru";
  }, []);

  return <DeviceTry signedIn={signedIn} />;
}

/**
 * Walkthru's own /privacy and /terms open the suite's one Privacy Policy and
 * Terms, the same pages the sign-in footer links to, so an old link never
 * shows an older text (#1081).
 */
export function SuiteLegalRoute({ page }: { page: "privacy" | "terms" }) {
  useEffect(() => {
    window.location.replace(`${KAL_VOE_SUITE_URL}/${page}`);
  }, [page]);
  return <LoadingScreen />;
}

/** How to delete an account, signed in or not: the app stores link here (KAL-884). */
export function DeleteAccountRoute() {
  useEffect(() => {
    document.title = "Delete your account · Walkthru";
  }, []);
  return <DeleteAccountPage />;
}

/** Settings is a dialog over Home; older links and emails say /settings (#1028). */
export function SettingsAliasRoute() {
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    params.set("section", "settings");
    navigateTo(`/?${params}`, { replace: true });
  }, []);
  return <LoadingScreen />;
}

export function NotFoundRoute() {
  return <NotFound />;
}

export function SuiteImportRoute({ user, bootstrapped }: {
  user: CurrentUser | null;
  bootstrapped: boolean;
}) {
  const params = useSearchParams();
  const projectId = params.get("project") ?? "";
  const transferId = params.get("transfer") ?? "";
  const plotJobId = params.get("plotJob") ?? "";
  const signedIn = Boolean(user && !user.isGuest);

  useEffect(() => {
    if (bootstrapped && !signedIn) navigateTo(importSignInHref(projectId, transferId, plotJobId), { replace: true });
  }, [bootstrapped, plotJobId, projectId, signedIn, transferId]);

  if (!bootstrapped || !user || user.isGuest) return <LoadingScreen />;
  return <ImportTransfer projectId={projectId} transferId={transferId} plotJobId={plotJobId} userId={user.id} />;
}
