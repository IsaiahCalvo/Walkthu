import Link from "next/link";
import { signOutAction } from "@/app/auth/actions";
import type { CurrentUser } from "@/lib/auth";

export function AppHeader({ user }: { user: CurrentUser }) {
  return (
    <header className="border-b border-[var(--border-1)] bg-[var(--bg-chrome)]">
      <div className="mx-auto flex min-h-14 w-full max-w-7xl items-center justify-between gap-4 px-4">
        <Link href="/" className="text-sm font-semibold text-[var(--text-primary)]">
          Walk<span className="text-[var(--accent)]">through</span>
        </Link>
        <div className="flex items-center gap-3 text-sm">
          <span className="hidden text-[var(--text-muted)] sm:inline">{user.email}</span>
          <form action={signOutAction}>
            <button className="rounded-md border border-[var(--border-2)] px-3 py-1.5 text-sm font-medium text-[var(--text-secondary)]">
              Sign out
            </button>
          </form>
        </div>
      </div>
    </header>
  );
}
