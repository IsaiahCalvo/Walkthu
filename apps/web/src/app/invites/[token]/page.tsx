import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { acceptOrganizationInviteAction } from "@/app/actions/account-actions";
import { getCurrentUser } from "@/lib/auth";
import { nightlyTitle, webReleaseChannel } from "@/lib/release-channel";

const TITLE = "Join a Company · Walkthru";

export const metadata: Metadata = {
  title: webReleaseChannel() === "nightly" ? nightlyTitle(TITLE) : TITLE,
  robots: { index: false, follow: false },
};

// The shared state rules in globals.css give a coral fill its hover, press
// and focus looks, so none are set here.
const buttonClassName =
  "inline-flex h-10 items-center rounded-md bg-[var(--accent)] px-4 text-[13px] font-semibold text-[var(--on-accent)]";

// A quiet second button; the shared state rules give it hover and press.
const ghostButtonClassName =
  "inline-flex h-10 items-center rounded-md border border-[var(--edge)] px-4 text-[13px] font-semibold text-[var(--text-primary)]";

export default async function InvitePage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ status?: string; message?: string }>;
}) {
  const { token } = await params;
  const query = await searchParams;
  const user = await getCurrentUser();
  const invitePath = `/invites/${encodeURIComponent(token)}`;

  async function acceptInvite() {
    "use server";
    const result = await acceptOrganizationInviteAction(token);
    if (!result.ok) {
      const message = encodeURIComponent(result.reason);
      redirect(`/invites/${encodeURIComponent(token)}?message=${message}`);
    }
    redirect("/?section=settings&invite=accepted");
  }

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
        {query.message ? (
          <div
            role="alert"
            className="mt-4 rounded-md border border-[var(--border-1)] px-3 py-2 text-[13px] text-[var(--text-secondary)]"
          >
            {query.message}
          </div>
        ) : null}
        {user ? (
          <form action={acceptInvite} className="mt-6">
            <button type="submit" className={buttonClassName}>
              Accept invite
            </button>
          </form>
        ) : (
          // A plain GET form, so this is a real button with the shared looks.
          <div className="mt-6 flex flex-wrap items-center gap-2">
            <form action="/auth" method="get">
              <input type="hidden" name="next" value={invitePath} />
              <button type="submit" className={buttonClassName}>
                Sign in to accept
              </button>
            </form>
            {/* No account yet: make one with the invited email, then come back. */}
            <form action="/auth" method="get">
              <input type="hidden" name="view" value="create" />
              <input type="hidden" name="next" value={invitePath} />
              <button type="submit" className={ghostButtonClassName}>
                Create account
              </button>
            </form>
          </div>
        )}
      </section>
    </main>
  );
}
