"use client";

import { getPublicSupabaseEnv } from "@/lib/env";
import { browserAuthCookies, usesSharedAuth, watchSharedAccount } from "@/lib/supabase/kalvoe-shared-auth-storage";
import React, { useEffect, useLayoutEffect, useState } from "react";
import { bootFrameShown, markFrameReady } from "@/lib/boot-frame";
import { AppViewport } from "@/components/app-viewport";
import type { TranscriptionReady } from "@/lib/transcription-ready";
import { AppearanceSync } from "@/components/appearance-sync";
import { CrashReporter } from "@/components/crash/crash-reporter";
import DevLogger from "@/components/dev/dev-logger";
import { FocusRingSource } from "@/components/focus-ring-source";
import { KeepOnScreen } from "@/components/keep-on-screen";
import { NightlyBrand } from "@/components/nightly/nightly-brand";
import { NightlyGate } from "@/components/nightly/nightly-gate";
import { TabShellWrapper } from "@/components/tab-shell/tab-shell-wrapper";
import { TooltipHost } from "@/components/tooltip-host";
import type { CurrentUser } from "@/lib/auth";
import type { OAuthProvider } from "@/lib/auth-redirect";
import { nightlyTitle, webReleaseChannel } from "@/lib/release-channel";
import {
  SpaRouterProvider,
  usePathname,
  useRouterLocation,
} from "@/lib/web-runtime/navigation";
import { isTeamsRoute } from "@/lib/security-headers";
import { TeamsRoute } from "@/spa/teams-route";
import PrivacyPage from "@/app/privacy/page";
import TermsPage from "@/app/terms/page";
import {
  AuthRoute,
  GuestRoute,
  HomeRoute,
  InviteRoute,
  SuiteImportRoute,
  NotFoundRoute,
  SharedWalkthroughRoute,
  SurveyProjectWalkRoute,
  TryRoute,
  UpdatePasswordRoute,
  WalkthroughDetailRoute,
} from "@/spa/pages";

type BootstrapPayload = {
  user: CurrentUser | null;
  blockedFromNightly: boolean;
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
    return <HomeRoute user={user} bootstrapped={bootstrapped} />;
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
    return <TryRoute signedIn={Boolean(user)} />;
  }
  if (pathname === "/privacy" || pathname === "/privacy/") {
    return <PrivacyPage />;
  }
  if (pathname === "/terms" || pathname === "/terms/") {
    return <TermsPage />;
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
    return <SharedWalkthroughRoute token={decodeURIComponent(sharedMatch[1])} />;
  }

  const inviteMatch = /^\/invites\/([^/]+)\/?$/.exec(pathname);
  if (inviteMatch) {
    return <InviteRoute token={decodeURIComponent(inviteMatch[1])} user={user} />;
  }

  const projectMatch = /^\/survey-projects\/([^/]+)\/?$/.exec(pathname);
  if (projectMatch) return <HomeRoute user={user} bootstrapped={bootstrapped} projectId={decodeURIComponent(projectMatch[1])} />;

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

function SpaShell() {
  const { refreshNonce } = useRouterLocation();
  const [bootstrap, setBootstrap] = useState<BootstrapPayload | null>(null);
  // index.html's frame (#954) shows until the account is known; the quiet
  // loading screen would paint over it with a blank page in between.
  const [holdBootFrame] = useState(() => bootFrameShown());

  useEffect(() => {
    let cancelled = false;
    const isNightly = webReleaseChannel() === "nightly";
    document.title = isNightly ? nightlyTitle("Walkthru") : "Walkthru";

    let stopWatching: (() => void) | undefined;
    try {
      const { url } = getPublicSupabaseEnv();
      browserAuthCookies(url).getAll();
      if (usesSharedAuth(url, window.location.hostname)) {
        stopWatching = watchSharedAccount(() => {
          cancelled = true;
          setBootstrap(null);
          // Reset the tab shell and all account-scoped, in-memory caches.
          window.location.reload();
        });
      }
    } catch {
      // The bootstrap route reports missing or invalid auth configuration.
    }
    fetch("/api/_page-data/bootstrap", { credentials: "same-origin" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled) return;
        if (data) {
          setBootstrap(data);
        } else {
          setBootstrap({
            user: null,
            blockedFromNightly: false,
            stableUrl: null,
            isNightly,
            isDev: import.meta.env.DEV,
          });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setBootstrap({
            user: null,
            blockedFromNightly: false,
            stableUrl: null,
            isNightly,
            isDev: import.meta.env.DEV,
          });
        }
      });

    return () => {
      cancelled = true;
      stopWatching?.();
    };
  }, [refreshNonce]);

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

  const content = !bootstrapped && holdBootFrame ? null : (
    <RouteSwitch
      user={user}
      bootstrapped={bootstrapped}
      oauthProviders={bootstrap?.oauthProviders}
    />
  );

  return (
    <>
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
      <FocusRingSource />
      <KeepOnScreen />
      <TooltipHost />
      {isNightly ? <NightlyBrand /> : null}
      {bootstrap?.isDev || user?.accountPlan === "developer" ? <DevLogger /> : null}
    </>
  );
}

export function SpaApp() {
  return (
    <SpaRouterProvider>
      <SpaShell />
    </SpaRouterProvider>
  );
}
