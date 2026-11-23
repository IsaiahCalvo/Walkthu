import Link from "next/link";
import { redirect } from "next/navigation";
import { WalkthroughLogo } from "@/components/brand/WalkthroughLogo";
import { createClient } from "@/utils/supabase/server";
import { NewPasswordFields } from "@/components/auth/new-password-fields";
import { updatePasswordAction } from "../actions";
import {
  AUTH_CARD,
  AUTH_COLUMN,
  AUTH_ERROR,
  AUTH_INPUT,
  AUTH_LABEL,
  AUTH_PAGE,
  AUTH_PRIMARY,
  AUTH_SUB,
  AUTH_TITLE,
} from "@/components/auth/auth-look";

type UpdatePasswordPageProps = {
  searchParams: Promise<{ error?: string }>;
};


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
    <main className={AUTH_PAGE}>
      <div className={AUTH_COLUMN}>
        <Link
          href="/"
          aria-label="Walkthru home"
          className="mb-5 inline-flex self-center rounded-[6px] p-1 text-[var(--ink)]"
        >
          <WalkthroughLogo size={24} />
        </Link>
        <form action={updatePasswordAction} className={AUTH_CARD}>
          <h1 className={AUTH_TITLE}>Choose a new password</h1>
          <p className={AUTH_SUB}>For {data.user.email}.</p>
          {error ? (
            <p role="alert" className={AUTH_ERROR}>
              {error}
            </p>
          ) : null}
          <NewPasswordFields
            idPrefix="new"
            label="New password"
            confirmLabel="Type it again"
            email={data.user.email ?? ""}
            inputClassName={AUTH_INPUT}
            labelClassName={AUTH_LABEL}
          />
          <button className={AUTH_PRIMARY}>Save password</button>
        </form>
      </div>
    </main>
  );
}
