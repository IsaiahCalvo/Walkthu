import Link from "next/link";
import { signOutAction } from "@/app/auth/actions";
import type { CurrentUser } from "@/lib/auth";

export function AppHeader({ user }: { user: CurrentUser }) {
  return (
    <header className="border-b border-[#d8dde8] bg-white">
      <div className="mx-auto flex min-h-14 w-full max-w-7xl items-center justify-between gap-4 px-4">
        <Link href="/" className="text-sm font-semibold text-[#111827]">
          Walk<span className="text-[var(--accent)]">through</span>
        </Link>
        <div className="flex items-center gap-3 text-sm">
          <span className="hidden text-[#667085] sm:inline">{user.email}</span>
          <form action={signOutAction}>
            <button className="rounded-md border border-[#cbd3df] px-3 py-1.5 text-sm font-medium text-[#344054]">
              Sign out
            </button>
          </form>
        </div>
      </div>
    </header>
  );
}
