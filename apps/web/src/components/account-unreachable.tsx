import { TryAgainButton } from "@/components/try-again-button";
import { buttonClass } from "@/components/upload/home/home-control-classes";

/**
 * Someone is signed in here, but nobody could say so: the server is out of
 * reach, or a company's web filter answered in its place. The sign-in page
 * would tell them they were signed out. The files with no account need no
 * server, so those pages open as ever.
 */
export function AccountUnreachable({ onRetry }: { onRetry: () => void }) {
  const offline = navigator.onLine === false;
  return (
    <main className="flex h-full items-center justify-center bg-[var(--bg-canvas)] px-6">
      <div role="alert" className="max-w-md text-center">
        <h1 className="text-lg font-semibold text-[var(--text-primary)]">{offline ? "You’re offline" : "Can’t reach Walkthru"}</h1>
        <p className="mb-3 mt-1 text-sm text-[var(--text-muted)]">
          {offline
            ? "You’re still signed in. Your files open by themselves when you’re back online."
            : "You’re still signed in. Check your connection and try again."}
        </p>
        <TryAgainButton className={buttonClass("ghost")} onAgain={onRetry} />
      </div>
    </main>
  );
}

/** The pages that show an account's own files. The others open for anyone. */
export const needsAccount = (pathname: string) => /^\/(?:$|settings|walkthroughs\/|survey-projects\/|import)/.test(pathname);
