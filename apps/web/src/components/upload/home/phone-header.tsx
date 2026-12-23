import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import { CountWords } from "./count-words";

/**
 * What a Home page puts in a phone's header row (the rail's, home-sidebar.tsx):
 * Survey's row 1 is the menu and title, then the count over the free space,
 * then Select, then your picture (KAL-907 round 5). Documents, Projects,
 * Templates and Archive all fill it, so the title is never drawn twice.
 */
export function PhoneHeaderRow({
  slot,
  count,
  countTestId,
  children,
}: {
  slot: HTMLElement;
  count: string;
  countTestId?: string;
  /** Select, after the count. */
  children?: ReactNode;
}) {
  return createPortal(
    <>
      <span
        data-testid={countTestId}
        aria-live="polite"
        className="min-w-0 mt-2 flex-1 self-start truncate text-[11px] leading-[14.85px] text-[var(--ink-muted)]"
        data-home-phone-count=""
      >
        <CountWords label={count} />
      </span>
      {children}
    </>,
    slot,
  );
}
