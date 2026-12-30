import type { ReactNode } from "react";
import { buttonClass } from "./home-control-classes";
import { HomeIcon, type HomeIconName } from "./home-icons";

/** Survey's content-type colours (utils/contentTypeColors.js): a document's
 * glyph is blue, a template's purple, in an empty state's tile. Deeper in
 * light mode, where the pale ones hardly show on the grey tile. */
const CONTENT_COLOUR: Partial<Record<HomeIconName, string>> = {
  document: "var(--glyph-document)",
  template: "var(--glyph-template)",
};

/**
 * Survey's EmptyState (HubShell.jsx), the one empty look on every Home page:
 * a 44px raised tile with a 20px glyph, a line (and, with a sentence under it,
 * a 13px/600 headline over 12px quiet words, at most 320px wide), then the
 * main action as the coral button with its 12px glyph and a quiet word
 * button. `top` is the room above it, Survey's 96px for a page with nothing
 * yet and 48px for a list a search or filter emptied; a phone adds none.
 */
export function HomeEmptyState({
  icon,
  line,
  description,
  actionLabel,
  actionIcon = "plus",
  onAction,
  actionDisabled = false,
  secondaryLabel,
  onSecondary,
  top = 0,
  testId,
  children,
}: {
  icon: HomeIconName;
  line: string;
  description?: string;
  actionLabel?: string;
  actionIcon?: HomeIconName | null;
  onAction?: () => void;
  actionDisabled?: boolean;
  secondaryLabel?: string;
  onSecondary?: () => void;
  top?: number;
  testId?: string;
  children?: ReactNode;
}) {
  return (
    <div className="phone:pt-0!" style={{ paddingTop: top }} data-testid={testId} data-home-empty={icon}>
      <div className="flex flex-col items-center justify-center gap-2.5 px-4 py-10 text-center">
        <span
          aria-hidden="true"
          className="grid h-11 w-11 place-items-center rounded-[10px] border border-[var(--border)] bg-[var(--surface-3)]"
          style={{ color: CONTENT_COLOUR[icon] ?? "var(--ink)" }}
        >
          <HomeIcon name={icon} size={20} />
        </span>
        {description ? (
          <div className="flex max-w-[320px] flex-col gap-1">
            <p className="text-[13px] font-semibold leading-[1.4] text-[var(--ink)]">{line}</p>
            <p className="text-[12px] leading-[1.5] [overflow-wrap:anywhere] text-[var(--ink-muted)]">{description}</p>
          </div>
        ) : (
          <p className="text-[13px] leading-[1.4] text-[var(--ink-muted)]">{line}</p>
        )}
        {actionLabel ? (
          <button type="button" className={buttonClass("primary")} disabled={actionDisabled} onClick={onAction}>
            {actionIcon ? <HomeIcon name={actionIcon} size={12} style={{ width: 12, height: 12 }} /> : null}
            {actionLabel}
          </button>
        ) : null}
        {secondaryLabel ? (
          <button type="button" className={buttonClass("word")} onClick={onSecondary}>
            {secondaryLabel}
          </button>
        ) : null}
        {children}
      </div>
    </div>
  );
}
