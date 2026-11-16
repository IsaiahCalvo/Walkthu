import { acceptOrganizationInviteAction } from "@/app/actions/account-actions";
import { redirect } from "next/navigation";

export default async function InvitePage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ status?: string; message?: string }>;
}) {
  const { token } = await params;
  const query = await searchParams;

  async function acceptInvite() {
    "use server";
    const result = await acceptOrganizationInviteAction(token);
    if (!result.ok) {
      const message = encodeURIComponent(result.reason);
      redirect(`/invites/${token}?message=${message}`);
    }
    redirect("/?section=settings&invite=accepted");
  }

  return (
    <main className="flex min-h-full items-center justify-center bg-[var(--bg-canvas)] px-5 text-[var(--text-primary)]">
      <section className="w-full max-w-md rounded-lg border border-[var(--border-1)] bg-[var(--bg-chrome)] p-6">
        <p className="text-[13px] font-semibold text-[var(--accent)]">
          Walkthrough Enterprise
        </p>
        <h1 className="mt-3 text-2xl font-semibold">Accept workspace invite</h1>
        <p className="mt-3 text-[13px] leading-6 text-[var(--text-muted)]">
          Sign in with the invited email, then accept to join the company workspace.
        </p>
        {query.message ? (
          <div className="mt-4 rounded-md border border-[var(--border-1)] px-3 py-2 text-[13px] text-[var(--text-secondary)]">
            {query.message}
          </div>
        ) : null}
        <form action={acceptInvite} className="mt-6">
          <button
            type="submit"
            className="rounded-md bg-[var(--accent)] px-4 py-2 text-[13px] font-semibold text-[var(--on-accent)]"
          >
            Accept invite
          </button>
        </form>
      </section>
    </main>
  );
}
