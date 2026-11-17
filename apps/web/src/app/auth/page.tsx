import { SUITE_ACCOUNT_NAME } from "@walkthrough/shared";
import Link from "next/link";
import { WalkthroughLogo } from "@/components/brand/WalkthroughLogo";
import { DeviceCacheReset } from "@/components/device-cache-reset";
import { MIN_PASSWORD_LENGTH } from "@/lib/password-rules";
import { OAuthProviderIcon } from "@/components/auth/oauth-provider-icon";
import {
  enabledOAuthProviders,
  OAUTH_PROVIDER_LABELS,
  safeNextPath,
} from "@/lib/auth-redirect";
import {
  requestPasswordResetAction,
  signInAction,
  signInWithOAuthAction,
  signUpAction,
} from "./actions";

type AuthPageProps = {
  searchParams: Promise<{ error?: string; view?: string; next?: string }>;
};

const inputClassName =
  "mt-2 h-10 w-full rounded-md border border-[var(--border-2)] bg-[var(--bg-elev-2)] px-3 text-[13px] text-[var(--text-primary)] outline-none transition-colors placeholder:text-[var(--text-muted)] focus:border-[var(--accent)]";

const labelClassName =
  "mt-4 block text-[12px] font-medium text-[var(--text-secondary)] sm:mt-5";

const secondaryButtonClassName =
  "mt-3 flex h-10 w-full items-center justify-center gap-2 rounded-md border border-[var(--border-2)] bg-[var(--bg-elev-1)] px-4 text-[13px] font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-elev-2)] active:bg-[var(--state-pressed)] active:transition-none";

const formClassName =
  "rounded-lg border border-[var(--border-1)] bg-[var(--bg-elev-1)] p-5 shadow-[0_18px_45px_rgba(0,0,0,0.22)]";

export default async function AuthPage({ searchParams }: AuthPageProps) {
  const { error, view, next: nextParam } = await searchParams;
  // Where sign-in returns to, such as a Company invite. Home when unset.
  const next = safeNextPath(nextParam);
  const nextField =
    next === "/" ? null : <input type="hidden" name="next" value={next} />;
  const authHref = (nextView?: "create" | "forgot") => {
    const query = new URLSearchParams();
    if (nextView) query.set("view", nextView);
    if (next !== "/") query.set("next", next);
    const text = query.toString();
    return text ? `/auth?${text}` : "/auth";
  };
  const isCreateView = view === "create";
  const isForgotView = view === "forgot";
  const oauthProviders = enabledOAuthProviders();

  return (
    <main className="viewer-editorial h-full overflow-y-auto bg-[var(--bg-canvas-deep)] text-[var(--text-primary)]">
      <DeviceCacheReset />
      <div className="mx-auto grid min-h-full w-full max-w-6xl items-center gap-5 px-5 py-6 sm:gap-8 sm:py-10 lg:grid-cols-[0.92fr_1.08fr]">
        <section className="rounded-lg border border-[var(--border-1)] bg-[var(--bg-elev-1)] p-5 shadow-[0_18px_45px_rgba(0,0,0,0.22)] sm:p-6">
          {/* On a phone the intro is short, so the form shows without a scroll. */}
          <div className="flex flex-col justify-between sm:min-h-[360px]">
            <div>
              <Link
                href="/"
                aria-label="Walkthru home"
                className="-m-1 inline-flex rounded-md p-1 text-[var(--text-primary)] transition-colors hover:bg-[var(--state-hover)] active:bg-[var(--state-pressed)] active:transition-none"
              >
                <WalkthroughLogo size={28} />
              </Link>
              <h1 className="mt-4 max-w-xl text-2xl font-semibold tracking-normal sm:mt-8 sm:text-4xl">
                Field capture without stopping the conversation.
              </h1>
              <p className="mt-4 max-w-xl text-sm leading-6 text-[var(--text-muted)] max-sm:hidden sm:mt-5 sm:text-base sm:leading-7">
                Sign in to prepare walkthroughs on desktop, cache them on mobile,
                and sync the spatial record back after capture.
              </p>
            </div>
            <p className="mt-3 text-[12px] leading-5 text-[var(--text-muted)] sm:mt-10">
              {isCreateView
                ? "Create an account, then return here to continue."
                : `Sign in with your ${SUITE_ACCOUNT_NAME}. It is the same account on web and phone.`}
            </p>
          </div>
        </section>

        <section className="mx-auto w-full max-w-md">
          {isForgotView ? (
            <form action={requestPasswordResetAction} className={formClassName}>
              <h2 className="text-[15px] font-semibold">Reset password</h2>
              <p className="mt-2 text-[13px] leading-6 text-[var(--text-muted)]">
                Enter your email and we will send you a link to choose a new
                password.
              </p>
              <label className={labelClassName} htmlFor="forgot-email">
                Email
              </label>
              <input
                id="forgot-email"
                name="email"
                type="email"
                required
                autoComplete="email"
                className={inputClassName}
              />
              <button className="mt-6 h-10 w-full rounded-md bg-[var(--accent)] px-4 text-[13px] font-semibold text-[var(--on-accent)] transition-colors hover:bg-[var(--accent-hover)]">
                Send reset link
              </button>
              <Link href={authHref()} className={secondaryButtonClassName}>
                Back to sign in
              </Link>
            </form>
          ) : isCreateView ? (
            <form action={signUpAction} className={formClassName}>
              {nextField}
              <h2 className="text-[15px] font-semibold">Create account</h2>
              <p className="mt-2 text-[13px] leading-6 text-[var(--text-muted)]">
                Start a shared owner profile.
              </p>
              <label className={labelClassName} htmlFor="signup-name">
                Name
              </label>
              <input
                id="signup-name"
                name="displayName"
                className={inputClassName}
              />
              <label className={labelClassName} htmlFor="signup-email">
                Email
              </label>
              <input
                id="signup-email"
                name="email"
                type="email"
                required
                autoComplete="email"
                className={inputClassName}
              />
              <label className={labelClassName} htmlFor="signup-password">
                Password
              </label>
              <input
                id="signup-password"
                name="password"
                type="password"
                required
                minLength={MIN_PASSWORD_LENGTH}
                autoComplete="new-password"
                className={inputClassName}
              />
              <button className="mt-6 h-10 w-full rounded-md bg-[var(--accent)] px-4 text-[13px] font-semibold text-[var(--on-accent)] transition-colors hover:bg-[var(--accent-hover)]">
                Create account
              </button>
              <Link
                href={authHref()}
                className="mt-3 flex h-10 w-full items-center justify-center rounded-md border border-[var(--border-2)] bg-[var(--bg-elev-1)] px-4 text-[13px] font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-elev-2)] active:bg-[var(--state-pressed)] active:transition-none"
              >
                Back to sign in
              </Link>
            </form>
          ) : (
            <form action={signInAction} className={formClassName}>
              {nextField}
              <h2 className="text-[15px] font-semibold">Sign in</h2>
              <p className="mt-2 text-[13px] leading-6 text-[var(--text-muted)]">
                Continue to your workspace.
              </p>
              <label className={labelClassName} htmlFor="signin-email">
                Email
              </label>
              <input
                id="signin-email"
                name="email"
                type="email"
                required
                autoComplete="email"
                className={inputClassName}
              />
              <label className={labelClassName} htmlFor="signin-password">
                Password
              </label>
              <input
                id="signin-password"
                name="password"
                type="password"
                required
                autoComplete="current-password"
                className={inputClassName}
              />
              <div className="mt-2 flex justify-end">
                <Link
                  href={authHref("forgot")}
                  className="text-[12px] font-medium text-[var(--text-secondary)] underline-offset-2 hover:text-[var(--text-primary)] hover:underline active:text-[var(--accent)]"
                >
                  Forgot password?
                </Link>
              </div>
              <button className="mt-5 h-10 w-full rounded-md bg-[var(--accent)] px-4 text-[13px] font-semibold text-[var(--on-accent)] transition-colors hover:bg-[var(--accent-hover)]">
                Sign in
              </button>
              <Link
                href={authHref("create")}
                className="mt-3 flex h-10 w-full items-center justify-center rounded-md border border-[var(--border-2)] bg-[var(--bg-elev-1)] px-4 text-[13px] font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-elev-2)] active:bg-[var(--state-pressed)] active:transition-none"
              >
                Create account
              </Link>
            </form>
          )}

          {!isForgotView && oauthProviders.length > 0 ? (
            <form
              action={signInWithOAuthAction}
              className={`${formClassName} mt-4`}
            >
              {nextField}
              <p className="text-[12px] font-medium text-[var(--text-secondary)]">
                Or continue with
              </p>
              {oauthProviders.map((provider) => (
                <button
                  key={provider}
                  name="provider"
                  value={provider}
                  className={secondaryButtonClassName}
                >
                  <OAuthProviderIcon provider={provider} />
                  {OAUTH_PROVIDER_LABELS[provider]}
                </button>
              ))}
            </form>
          ) : null}

          {error ? (
            <p className="mt-5 rounded-md border border-[var(--destructive)] bg-[var(--destructive-bg)] px-4 py-3 text-[13px] leading-6 text-[var(--text-primary)]">
              {error}
            </p>
          ) : null}
        </section>
      </div>
    </main>
  );
}
