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
  const triggerRef = useRef<HTMLButtonElement>(null);
  const router = useRouter();

  useEffect(() => {
    function onClickOutside(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    if (open) {
      const keydown = (event: KeyboardEvent) => {
        if (event.key === "Escape") { event.stopPropagation(); setOpen(false); triggerRef.current?.focus(); }
      };
      document.addEventListener("mousedown", onClickOutside);
      document.addEventListener("keydown", keydown);
      return () => { document.removeEventListener("mousedown", onClickOutside); document.removeEventListener("keydown", keydown); };
    }
  }, [open]);

  function openSettings() {
    setOpen(false);
    // Deep-link into the home Settings section. Home reads `?section` on mount.
    router.push("/?section=settings");
  }

  return (
    <div ref={ref} className="survey-controls relative mx-auto w-7" data-testid="avatar-menu">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label="User menu"
        title="Account"
        aria-haspopup="menu"
        aria-expanded={open}
        className="flex h-7 w-7 items-center justify-center rounded-full text-[var(--text-secondary)] hover:bg-[var(--bg-elev-2)] hover:text-[var(--accent)]"
      >
        <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"><circle cx="12" cy="8" r="3.5" /><path d="M5 21v-2a7 7 0 0 1 14 0v2" /></svg>
      </button>
      {open ? (
        <div
          data-testid="avatar-menu-panel"
          className="absolute bottom-full left-0 z-[6500] mb-2 w-56 rounded-lg border border-[var(--border-2)] bg-[var(--bg-elev-1)] p-2 shadow-[0_8px_24px_rgba(0,0,0,0.35)]"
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
            className="block w-full rounded-[2px] px-3 py-2 text-left text-[12px] text-[var(--text-secondary)] hover:bg-[var(--bg-elev-1)] hover:text-[var(--text-primary)]"
          >
            Settings
          </button>
          <form action={signOutAction}>
            <button
              type="submit"
              className="block w-full rounded-[2px] px-3 py-2 text-left text-[12px] text-[var(--text-secondary)] hover:bg-[var(--bg-elev-1)] hover:text-[var(--text-primary)]"
            >
              Sign out
            </button>
          </form>
        </div>
      ) : null}
    </div>
  );
}
