import { SUITE_ACCOUNT_NAME } from "@walkthrough/shared";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { WalkthroughLogo } from "@/components/brand/WalkthroughLogo";
import { AuthTrustFooter } from "@/components/auth/auth-trust-footer";
import { WALKTHRU_INTRO, WALKTHRU_TAGLINE } from "@/lib/walkthru-words";
import {
  AUTH_CARD,
  AUTH_COLUMN,
  AUTH_ERROR,
  AUTH_FOOT,
  AUTH_LINK,
  AUTH_PAGE,
  AUTH_PRIMARY,
  AUTH_PROVIDER,
  AUTH_SUB,
  AUTH_TITLE,
} from "@/components/auth/auth-look";
import { DeviceTry } from "@/components/device/device-try";
import { HomeTabContent } from "@/components/upload/home-tab-content";
import { getCurrentUserProfile, getCurrentUserResult } from "@/lib/auth";
import { SESSION_CHECK_UNAVAILABLE_MESSAGE } from "@/lib/auth-errors";
import { enabledOAuthProviders, signInWaysText } from "@/lib/auth-redirect";
import { getTemplates, getWalkthroughsPage } from "@/lib/walkthroughs";
import { createClient } from "@/utils/supabase/server";

async function getRequestReferenceTimeMs() {
  await connection();
  return Date.now();
}

export default async function Home() {
  const { user: quickUser, transientError } = await getCurrentUserResult();

  // Home over the files on this device, with "Welcome back" on top of it.
  if (!quickUser && !transientError) {
    return <DeviceTry startWithSignIn oauthProviders={enabledOAuthProviders()} />;
  }

  if (!quickUser) {
    return (
      <main className={AUTH_PAGE}>
        <div className={AUTH_COLUMN}>
          <div className="mb-5 inline-flex self-center p-1 text-[var(--ink)]">
            <WalkthroughLogo size={24} />
          </div>
          <section className={AUTH_CARD}>
            <h1 className={AUTH_TITLE}>{WALKTHRU_TAGLINE}</h1>
            <p className={AUTH_SUB}>{WALKTHRU_INTRO}</p>
            <p role="alert" className={AUTH_ERROR}>
              {SESSION_CHECK_UNAVAILABLE_MESSAGE}
            </p>
            <Link href="/auth" className={AUTH_PRIMARY} data-state-control>
              Sign in
            </Link>
            <Link href="/auth?view=create" className={AUTH_PROVIDER} data-state-control>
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
            {signInWaysText(enabledOAuthProviders())}.
          </p>
          <AuthTrustFooter />
        </div>
      </main>
    );
  }

  if (quickUser.isGuest) {
    // A guest from a guest edit link has no home of their own: open the
    // walkthrough their newest link reaches, if it is still live.
    const supabase = await createClient();
    const { data: rows } = await supabase
      .from("walkthrough_guests")
      .select("walkthrough_id")
      .eq("user_id", quickUser.id)
      .order("joined_at", { ascending: false })
      .limit(5);
    for (const row of (rows ?? []) as { walkthrough_id: string }[]) {
      const { data: role } = await supabase.rpc("current_user_walkthrough_guest_role", {
        p_walkthrough_id: row.walkthrough_id,
      });
      if (role === "editor") redirect(`/walkthroughs/${encodeURIComponent(row.walkthrough_id)}`);
    }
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

  const [verifiedUser, walkthroughPage, templates, initialUpdatedAtReferenceTimeMs] =
    await Promise.all([
      getCurrentUserProfile(),
      getWalkthroughsPage(),
      getTemplates(),
      getRequestReferenceTimeMs(),
    ]);
  const user = verifiedUser ?? quickUser;

  return (
    <HomeTabContent
      initialUpdatedAtReferenceTimeMs={initialUpdatedAtReferenceTimeMs}
      user={{
        id: user.id,
        email: user.email ?? null,
        verifiedDeletionEmail: verifiedUser?.email ?? null,
        displayName: user.displayName,
        preferences: user.preferences,
        accountPlan: user.accountPlan,
        billingPlanId: user.billingPlanId,
      }}
      walkthroughs={walkthroughPage.walkthroughs}
      initialWalkthroughPageInfo={walkthroughPage.pageInfo}
      templates={templates}
      initialWorkspace={null}
    />
  );
}
