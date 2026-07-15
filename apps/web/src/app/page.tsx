import Link from "next/link";
import { connection } from "next/server";
import { WalkthroughLogo } from "@/components/brand/WalkthroughLogo";
import { HomeTabContent } from "@/components/upload/home-tab-content";
import { getCurrentUser, getCurrentUserProfile } from "@/lib/auth";
import { getTemplates, getWalkthroughsPage } from "@/lib/walkthroughs";

async function getRequestReferenceTimeMs() {
  await connection();
  return Date.now();
}

export default async function Home() {
  const quickUser = await getCurrentUser();

  if (!quickUser) {
    return (
      <main className="viewer-editorial h-full overflow-y-auto bg-[var(--bg-canvas)] text-[var(--text-primary)]">
        <div className="mx-auto grid min-h-full w-full max-w-6xl items-center gap-5 px-5 py-6 sm:gap-8 sm:py-10 md:grid-cols-[1.1fr_0.9fr]">
          <section className="rounded-lg border border-[var(--border-1)] bg-[var(--bg-chrome)] p-5 shadow-[0_18px_45px_rgba(0,0,0,0.22)] sm:p-6">
            <WalkthroughLogo size={28} />
            <h1 className="mt-7 max-w-3xl text-3xl font-semibold tracking-normal sm:mt-8 sm:text-4xl">
              Capture site visits as spatial records, not scattered files.
            </h1>
            <p className="mt-4 max-w-2xl text-sm leading-6 text-[var(--text-muted)] sm:mt-5 sm:text-base sm:leading-7">
              Prepare floor plans on desktop, record the field session on
              mobile, and review the synced nodes, notes, audio ranges, and
              media after the walkthrough.
            </p>
          </section>
          <section className="rounded-lg border border-[var(--border-1)] bg-[var(--bg-chrome)] p-5 shadow-[0_18px_45px_rgba(0,0,0,0.22)] sm:p-6">
            <h2 className="text-[15px] font-semibold">
              Start with your account
            </h2>
            <p className="mt-2 text-[13px] leading-6 text-[var(--text-muted)]">
              Sign in with your username and password, or create an account in
              the next view.
            </p>
            <div className="mt-6 grid gap-3 sm:grid-cols-2 md:grid-cols-1 lg:grid-cols-2">
              <Link
                href="/auth"
                className="flex h-10 items-center justify-center rounded-md bg-[var(--accent)] px-4 text-[13px] font-semibold text-white transition-colors hover:bg-[#c9674f]"
              >
                Sign in
              </Link>
              <Link
                href="/auth?view=create"
                className="flex h-10 items-center justify-center rounded-md border border-[var(--border-2)] bg-[var(--bg-elev-1)] px-4 text-[13px] font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-elev-2)]"
              >
                Create account
              </Link>
            </div>
          </section>
        </div>
      </main>
    );
  }

  const [user, walkthroughPage, templates, initialUpdatedAtReferenceTimeMs] =
    await Promise.all([
      getCurrentUserProfile(),
      getWalkthroughsPage(),
      getTemplates(),
      getRequestReferenceTimeMs(),
    ]);

  if (!user) {
    return (
      <main className="viewer-editorial h-full overflow-y-auto bg-[var(--bg-canvas)] text-[var(--text-primary)]">
        <div className="flex h-full items-center justify-center p-5">
          <p className="text-[var(--text-muted)]">Unable to load user profile.</p>
        </div>
      </main>
    );
  }

  return (
    <HomeTabContent
      initialUpdatedAtReferenceTimeMs={initialUpdatedAtReferenceTimeMs}
      user={{
        id: user.id,
        email: user.email ?? null,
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
