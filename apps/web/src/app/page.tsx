import Link from "next/link";
import { HomeTabContent } from "@/components/upload/home-tab-content";
import { getCurrentUserProfile } from "@/lib/auth";
import { getActiveOrganizationWorkspace } from "@/lib/organizations";
import { getTemplates, getWalkthroughs } from "@/lib/walkthroughs";
import { createClient } from "@/utils/supabase/server";

export default async function Home() {
  const user = await getCurrentUserProfile();

  if (!user) {
    return (
      <main className="h-full overflow-y-auto bg-[var(--bg-canvas)] text-[var(--text-primary)]">
        <div className="mx-auto grid min-h-full w-full max-w-6xl items-center gap-8 px-5 py-10 md:grid-cols-[1.1fr_0.9fr]">
          <section>
            <p className="text-[13px] font-semibold text-[var(--accent)]">
              Walkthrough
            </p>
            <h1 className="mt-4 max-w-3xl text-4xl font-semibold tracking-normal">
              Capture site visits as spatial records, not scattered files.
            </h1>
            <p className="mt-5 max-w-2xl text-base leading-7 text-[var(--text-muted)]">
              Prepare floor plans on desktop, record the field session on
              mobile, and review the synced nodes, notes, audio ranges, and
              media after the walkthrough.
            </p>
          </section>
          <section className="rounded-lg border border-[var(--border-1)] bg-[var(--bg-chrome)] p-6">
            <h2 className="text-[15px] font-semibold">
              Start with your account
            </h2>
            <p className="mt-2 text-[13px] leading-6 text-[var(--text-muted)]">
              Phase 1 uses Supabase email/password auth so web and native share
              the same owner and read-only invite model.
            </p>
            <Link
              href="/auth"
              className="mt-6 inline-flex rounded-md bg-[var(--accent)] px-4 py-2 text-[13px] font-semibold text-white"
            >
              Sign in or create account
            </Link>
          </section>
        </div>
      </main>
    );
  }

  const supabase = await createClient();
  const [walkthroughs, templates, workspace] = await Promise.all([
    getWalkthroughs(),
    getTemplates(),
    getActiveOrganizationWorkspace({ supabase, userId: user.id }),
  ]);

  return (
    <HomeTabContent
      user={{
        id: user.id,
        email: user.email ?? null,
        displayName: user.displayName,
        preferences: user.preferences,
        accountPlan: user.accountPlan,
        billingPlanId: user.billingPlanId,
      }}
      walkthroughs={walkthroughs}
      templates={templates}
      workspace={workspace}
    />
  );
}
