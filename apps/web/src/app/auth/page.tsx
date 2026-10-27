import Link from "next/link";
import { WalkthroughLogo } from "@/components/brand/WalkthroughLogo";
import { agentIdOrigin } from "@/lib/agents/agentid-config";
import { signInWithAgentId } from "./agentid-action";
import { signInAction, signUpAction } from "./actions";

type AuthPageProps = {
  searchParams: Promise<{ error?: string; view?: string }>;
};

const inputClassName =
  "mt-2 h-10 w-full rounded-md border border-[var(--border-2)] bg-[var(--bg-elev-1)] px-3 text-[13px] text-[var(--text-primary)] outline-none transition-colors placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:bg-[var(--bg-tab-active)]";

const labelClassName =
  "mt-4 block text-[12px] font-medium text-[var(--text-secondary)] sm:mt-5";

const formClassName =
  "rounded-lg border border-[var(--border-1)] bg-[var(--bg-chrome)] p-5 shadow-[0_18px_45px_rgba(0,0,0,0.22)]";

export default async function AuthPage({ searchParams }: AuthPageProps) {
  const { error, view } = await searchParams;
  const isCreateView = view === "create";

  return (
    <main className="viewer-editorial h-full overflow-y-auto bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <div className="mx-auto grid min-h-full w-full max-w-6xl items-center gap-5 px-5 py-6 sm:gap-8 sm:py-10 lg:grid-cols-[0.92fr_1.08fr]">
        <section className="rounded-lg border border-[var(--border-1)] bg-[var(--bg-chrome)] p-5 shadow-[0_18px_45px_rgba(0,0,0,0.22)] sm:p-6">
          <div className="flex min-h-[280px] flex-col justify-between sm:min-h-[360px]">
            <div>
              <Link
                href="/"
                aria-label="Walkthrough home"
                className="inline-flex text-[var(--text-primary)]"
              >
                <WalkthroughLogo size={28} />
              </Link>
              <h1 className="mt-7 max-w-xl text-3xl font-semibold tracking-normal sm:mt-8 sm:text-4xl">
                Field capture without stopping the conversation.
              </h1>
              <p className="mt-4 max-w-xl text-sm leading-6 text-[var(--text-muted)] sm:mt-5 sm:text-base sm:leading-7">
                Sign in to prepare walkthroughs on desktop, cache them on mobile,
                and sync the spatial record back after capture.
              </p>
            </div>
            <p className="mt-8 text-[12px] leading-5 text-[var(--text-muted)] sm:mt-10">
              {isCreateView
                ? "Create an account, then return here to continue."
                : "Use the same account on web and mobile."}
            </p>
          </div>
        </section>

        <section className="mx-auto w-full max-w-md">
          {isCreateView ? (
            <form action={signUpAction} className={formClassName}>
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
              <label className={labelClassName} htmlFor="signup-username">
                Username
              </label>
              <input
                id="signup-username"
                name="username"
                required
                autoComplete="username"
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
                minLength={6}
                autoComplete="new-password"
                className={inputClassName}
              />
              <button className="mt-6 h-10 w-full rounded-md bg-[var(--accent)] px-4 text-[13px] font-semibold text-white transition-colors hover:bg-[#c9674f]">
                Create account
              </button>
              <Link
                href="/auth"
                className="mt-3 flex h-10 w-full items-center justify-center rounded-md border border-[var(--border-2)] bg-[var(--bg-elev-1)] px-4 text-[13px] font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-elev-2)]"
              >
                Back to sign in
              </Link>
            </form>
          ) : (
            <form action={signInAction} className={formClassName}>
              <h2 className="text-[15px] font-semibold">Sign in</h2>
              <p className="mt-2 text-[13px] leading-6 text-[var(--text-muted)]">
                Continue to your workspace.
              </p>
              <label className={labelClassName} htmlFor="signin-username">
                Username
              </label>
              <input
                id="signin-username"
                name="username"
                required
                autoComplete="username"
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
              <button className="mt-6 h-10 w-full rounded-md bg-[var(--accent)] px-4 text-[13px] font-semibold text-white transition-colors hover:bg-[#c9674f]">
                Sign in
              </button>
              <Link
                href="/auth?view=create"
                className="mt-3 flex h-10 w-full items-center justify-center rounded-md border border-[var(--border-2)] bg-[var(--bg-elev-1)] px-4 text-[13px] font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-elev-2)]"
              >
                Create account
              </Link>
            </form>
          )}

          {!isCreateView && agentIdOrigin() ? (
            <form action={signInWithAgentId} className="mt-3">
              <button className="h-10 w-full rounded-md border border-[var(--border-2)] px-4 text-[13px] font-semibold">
                Continue with AgentID
              </button>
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
