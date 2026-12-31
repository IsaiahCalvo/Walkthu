"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { PHONE_WEB_SHELL_GUEST_PATH, SUITE_ACCOUNT_NAME } from "@walkthrough/shared";
import { useReadAgainOnReturn } from "@/lib/read-again-on-return";
import { addWalkthroughEventListener } from "@/lib/walkthrough-events";
import { authRedirect } from "@/lib/web-runtime/action-client";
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
import { Spinner } from "@/components/spinner";
import { AccountsSignIn, signsInOnAccountsPage } from "@/components/auth/accounts-sign-in";
import { AuthForms } from "@/components/auth/auth-card";
import { SecondStepCard, useWaitingSignIn } from "@/components/auth/second-step-card";
import { formatAuthActionError } from "@/components/auth/auth-action-error";
import {
  AUTH_CARD,
  AUTH_COLUMN,
  AUTH_ERROR,
  AUTH_INPUT,
  AUTH_LABEL,
  AUTH_NO_ACCOUNT,
  AUTH_PAGE,
  AUTH_PRIMARY,
  AUTH_SUB,
  AUTH_TITLE,
} from "@/components/auth/auth-look";
import { choseNoAccount, keepNoAccountChoice } from "@/components/auth/sign-in-dialog-host";
import { DeviceTry } from "@/components/device/device-try";
import { fileIdFromLocation } from "@/components/device/file-address";
import { WalkthroughLoadFailure } from "@/components/tab-shell/walkthrough-load-failure";
import { WalkthroughMount } from "@/components/tab-shell/walkthrough-mount";
import { HomeTabContent } from "@/components/upload/home-tab-content";
import { PublicShareViewer } from "@/components/viewer/public-share-viewer";
import { GuestJoin } from "@/app/guest/guest-join";
import DeleteAccountPage from "@/app/delete-account/page";
import NotFound from "@/app/not-found";
import { acceptOrganizationInviteAction } from "@/app/actions/account-actions";
import { openResetLinkAction, updatePasswordAction } from "@/app/auth/actions";
import type { CurrentUser } from "@/lib/auth";
import {
  safeNextPath,
  type OAuthProvider,
} from "@/lib/auth-redirect";
import { gotNoAnswer, loadFailureWords } from "@/lib/desktop/desktop-app";
import { isWebFeatureOn, nightlyTitle, webReleaseChannel } from "@/lib/release-channel";
import { KAL_VOE_SUITE_URL } from "@/lib/legal-info";
import { shareTitle } from "@/lib/share-links";
import { useAccessWatch, type AccessAnswer } from "@/lib/use-access-watch";
import type { WalkthroughDetails } from "@/lib/walkthroughs";
import { QuietLoading } from "@/components/skeleton/quiet-loading";
import { BUTTON } from "@/components/upload/home/home-control-classes";
import { HomeSkeleton } from "@/components/upload/home/home-skeleton";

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
    // A Home already up holds what changed since: it only takes the fresh one.
    if (keptHome) setState((up: any) => (up?.kind === "home" && up.user?.id === user.id ? up : keptHome));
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

  // Back from a walk, Home is the same Home: it asks for what changed meanwhile.
  useEffect(() => {
    if (!user) return;
    return addWalkthroughEventListener("walkthrough.tab.activated", ({ detail }) => {
      if (detail?.kind === "home" && detail.cached) setAttempt((value) => value + 1);
    });
  }, [user]);

  // Home's first load: the real menu and title with skeleton rows (Survey's HubLoading).
  // With no account the next screen is the welcome page, so no Home first.
  if (!state) return bootstrapped && user ? <HomeSkeleton /> : <LoadingScreen />;

  // The phone app has no welcome page: with no account Home is /try.
  if (state.kind === "signed-out" && inGuestShell()) return <ShellGuestHome />;

  // Home over the files on this device, with "Welcome back" on top of it
  // (KAL-1001, E29), as Survey opens.
  if (state.kind === "signed-out") {
    const returnTo = homeReturnPath(search, projectId);
    return (
      <DeviceTry
        startWithSignIn={returnTo !== null || (!choseNoAccount() && !fileIdFromLocation(search))}
        returnTo={returnTo}
        oauthProviders={oauthProviders}
        onDismissSignIn={keepNoAccountChoice}
      />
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
      <HomeSkeleton
        onRetry={() => {
          setState(null);
          setAttempt((value) => value + 1);
        }}
      />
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
  const next = safeNextPath(useSearchParams().get("next") ?? undefined);
  const [onAccountsPage] = useState(() => signsInOnAccountsPage(next));
  if (inGuestShell()) return <ShellSignIn />;
  return onAccountsPage ? <AccountsSignIn /> : <AuthPageRoute {...props} />;
}

function AuthPageRoute({ oauthProviders }: { oauthProviders?: OAuthProvider[] } = {}) {
  const searchParams = useSearchParams();
  const error = searchParams.get("error") ?? undefined;
  const next = safeNextPath(searchParams.get("next") ?? undefined);
  const [answer, setAnswer] = useState(0);
  useEffect(() => {
    // A wrong password or a refused sign-up answers on this same page: change
    // its address without a fresh load, so what was typed stays.
    const inPlace = (dest: string) => {
      if (dest !== "/auth" && !dest.startsWith("/auth?")) return false;
      navigateTo(dest, { replace: true });
      setAnswer((count) => count + 1);
      return true;
    };
    authRedirect.inPlace = inPlace;
    return () => {
      if (authRedirect.inPlace === inPlace) authRedirect.inPlace = null;
    };
  }, []);
  return (
    <main className={AUTH_PAGE}>
      <DeviceCacheReset />
      <div className={AUTH_COLUMN}>
        <Link
          href="/"
          aria-label="Walkthru home"
          className="mb-5 inline-flex self-center rounded-[6px] p-1 text-[var(--ink)]"
        >
          <WalkthroughLogo size={24} />
        </Link>
        <AuthForms
          view={searchParams.get("view") ?? undefined}
          error={error}
          // A note that is not an error (sign-up received, reset link sent) comes in
          // ?notice=, with ?step=confirm after Create an account (Walkthu #928).
          notice={searchParams.get("notice") ?? undefined}
          justSignedUp={searchParams.get("step") === "confirm" && !error}
          next={next}
          domain={searchParams.get("domain") ?? undefined}
          oauthProviders={oauthProviders}
          answer={answer}
          // An invite or a shared page needs an account, so only plain sign-in offers it.
          noAccount={
            next === "/" ? (
              <Link href="/try" className={AUTH_NO_ACCOUNT}>
                Continue without an account
              </Link>
            ) : null
          }
        />
        <p className="mt-4 text-center text-[12px] leading-[1.5] text-[var(--ink-muted)]">
          The same {SUITE_ACCOUNT_NAME} works in Walkthru, Survey and Plot, on web and phone.
        </p>
        <AuthTrustFooter />
      </div>
    </main>
  );
}

const forgotPage = (error: string) => `/auth?view=forgot&error=${encodeURIComponent(error)}`;
const RESET_LINK_DEAD = forgotPage("That reset link has expired. Ask for a new one.");
const RESET_LINK_FAILED = forgotPage("Couldn’t open that reset link. Check your connection, then ask for a new one.");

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

  // What the reset link brought along, read once: a sign-in, or an error.
  const [link] = useState(() => new URLSearchParams(window.location.hash.slice(1)));
  const fromLink = link.has("access_token") || link.has("error");
  const opened = useRef(false);

  useEffect(() => {
    if (!fromLink || opened.current) return;
    opened.current = true;
    window.history.replaceState(window.history.state, "", window.location.pathname);
    void (async () => {
      let to = RESET_LINK_DEAD;
      if (link.has("access_token")) {
        try {
          to = (await openResetLinkAction({
            accessToken: link.get("access_token") ?? "",
            refreshToken: link.get("refresh_token") ?? "",
          })).to;
        } catch (caught) {
          console.error("[auth] Reset link failed:", caught);
          to = RESET_LINK_FAILED;
        }
      }
      // A fresh load, so the page reads who is signed in now.
      window.location.replace(to);
    })();
  }, [fromLink, link]);

  // The link worked, and the account also wants the code from its authenticator
  // app before the password may change (KAL-1086).
  const waiting = useWaitingSignIn(String(bootstrapped));
  useEffect(() => {
    if (bootstrapped && !user && !fromLink && waiting === null) navigateTo(RESET_LINK_DEAD, { replace: true });
  }, [bootstrapped, user, fromLink, waiting]);

  if (bootstrapped && !user && !fromLink && waiting) {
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
          <SecondStepCard
            waiting={waiting}
            lead={`Two-step sign-in is on for ${waiting.user.email}. Enter the code first, then choose a new password.`}
            next="/auth/update-password"
            onLeave={() => navigateTo("/auth", { replace: true })}
          />
        </div>
      </main>
    );
  }
  if (!bootstrapped || !user || fromLink) return <LoadingScreen />;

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
          "Could not save your new password right now. The account service is unavailable. Please try again in a moment.",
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
    | { status: "failed"; noAnswer: boolean }
    | {
        status: "ready";
        details: WalkthroughDetails;
        linkMeta: { createdAt: string; expiresAt: string | null };
      }
  >({ status: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/_page-data/shared/${encodeURIComponent(token)}`)
      .then(async (res) => {
        // Only the server's own "not found" means the link is gone.
        if (!res.ok && res.status !== 404) throw new Error(`The shared walk answered ${res.status}`);
        return res.ok ? res.json() : null;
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
      .catch((error) => {
        if (!cancelled) setState({ status: "failed", noAnswer: gotNoAnswer(error) });
      });
    return () => {
      cancelled = true;
    };
  }, [attempt, token]);

  const ready = state.status === "ready";
  const check = useMemo(() => (ready ? () => checkShareLink(token) : null), [ready, token]);
  const linkEnded = useAccessWatch(check);

  if (state.status === "loading") return <LoadingScreen />;
  if (state.status === "not-found" || linkEnded) return <NotFound />;
  if (state.status === "failed") {
    return (
      <WalkthroughLoadFailure
        // A guest can't keep a walk on this device, so it isn't offered here.
        title={state.noAnswer && navigator.onLine === false ? "You’re offline" : "Couldn’t load walkthrough"}
        message={
          !state.noAnswer
            ? "The problem may be on our side. Try again in a minute."
            : navigator.onLine === false
              ? "It opens by itself when you’re back online."
              : "We can’t reach the server. Check your connection and try again."
        }
        onRetry={() => {
          setState({ status: "loading" });
          setAttempt((value) => value + 1);
        }}
      />
    );
  }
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
    | { status: "failed"; noAnswer: boolean }
    | {
        status: "ready";
        details: WalkthroughDetails;
        linkMeta: { createdAt: string; expiresAt: string | null };
      }
  >({ status: "loading" });
  const [attempt, setAttempt] = useState(0);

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
          return;
        }
        if (cancelled) return;
        if (data?.movedTo) {
          navigateTo(data.movedTo, { replace: true });
          return;
        }
        if (!res.ok && res.status !== 404) {
          setState({ status: "failed", noAnswer: false });
          return;
        }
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
        if (!cancelled) setState({ status: "failed", noAnswer: true });
      });
    return () => {
      cancelled = true;
    };
  }, [attempt, projectId, walkthroughId]);

  if (state.status === "loading") return <LoadingScreen />;
  if (state.status === "not-found") return <NotFound />;
  if (state.status === "failed") {
    return (
      <WalkthroughLoadFailure
        {...loadFailureWords(state.noAnswer, {
          title: "Couldn’t load walkthrough",
          message: "The problem may be on our side. Try again in a minute.",
        })}
        onRetry={() => {
          setState({ status: "loading" });
          setAttempt((value) => value + 1);
        }}
      />
    );
  }
  return (
    <PublicShareViewer
      initialData={state.details}
      mode="readonly"
      // Opened through the project: no link, so no link dates in the bar.
      shareCreatedAt={null}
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
          "Could not accept this invite right now. The invite service is unavailable. Please try again in a moment.",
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

export function TryRoute({ signedIn, oauthProviders }: { signedIn: boolean; oauthProviders?: OAuthProvider[] }) {
  useEffect(() => {
    document.title = "Try Walkthru";
  }, []);

  return <DeviceTry signedIn={signedIn} oauthProviders={oauthProviders} />;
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
