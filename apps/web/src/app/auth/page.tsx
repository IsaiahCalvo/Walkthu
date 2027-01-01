import { SUITE_ACCOUNT_NAME } from "@walkthrough/shared";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { SIGN_IN_EMAIL_COOKIE } from "@/lib/sign-in-email-cookie";
import { WALKTHRU_APP_URL } from "@/lib/legal-info";
import { WalkthroughLogo } from "@/components/brand/WalkthroughLogo";
import { DeviceCacheReset } from "@/components/device-cache-reset";
import { AuthTrustFooter } from "@/components/auth/auth-trust-footer";
import { AuthTermsNote } from "@/components/auth/auth-terms-note";
import { OAuthProviderIcon } from "@/components/auth/oauth-provider-icon";
import { SignUpFields } from "@/components/auth/sign-up-fields";
import { SignInForm } from "@/components/auth/sign-in-form";
import {
  AUTH_CARD,
  AUTH_COLUMN,
  AUTH_ERROR,
  AUTH_FOOT,
  AUTH_INPUT,
  AUTH_LABEL,
  AUTH_LINK,
  AUTH_PAGE,
  AUTH_PRIMARY,
  AUTH_PROVIDER,
  AUTH_SUB,
  AUTH_TITLE,
} from "@/components/auth/auth-look";
import {
  enabledOAuthProviders,
  OAUTH_PROVIDER_LABELS,
  safeNextPath,
} from "@/lib/auth-redirect";
import {
  requestPasswordResetAction,
  signInAction,
  signInWithCompanyAction,
  signInWithOAuthAction,
  signUpAction,
} from "./actions";

export const metadata: Metadata = {
  title: "Sign in",
  description: `Sign in to your ${SUITE_ACCOUNT_NAME} for Walkthru, Survey, and Plot.`,
  openGraph: {
    title: "Sign in — Walkthru",
    description: `Sign in to your ${SUITE_ACCOUNT_NAME} for Walkthru, Survey, and Plot.`,
    url: `${WALKTHRU_APP_URL}/auth`,
  },
};

// A plain form can't run the check that a person is here. Production serves
// auth-card.tsx, which can.
const plainForm = (action: (formData: FormData) => Promise<unknown>) => action as (formData: FormData) => Promise<void>;

type AuthPageProps = {
  searchParams: Promise<{
    error?: string;
    notice?: string;
    step?: string;
    view?: string;
    next?: string;
    domain?: string;
  }>;
};

export default async function AuthPage({ searchParams }: AuthPageProps) {
  const { error, notice, step, view, next: nextParam, domain } = await searchParams;
  const typedEmail = error || notice
    ? ((await cookies()).get(SIGN_IN_EMAIL_COOKIE)?.value ?? "")
    : "";
  // Where sign-in returns to, such as a Company invite. Home when unset.
  const next = safeNextPath(nextParam);
  const nextField =
    next === "/" ? null : <input type="hidden" name="next" value={next} />;
  const authHref = (nextView?: "create" | "forgot" | "company") => {
    const query = new URLSearchParams();
    if (nextView) query.set("view", nextView);
    if (next !== "/") query.set("next", next);
    const text = query.toString();
    return text ? `/auth?${text}` : "/auth";
  };
  const isCreateView = view === "create";
  const isForgotView = view === "forgot";
  const isCompanyView = view === "company";
  const oauthProviders = enabledOAuthProviders();
  const errorBox = error ? (
    <p role="alert" className={AUTH_ERROR}>
      {error}
    </p>
  ) : null;
  // An invite or a shared page needs an account, so only plain sign-in offers it.
  const goOnWithNoAccount =
    next === "/" ? (
      <Link
        href="/try"
        className="p-2 text-[12px] text-[var(--ink-muted)] transition-colors duration-[var(--motion-state)] ease-[var(--ease-state)] hover:text-[var(--ink-soft)]"
      >
        Continue without an account
      </Link>
    ) : null;
  const backToSignIn = (
    <div className={AUTH_FOOT}>
      <Link href={authHref()} className={AUTH_LINK}>
        ← Back to sign in
      </Link>
      {goOnWithNoAccount}
    </div>
  );

  return (
    <main className={AUTH_PAGE}>
      <DeviceCacheReset />
      <div className={AUTH_COLUMN}>
        <Link
          href="/"
          aria-label="Walkthru home"
          className="mb-5 inline-flex self-center rounded-[6px] p-1 text-[var(--ink)]"
        >
          <WalkthroughLogo size={24} />
        </Link>

        {isForgotView ? (
          <form action={plainForm(requestPasswordResetAction)} className={AUTH_CARD}>
            {nextField}
            <h1 className={AUTH_TITLE}>Reset password</h1>
            <p className={AUTH_SUB}>
              We&apos;ll send you a password reset link
            </p>
            {errorBox}
            <label className={AUTH_LABEL} htmlFor="forgot-email">
              Email
            </label>
            <input
              id="forgot-email"
              name="email"
              type="email"
              required
              autoComplete="email"
              placeholder="you@example.com"
              className={AUTH_INPUT}
            />
            <button className={AUTH_PRIMARY}>Send reset link</button>
            {backToSignIn}
          </form>
        ) : isCompanyView ? (
          <form action={plainForm(signInWithCompanyAction)} className={AUTH_CARD}>
            {nextField}
            <h1 className={AUTH_TITLE}>Company sign-in</h1>
            <p className={AUTH_SUB}>
              Sign in with your company credentials
            </p>
            {errorBox}
            <label className={AUTH_LABEL} htmlFor="company-domain">
              Work email or company domain
            </label>
            <input
              id="company-domain"
              name="company"
              required
              autoComplete="email"
              placeholder="you@company.com"
              defaultValue={domain ?? ""}
              className={AUTH_INPUT}
            />
            <AuthTermsNote />
            <button className={AUTH_PRIMARY}>Continue with SSO</button>
            {backToSignIn}
          </form>
        ) : (
          <div className={AUTH_CARD}>
            {isCreateView ? (
              <form action={plainForm(signUpAction)}>
                {nextField}
                <h1 className={AUTH_TITLE}>Create account</h1>
                <p className={AUTH_SUB}>
                  One free {SUITE_ACCOUNT_NAME} for Survey, Walkthru and Plot
                </p>
                {errorBox}
                <SignUpFields />
                <button className={AUTH_PRIMARY}>Create account</button>
              </form>
            ) : (
              <SignInForm
                action={plainForm(signInAction)}
                next={next}
                typedEmail={typedEmail}
                serverError={error}
                serverNotice={notice}
                justSignedUp={step === "confirm" && !error}
                forgotHref={authHref("forgot")}
              />
            )}

            <div
              className="my-5 flex items-center gap-3.5 text-[12px] text-[var(--ink-muted)]"
              aria-hidden="true"
            >
              <span className="h-px flex-1 bg-[var(--rule)]" />
              or
              <span className="h-px flex-1 bg-[var(--rule)]" />
            </div>

            {oauthProviders.length ? (
              <form action={signInWithOAuthAction}>
                {nextField}
                {oauthProviders.map((provider) => (
                  <button
                    key={provider}
                    name="provider"
                    value={provider}
                    className={AUTH_PROVIDER}
                  >
                    <OAuthProviderIcon provider={provider} />
                    {OAUTH_PROVIDER_LABELS[provider]}
                  </button>
                ))}
              </form>
            ) : null}
            {oauthProviders.length ? <AuthTermsNote providers={oauthProviders} /> : null}
            {isCreateView ? null : (
              <p className="mt-3 text-center text-[12.5px]">
                <Link href={authHref("company")} className={AUTH_LINK}>
                  Sign in with company SSO
                </Link>
              </p>
            )}

            <div className={AUTH_FOOT}>
              {isCreateView ? (
                <p>
                  Already have an account?{" "}
                  <Link href={authHref()} className={AUTH_LINK}>
                    Sign in
                  </Link>
                </p>
              ) : (
                <>
                  <p>
                    Don&apos;t have an account?{" "}
                    <Link href={authHref("create")} className={AUTH_LINK}>
                      Create an account
                    </Link>
                  </p>
                </>
              )}
              {goOnWithNoAccount}
            </div>
          </div>
        )}
        <p className="mt-4 text-center text-[12px] leading-[1.5] text-[var(--ink-muted)]">
          The same {SUITE_ACCOUNT_NAME} works in Walkthru, Survey and Plot, on
          web and phone.
        </p>
        <AuthTrustFooter />
      </div>
    </main>
  );
}
