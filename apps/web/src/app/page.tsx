import { SUITE_ACCOUNT_NAME } from "@walkthrough/shared";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { WalkthroughLogo } from "@/components/brand/WalkthroughLogo";
import { HomeTabContent } from "@/components/upload/home-tab-content";
import { getCurrentUser, getCurrentUserProfile } from "@/lib/auth";
import { getTemplates, getWalkthroughsPage } from "@/lib/walkthroughs";
import { createClient } from "@/utils/supabase/server";

async function getRequestReferenceTimeMs() {
  await connection();
  return Date.now();
}

export default async function Home() {
  const quickUser = await getCurrentUser();

  if (!quickUser) {
    return (
      <main className="viewer-editorial h-full overflow-y-auto bg-[var(--bg-canvas-deep)] text-[var(--text-primary)]">
        <div className="mx-auto grid min-h-full w-full max-w-6xl items-center gap-5 px-5 py-6 sm:gap-8 sm:py-10 md:grid-cols-[1.1fr_0.9fr]">
          <section className="rounded-lg border border-[var(--border-1)] bg-[var(--bg-elev-1)] p-5 shadow-[0_18px_45px_rgba(0,0,0,0.22)] sm:p-6">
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
          <section className="rounded-lg border border-[var(--border-1)] bg-[var(--bg-elev-1)] p-5 shadow-[0_18px_45px_rgba(0,0,0,0.22)] sm:p-6">
            <h2 className="text-[15px] font-semibold">
              Start with your account
            </h2>
            <p className="mt-2 text-[13px] leading-6 text-[var(--text-muted)]">
              Sign in to your {SUITE_ACCOUNT_NAME} with Google, Microsoft or
              your email.
            </p>
            <div className="mt-6 grid gap-3 sm:grid-cols-2 md:grid-cols-1 lg:grid-cols-2">
              <Link
                href="/auth"
                className="flex h-10 items-center justify-center rounded-md bg-[var(--accent)] px-4 text-[13px] font-semibold text-[var(--on-accent)] transition-colors hover:bg-[var(--accent-hover)]"
              >
                Sign in
              </Link>
              <Link
                href="/auth?view=create"
                className="flex h-10 items-center justify-center rounded-md border border-[var(--border-2)] bg-[var(--bg-elev-1)] px-4 text-[13px] font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-elev-2)] active:bg-[var(--state-pressed)] active:transition-none"
              >
                Create account
              </Link>
            </div>
            <p className="mt-5 border-t border-[var(--border-1)] pt-4 text-[13px] leading-6 text-[var(--text-muted)]">
              Just need to mark up a PDF?{" "}
              <Link
                href="/try"
                className="font-semibold text-[var(--accent)] hover:underline active:text-[var(--accent-pressed)]"
              >
                Try it with no account
              </Link>
              .
            </p>
          </section>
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
