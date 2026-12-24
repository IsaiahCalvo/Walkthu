import type { ReactNode } from "react";

import { signInHereHref } from "@/lib/sign-in-here";

/**
 * A side panel that needs an account, on a file opened with none: Survey's
 * quiet centred line with one way forward (AccountNeededNote.jsx). The rail
 * keeps every button, so no icon sits elsewhere than in Survey.
 */
export function AccountNeededNote({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div data-needs-account={name} className="select-none px-5 py-8 text-center text-[13px] leading-[1.4] text-[var(--ink-muted)] phone:text-[14px]">
      <div>{children}</div>
      <a href={signInHereHref()} data-state-control className="mt-3 inline-flex h-7 items-center rounded-[6px] border border-[var(--edge)] px-3 font-semibold text-[var(--ink)] phone:h-11 phone:px-[18px]">Sign in</a>
    </div>
  );
}
