import type { ReactNode } from "react";

/** What an empty side panel says: Survey's one centred grey line, no box
 *  (its .comments-empty). Media, Audio and Summary all use it, so the panels
 *  of one rail read as one set. */
export function PanelEmptyLine({ children }: { children: ReactNode }) {
  return (
    <p className="m-0 px-5 py-8 text-center text-[13px] leading-[1.4] text-[var(--text-muted)]">
      {children}
    </p>
  );
}
