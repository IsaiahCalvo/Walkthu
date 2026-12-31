"use client";

import { keepOnlyFileListsOf } from "@/lib/file-lists";
import { getPublicSupabaseEnv } from "@/lib/env";
import { SharePasswordGate } from "@/components/viewer/share-password-gate";
import { browserAuthCookies, readBrowserAccount, watchSharedAccount } from "@/lib/supabase/kalvoe-shared-auth-storage";
import React, { Suspense, lazy, useEffect, useLayoutEffect, useState } from "react";
import { bootFrameShown, markFrameReady } from "@/lib/boot-frame";
import { AppViewport } from "@/components/app-viewport";
import type { TranscriptionReady } from "@/lib/transcription-ready";
import { AppearanceSync } from "@/components/appearance-sync";
import { AccountUnreachable, needsAccount } from "@/components/account-unreachable";
import { AppCrashBoundary } from "@/components/crash/app-crash-boundary";
import { CrashReporter } from "@/components/crash/crash-reporter";
import DevLogger from "@/components/dev/dev-logger";
import { FocusRingSource } from "@/components/focus-ring-source";
import { KeepOnScreen } from "@/components/keep-on-screen";
import { OwnContextMenu } from "@/components/own-context-menu";
import { NightlyBrand } from "@/components/nightly/nightly-brand";
import { NightlyGate } from "@/components/nightly/nightly-gate";
import { TabShellWrapper } from "@/components/tab-shell/tab-shell-wrapper";
import { TooltipHost } from "@/components/tooltip-host";
import { HomeBoot } from "@/components/tab-shell/home-boot";
import type { CurrentUser } from "@/lib/auth";
import { keepsWalksHere, useKeepsWalksHere } from "@/lib/desktop/offline-copies";
import { DesktopOffline } from "@/components/desktop/desktop-offline";
import { setPageAccount } from "@/lib/page-account";
import { workOfAccount } from "@/lib/work-of-account";
import { PlansCutShort, WaitingWork } from "@/components/desktop/waiting-work";
import type { OAuthProvider } from "@/lib/auth-redirect";
import { nightlyTitle, webReleaseChannel } from "@/lib/release-channel";
import {
  SpaRouterProvider,
  usePathname,
  useRouterLocation,
} from "@/lib/web-runtime/navigation";
import { isTeamsRoute } from "@/lib/security-headers";
import { TeamsRoute } from "@/spa/teams-route";
import { loadBootstrap } from "@/spa/load-bootstrap";
import {
  AuthRoute,
  GuestRoute,
  HomeRoute,
  InviteRoute,
  SuiteImportRoute,
  SettingsAliasRoute,
  SuiteLegalRoute,
  DeleteAccountRoute,
  NotFoundRoute,
  SharedWalkthroughRoute,
  SurveyProjectWalkRoute,
  TryRoute,
  UpdatePasswordRoute,
  WalkthroughDetailRoute,
} from "@/spa/pages";

const PhoneSignRoute = lazy(() => import("@/spa/phone-sign-route"));

type BootstrapPayload = {
  user: CurrentUser | null;
  blockedFromNightly: boolean;
  /** A sign-in is saved here, but nobody could say whose: the server gave no answer. */
  unreachable?: boolean;
  stableUrl: string | null;
  isNightly: boolean;
  isDev: boolean;
  oauthProviders?: OAuthProvider[];
  /** What the server can transcribe with (#605). */
  transcriptionReady?: TranscriptionReady;
};

function RouteSwitch({
  user,
  bootstrapped,
  oauthProviders,
}: {
  user: CurrentUser | null;
  bootstrapped: boolean;
  oauthProviders?: OAuthProvider[];
}) {
  const pathname = usePathname();

  if (isTeamsRoute(pathname)) return <TeamsRoute user={user} bootstrapped={bootstrapped} />;

  if (pathname === "/" || pathname === "") {
    return <HomeRoute user={user} bootstrapped={bootstrapped} oauthProviders={oauthProviders} />;
  }
  if (pathname === "/import" || pathname === "/import/") {
    return <SuiteImportRoute user={user} bootstrapped={bootstrapped} />;
  }
  if (pathname === "/auth") {
    return <AuthRoute oauthProviders={oauthProviders} />;
  }
  if (pathname === "/auth/update-password") {
    return <UpdatePasswordRoute user={user} bootstrapped={bootstrapped} />;
  }
  if (pathname === "/guest") {
    return <GuestRoute />;
  }
  if (pathname === "/try") {
    return <TryRoute signedIn={Boolean(user)} oauthProviders={oauthProviders} />;
  }
  if (pathname === "/settings" || pathname === "/settings/") {
    return <SettingsAliasRoute />;
  }
  if (pathname === "/privacy" || pathname === "/privacy/") {
    return <SuiteLegalRoute page="privacy" />;
  }
  if (pathname === "/terms" || pathname === "/terms/") {
    return <SuiteLegalRoute page="terms" />;
  }
  if (pathname === "/delete-account" || pathname === "/delete-account/") {
    return <DeleteAccountRoute />;
  }

  const walkMatch = /^\/walkthroughs\/([^/]+)\/?$/.exec(pathname);
  if (walkMatch) {
    return (
      <WalkthroughDetailRoute
        walkthroughId={decodeURIComponent(walkMatch[1])}
        user={user}
        bootstrapped={bootstrapped}
      />
    );
  }

  const sharedMatch = /^\/shared\/([^/]+)\/?$/.exec(pathname);
  if (sharedMatch) {
    const token = decodeURIComponent(sharedMatch[1]);
    return (
      <SharePasswordGate key={token} token={token}>
        <SharedWalkthroughRoute token={token} />
      </SharePasswordGate>
    );
  }

  const inviteMatch = /^\/invites\/([^/]+)\/?$/.exec(pathname);
  if (inviteMatch) {
    return <InviteRoute token={decodeURIComponent(inviteMatch[1])} user={user} />;
  }

  const projectMatch = /^\/survey-projects\/([^/]+)\/?$/.exec(pathname);
  if (projectMatch) return <HomeRoute user={user} bootstrapped={bootstrapped} projectId={decodeURIComponent(projectMatch[1])} oauthProviders={oauthProviders} />;

  const projectWalkMatch =
    /^\/survey-projects\/([^/]+)\/walks\/([^/]+)\/?$/.exec(pathname);
  if (projectWalkMatch) {
    return (
      <SurveyProjectWalkRoute
        projectId={decodeURIComponent(projectWalkMatch[1])}
        walkthroughId={decodeURIComponent(projectWalkMatch[2])}
      />
    );
  }

  return <NotFoundRoute />;
}

// Without the server's word, Transcribe stays off rather than guess.
const NO_TRANSCRIPTION: TranscriptionReady = { cloud: false, local: false };

const ASK_AGAIN_MS = 20_000;

function SpaShell() {
  const { refreshNonce } = useRouterLocation();
  const [bootstrap, setBootstrap] = useState<BootstrapPayload | null>(null);
  const [attempt, setAttempt] = useState(0);
  // index.html's frame (#954) shows until the account is known; the quiet
  // loading screen would paint over it with a blank page in between.
  const keepsWalks = useKeepsWalksHere();
  const [holdBootFrame] = useState(() => bootFrameShown());
  const [bootHome] = useState(() => holdBootFrame && window.location.pathname === "/");

  useEffect(() => {
    let cancelled = false;
    const isNightly = webReleaseChannel() === "nightly";
    document.title = isNightly ? nightlyTitle("Walkthru") : "Walkthru";

    let stopWatching: (() => void) | undefined;
    try {
      const { url } = getPublicSupabaseEnv();
      browserAuthCookies(url).getAll();
      stopWatching = watchSharedAccount(() => {
        cancelled = true;
        setBootstrap(null);
        // Reset the tab shell and all account-scoped, in-memory caches.
        window.location.reload();
      }, () => readBrowserAccount(url));
    } catch {
      // The bootstrap route reports missing or invalid auth configuration.
    }
    const signInSaved = () => {
      try {
        return readBrowserAccount(getPublicSupabaseEnv().url).kind === "account";
      } catch {
        return false;
      }
    };
    const signedOut = (): BootstrapPayload => ({
      user: null,
      unreachable: signInSaved(),
      blockedFromNightly: false,
      stableUrl: null,
      isNightly,
      isDev: import.meta.env.DEV,
    });
    const ask = () => loadBootstrap<BootstrapPayload>({ isCancelled: () => cancelled });
    const show = (data: BootstrapPayload | null) => {
      if (cancelled) return;
      const userId = data?.user?.id ?? null;
      if (data) keepOnlyFileListsOf(userId);
      setPageAccount(userId, () => readBrowserAccount(getPublicSupabaseEnv().url));
      const draw = () => {
        if (cancelled) return;
        const next = data ?? signedOut();
        unreachable = next.unreachable === true;
        setBootstrap(next);
      };
      // Someone else's waiting work goes aside before anything here can send it.
      const settled = userId ? workOfAccount(userId) : null;
      if (settled) void settled.then(draw);
      else draw();
    };
    let stopAccount: (() => void) | undefined;
    let askAgain = 0;
    let unreachable = false;
    if (keepsWalksHere()) {
      // Where walks are kept the app opens signed in with no internet (KAL-993, KAL-1001).
      void import("@/lib/desktop/kept-account").then(({ watchDesktopAccount }) => {
        if (!cancelled) stopAccount = watchDesktopAccount(ask, show);
      });
    } else {
      // A stall at the sign-in service is retried inside loadBootstrap; only
      // a real answer (or none at all) draws the signed-out page (KAL-957).
      ask().then(show, () => show(null));
      // The way is open again: the files open by themselves.
      askAgain = window.setInterval(() => {
        if (unreachable) ask().then((data) => data && show(data), () => {});
      }, ASK_AGAIN_MS);
    }

    return () => {
      cancelled = true;
      window.clearInterval(askAgain);
      stopAccount?.();
      stopWatching?.();
    };
  }, [attempt, refreshNonce]);

  const pathname = usePathname() ?? "/";
  const bootstrapped = bootstrap !== null;
  const user = bootstrap?.user ?? null;
  const isNightly = bootstrap?.isNightly ?? webReleaseChannel() === "nightly";
  const blockedFromNightly = bootstrap?.blockedFromNightly ?? false;

  // Signed in, the workspace marks it once its own strip and page draw
  // (FrameReady in tab-shell-route-gate.tsx). Anyone else has no frame to
  // wait for.
  useLayoutEffect(() => {
    if (bootstrap && (!bootstrap.user || bootstrap.blockedFromNightly)) markFrameReady();
  }, [bootstrap]);

  const content = !bootstrapped && holdBootFrame && attempt === 0 ? null : bootstrap?.unreachable && needsAccount(pathname) ? (
    <AccountUnreachable onRetry={() => { setBootstrap(null); setAttempt((value) => value + 1); }} />
  ) : (
    <RouteSwitch
      user={user}
      bootstrapped={bootstrapped}
      oauthProviders={bootstrap?.oauthProviders}
    />
  );

  return (
    <>
      <HomeBoot active={bootHome} />
      {blockedFromNightly ? (
        <NightlyGate stableUrl={bootstrap?.stableUrl ?? null} />
      ) : user ? (
        <AppViewport>
          <TabShellWrapper
            key={user.id}
            user={user}
            isNightly={isNightly}
            transcriptionReady={bootstrap?.transcriptionReady ?? NO_TRANSCRIPTION}
          >
            {content}
          </TabShellWrapper>
        </AppViewport>
      ) : (
        <AppViewport>{content}</AppViewport>
      )}
      <AppearanceSync />
      <CrashReporter />
      {user && !blockedFromNightly
        ? keepsWalks
          ? <DesktopOffline key={user.id} userId={user.id} />
          : <WaitingWork key={user.id} userId={user.id} />
        : null}
      {user && !blockedFromNightly ? <PlansCutShort key={`plans-${user.id}`} userId={user.id} /> : null}
      <FocusRingSource />
      <KeepOnScreen />
      <TooltipHost />
      <OwnContextMenu />
      {isNightly ? <NightlyBrand /> : null}
      {bootstrap?.isDev || user?.accountPlan === "developer" ? <DevLogger /> : null}
    </>
  );
}

export function SpaApp() {
  // The phone's signature page stands alone: no account, no tabs.
  const [phoneSign] = useState(() => /^\/sign\/[^/]+\/?$/.test(window.location.pathname));
  return (
    <AppCrashBoundary>
      {phoneSign ? (
        <Suspense fallback={null}>
          <PhoneSignRoute />
        </Suspense>
      ) : (
        <SpaRouterProvider>
          <SpaShell />
        </SpaRouterProvider>
      )}
    </AppCrashBoundary>
  );
}
