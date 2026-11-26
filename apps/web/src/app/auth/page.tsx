import { SUITE_ACCOUNT_NAME } from "@walkthrough/shared";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { SIGN_IN_EMAIL_COOKIE } from "@/lib/sign-in-email-cookie";
import { WALKTHRU_APP_URL } from "@/lib/legal-info";
import { WalkthroughLogo } from "@/components/brand/WalkthroughLogo";
import { DeviceCacheReset } from "@/components/device-cache-reset";
import { AuthTrustFooter } from "@/components/auth/auth-trust-footer";
import { NewPasswordFields } from "@/components/auth/new-password-fields";
import { OAuthProviderIcon } from "@/components/auth/oauth-provider-icon";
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

type AuthPageProps = {
  searchParams: Promise<{
    error?: string;
    view?: string;
    next?: string;
    domain?: string;
  }>;
};

export default async function AuthPage({ searchParams }: AuthPageProps) {
  const { error, view, next: nextParam, domain } = await searchParams;
  const typedEmail = error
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
  const backToSignIn = (
    <div className={AUTH_FOOT}>
      <Link href={authHref()} className={AUTH_LINK}>
        Back to sign in
      </Link>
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
          <form action={requestPasswordResetAction} className={AUTH_CARD}>
            <h1 className={AUTH_TITLE}>Reset password</h1>
            <p className={AUTH_SUB}>
              Enter your email and we will send you a link to choose a new
              password.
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
          <form action={signInWithCompanyAction} className={AUTH_CARD}>
            {nextField}
            <h1 className={AUTH_TITLE}>Company sign-in</h1>
            <p className={AUTH_SUB}>
              For companies that set up their own sign-in, such as Microsoft
              Entra. You go to your company&apos;s page, then come back here.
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
            <p className="mt-3 text-[12px] leading-[1.5] text-[var(--ink-muted)]">
              By continuing you agree to the{" "}
              <Link href="/terms" className={AUTH_LINK}>
                Terms of Service
              </Link>{" "}
              and{" "}
              <Link href="/privacy" className={AUTH_LINK}>
                Privacy Policy
              </Link>
              .
            </p>
            <button className={AUTH_PRIMARY}>Continue</button>
            {backToSignIn}
          </form>
        ) : (
          <div className={AUTH_CARD}>
            {isCreateView ? (
              <form action={signUpAction}>
                {nextField}
                <h1 className={AUTH_TITLE}>Create account</h1>
                <p className={AUTH_SUB}>
                  One free {SUITE_ACCOUNT_NAME} for Survey, Walkthru and Plot.
                </p>
                {errorBox}
                <label className={AUTH_LABEL} htmlFor="signup-name">
                  Name
                </label>
                <input
                  id="signup-name"
                  name="displayName"
                  autoComplete="name"
                  className={AUTH_INPUT}
                />
                <label className={AUTH_LABEL} htmlFor="signup-email">
                  Email
                </label>
                <input
                  id="signup-email"
                  name="email"
                  type="email"
                  required
                  autoComplete="email"
                  placeholder="you@example.com"
                  className={AUTH_INPUT}
                />
                <NewPasswordFields
                  idPrefix="signup"
                  inputClassName={AUTH_INPUT}
                  labelClassName={AUTH_LABEL}
                />
                <button className={AUTH_PRIMARY}>Create account</button>
              </form>
            ) : (
              <form action={signInAction}>
                {nextField}
                <h1 className={AUTH_TITLE}>Welcome back</h1>
                <p className={AUTH_SUB}>Sign in to your {SUITE_ACCOUNT_NAME}</p>
                {errorBox}
                <label className={AUTH_LABEL} htmlFor="signin-email">
                  Email
                </label>
                <input
                  id="signin-email"
                  name="email"
                  type="email"
                  required
                  autoComplete="email"
                  defaultValue={typedEmail}
                  placeholder="you@example.com"
                  className={AUTH_INPUT}
                />
                <label className={AUTH_LABEL} htmlFor="signin-password">
                  Password
                </label>
                <input
                  id="signin-password"
                  name="password"
                  type="password"
                  required
                  autoComplete="current-password"
                  className={AUTH_INPUT}
                />
                <button className={AUTH_PRIMARY}>Sign in</button>
              </form>
            )}

            <div
              className="my-4 flex items-center gap-3 text-[12px] text-[var(--ink-muted)]"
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
            <p className="mt-3 text-center text-[12px] leading-[1.5] text-[var(--ink-muted)]">
              By continuing you agree to the{" "}
              <Link href="/terms" className={AUTH_LINK}>
                Terms of Service
              </Link>{" "}
              and{" "}
              <Link href="/privacy" className={AUTH_LINK}>
                Privacy Policy
              </Link>
              .
            </p>
            <p className="mt-3 text-center text-[12.5px]">
              <Link href={authHref("company")} className={AUTH_LINK}>
                Sign in with your company&apos;s sign-in
              </Link>
            </p>

            <div className={AUTH_FOOT}>
              {isCreateView ? (
                <p>
                  Already have one from Survey or Plot?{" "}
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
                  <Link href={authHref("forgot")} className={AUTH_LINK}>
                    Forgot password?
                  </Link>
                </>
              )}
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
