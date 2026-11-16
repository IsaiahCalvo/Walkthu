import Link from "next/link";
import { redirect } from "next/navigation";
import { WalkthroughLogo } from "@/components/brand/WalkthroughLogo";
import { createClient } from "@/utils/supabase/server";
import { MIN_PASSWORD_LENGTH } from "@/lib/password-rules";
import { updatePasswordAction } from "../actions";

type UpdatePasswordPageProps = {
  searchParams: Promise<{ error?: string }>;
};

const inputClassName =
  "mt-2 h-10 w-full rounded-md border border-[var(--border-2)] bg-[var(--bg-elev-1)] px-3 text-[13px] text-[var(--text-primary)] outline-none transition-colors placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:bg-[var(--bg-tab-active)]";

const labelClassName =
  "mt-4 block text-[12px] font-medium text-[var(--text-secondary)] sm:mt-5";

// Reached from the password reset email: /auth/callback has already swapped
// the email's one-time code for a session, so the person is signed in here.
export default async function UpdatePasswordPage({
  searchParams,
}: UpdatePasswordPageProps) {
  const { error } = await searchParams;
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data?.user) {
    redirect(
      `/auth?view=forgot&error=${encodeURIComponent("That reset link has expired. Ask for a new one.")}`,
    );
  }

  return (
    <main className="viewer-editorial h-full overflow-y-auto bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <div className="mx-auto flex min-h-full w-full max-w-md flex-col justify-center px-5 py-6 sm:py-10">
        <Link
          href="/"
          aria-label="Walkthru home"
          className="mb-6 inline-flex text-[var(--text-primary)]"
        >
          <WalkthroughLogo size={28} />
        </Link>
        <form
          action={updatePasswordAction}
          className="rounded-lg border border-[var(--border-1)] bg-[var(--bg-chrome)] p-5 shadow-[0_18px_45px_rgba(0,0,0,0.22)]"
        >
          <h1 className="text-[15px] font-semibold">Choose a new password</h1>
          <p className="mt-2 text-[13px] leading-6 text-[var(--text-muted)]">
            For {data.user.email}. Use at least {MIN_PASSWORD_LENGTH} characters.
          </p>
          <label className={labelClassName} htmlFor="new-password">
            New password
          </label>
          <input
            id="new-password"
            name="password"
            type="password"
            required
            minLength={MIN_PASSWORD_LENGTH}
            autoComplete="new-password"
            className={inputClassName}
          />
          <label className={labelClassName} htmlFor="confirm-password">
            Type it again
          </label>
          <input
            id="confirm-password"
            name="confirmPassword"
            type="password"
            required
            minLength={MIN_PASSWORD_LENGTH}
            autoComplete="new-password"
            className={inputClassName}
          />
          <button className="mt-6 h-10 w-full rounded-md bg-[var(--accent)] px-4 text-[13px] font-semibold text-[var(--on-accent)] transition-colors hover:bg-[var(--accent-hover)]">
            Save password
          </button>
        </form>
        {error ? (
          <p className="mt-5 rounded-md border border-[var(--destructive)] bg-[var(--destructive-bg)] px-4 py-3 text-[13px] leading-6 text-[var(--text-primary)]">
            {error}
          </p>
        ) : null}
      </div>
    </main>
  );
}
