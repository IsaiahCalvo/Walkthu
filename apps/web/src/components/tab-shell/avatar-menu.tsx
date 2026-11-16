"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { signOutAction } from "@/app/auth/actions";
import { isWebFeatureOn, webReleaseChannel } from "@/lib/release-channel";
import { surveyAppUrl } from "@/lib/suite-apps";

type Props = {
  user: { id: string; email: string | null; displayName: string | null };
};

export function AvatarMenu({ user }: Props) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const router = useRouter();
  // The panel only renders after a click, never on the server, so reading the
  // per-browser flag override here cannot cause a hydration mismatch.
  const [suiteOn] = useState(() => isWebFeatureOn("suite"));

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
        className="flex h-8 w-8 items-center justify-center rounded-[2px] border border-[var(--border-2)] bg-[var(--bg-elev-1)] text-[12px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-elev-2)] hover:text-[var(--text-primary)]"
      >
        {initial}
      </button>
      {open ? (
        <div
          data-testid="avatar-menu-panel"
          // z-[90], the menu level: the page under the tab strip is positioned
          // and later in the tree, so without it the page painted over this
          // panel and the menu could not be seen or clicked.
          className="absolute right-0 top-10 z-[90] w-56 rounded-[2px] border border-[var(--border-1)] bg-[var(--bg-chrome)] p-2 shadow-[0_18px_45px_rgba(0,0,0,0.42)]"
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
          {suiteOn ? (
            <a
              href={surveyAppUrl(webReleaseChannel())}
              target="_blank"
              rel="noopener"
              role="menuitem"
              onClick={() => setOpen(false)}
              className="block w-full rounded-[2px] px-3 py-2 text-left text-[12px] text-[var(--text-secondary)] hover:bg-[var(--bg-elev-1)] hover:text-[var(--text-primary)]"
            >
              Open Survey
              <span className="block text-[11px] text-[var(--text-muted)]">
                Same account as Walkthru
              </span>
            </a>
          ) : null}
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
