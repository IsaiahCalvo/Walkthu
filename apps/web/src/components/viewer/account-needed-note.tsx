import type { ReactNode } from "react";

import { BUTTON } from "@/components/upload/home/home-control-classes";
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
      <a href={signInHereHref()} data-state-control className={`${BUTTON} mt-3 inline-flex`}>Sign in</a>
    </div>
  );
}
