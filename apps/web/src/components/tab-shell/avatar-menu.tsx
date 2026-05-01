"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { signOutAction } from "@/app/auth/actions";

type Props = {
  user: { id: string; email: string | null; displayName: string | null };
};

export function AvatarMenu({ user }: Props) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const router = useRouter();

  useEffect(() => {
    function onClickOutside(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    if (open) {
      document.addEventListener("mousedown", onClickOutside);
      return () => document.removeEventListener("mousedown", onClickOutside);
    }
  }, [open]);

  const initialSource =
    (user.displayName && user.displayName.trim()) || user.email || "?";
  const initial = initialSource.charAt(0).toUpperCase();

  function openSettings() {
    setOpen(false);
    // Deep-link into the home Settings section. Home reads `?section` on mount.
    router.push("/?section=settings");
  }

  return (
    <div ref={ref} className="relative" data-testid="avatar-menu">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label="User menu"
        aria-expanded={open}
        className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--bg-elev-1)] text-[13px] font-semibold text-[var(--text-secondary)] hover:bg-[var(--bg-elev-2)]"
      >
        {initial}
      </button>
      {open ? (
        <div
          data-testid="avatar-menu-panel"
          className="absolute right-0 top-10 w-56 rounded-md border border-[var(--border-1)] bg-[var(--bg-chrome)] p-2 shadow-lg"
          role="menu"
        >
          <div className="px-3 py-2">
            {user.displayName && user.displayName.trim() ? (
              <div className="truncate text-[13px] font-medium text-[var(--text-primary)]">
                {user.displayName}
              </div>
            ) : null}
            <div className="truncate text-[12px] text-[var(--text-muted)]">
              {user.email ?? "(no email)"}
            </div>
          </div>
          <div className="my-1 border-t border-[var(--border-1)]" />
          <button
            type="button"
            onClick={openSettings}
            className="block w-full rounded-md px-3 py-2 text-left text-[13px] text-[var(--text-secondary)] hover:bg-[var(--bg-elev-1)]"
          >
            Settings
          </button>
          <form action={signOutAction}>
            <button
              type="submit"
              className="block w-full rounded-md px-3 py-2 text-left text-[13px] text-[var(--text-secondary)] hover:bg-[var(--bg-elev-1)]"
            >
              Sign out
            </button>
          </form>
        </div>
      ) : null}
    </div>
  );
}
