import Link from "next/link";
import { signInAction, signUpAction } from "./actions";

type AuthPageProps = {
  searchParams: Promise<{ error?: string }>;
};

export default async function AuthPage({ searchParams }: AuthPageProps) {
  const { error } = await searchParams;

  return (
    <main className="min-h-screen bg-[#f7f8fa] text-[#14171f]">
      <div className="mx-auto flex min-h-screen w-full max-w-5xl items-center px-5 py-8">
        <section className="grid w-full gap-5 md:grid-cols-[0.9fr_1.1fr]">
          <div className="flex flex-col justify-between rounded-lg border border-[#d8dde8] bg-white p-6">
            <div>
              <Link href="/" className="text-sm font-semibold text-[#2563eb]">
                Walkthrough
              </Link>
              <h1 className="mt-8 text-3xl font-semibold tracking-normal">
                Field capture without stopping the conversation.
              </h1>
              <p className="mt-4 max-w-md text-sm leading-6 text-[#5b6475]">
                Sign in to prepare walkthroughs on desktop, cache them on mobile,
                and sync the spatial record back after capture.
              </p>
            </div>
            <p className="mt-10 text-xs text-[#7b8494]">
              Email/password auth is used for Phase 1 across web and native.
            </p>
          </div>

          <div className="grid gap-5 sm:grid-cols-2">
            <form action={signInAction} className="rounded-lg border border-[#d8dde8] bg-white p-5">
              <h2 className="text-lg font-semibold">Sign in</h2>
              <label className="mt-5 block text-sm font-medium" htmlFor="signin-email">
                Email
              </label>
              <input
                id="signin-email"
                name="email"
                type="email"
                required
                className="mt-2 w-full rounded-md border border-[#cbd3df] px-3 py-2 text-sm"
              />
              <label className="mt-4 block text-sm font-medium" htmlFor="signin-password">
                Password
              </label>
              <input
                id="signin-password"
                name="password"
                type="password"
                required
                className="mt-2 w-full rounded-md border border-[#cbd3df] px-3 py-2 text-sm"
              />
              <button className="mt-5 w-full rounded-md bg-[#1f2937] px-4 py-2 text-sm font-semibold text-white">
                Sign in
              </button>
            </form>

            <form action={signUpAction} className="rounded-lg border border-[#d8dde8] bg-white p-5">
              <h2 className="text-lg font-semibold">Create account</h2>
              <label className="mt-5 block text-sm font-medium" htmlFor="signup-name">
                Name
              </label>
              <input
                id="signup-name"
                name="displayName"
                className="mt-2 w-full rounded-md border border-[#cbd3df] px-3 py-2 text-sm"
              />
              <label className="mt-4 block text-sm font-medium" htmlFor="signup-email">
                Email
              </label>
              <input
                id="signup-email"
                name="email"
                type="email"
                required
                className="mt-2 w-full rounded-md border border-[#cbd3df] px-3 py-2 text-sm"
              />
              <label className="mt-4 block text-sm font-medium" htmlFor="signup-password">
                Password
              </label>
              <input
                id="signup-password"
                name="password"
                type="password"
                required
                minLength={6}
                className="mt-2 w-full rounded-md border border-[#cbd3df] px-3 py-2 text-sm"
              />
              <button className="mt-5 w-full rounded-md bg-[#2563eb] px-4 py-2 text-sm font-semibold text-white">
                Create account
              </button>
            </form>
          </div>

          {error ? (
            <p className="rounded-md border border-[#f0b8b8] bg-[#fff5f5] px-4 py-3 text-sm text-[#8a1f1f] md:col-span-2">
              {error}
            </p>
          ) : null}
        </section>
      </div>
    </main>
  );
}
