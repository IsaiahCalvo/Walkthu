import Link from "next/link";

/**
 * Fills a panel that needs an account when the open PDF has none (KAL-666):
 * a short reason and a way to sign in.
 */
export function AccountNeededNote({ children }: { children: React.ReactNode }) {
  return (
    <div
      data-testid="account-needed-note"
      className="flex h-full flex-col items-center justify-center gap-3 px-5 py-8 text-center"
    >
      <p className="max-w-[240px] text-[13px] leading-5 text-[var(--text-muted)]">{children}</p>
      <Link
        href="/auth"
        className="flex h-8 items-center rounded-md border border-[var(--border-2)] bg-[var(--bg-elev-1)] px-3 text-[13px] font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-elev-2)] active:bg-[var(--bg-canvas-deep)] pointer-coarse:h-11"
      >
        Sign in
      </Link>
    </div>
  );
}
