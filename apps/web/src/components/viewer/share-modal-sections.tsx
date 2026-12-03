import { inviteViewerAction, type ShareLinkRecord } from "@/app/actions/share-actions";
import { formatExpiryLabel } from "@/lib/share-links";
import type { ExpiryChoice, ShareModalSection } from "./share-modal-model";
import { customExpiryDayRange } from "./share-expiry-day";
import { PICK_OFF, PICK_ON } from "../upload/home/home-control-classes";
import {
  DIALOG_INPUT,
  DIALOG_SECTION,
  DIALOG_SELECT,
  buttonClass,
} from "../dialog-look";

export function ShareTabStrip({
  section,
  onSectionChange,
  guestLinksOn = false,
  invitesOn = false,
}: {
  section: ShareModalSection;
  onSectionChange: (section: ShareModalSection) => void;
  guestLinksOn?: boolean;
  /**
   * Invite by email stays hidden until it works end to end (#645): today it
   * sends no email and the invitee gets an editor whose every change fails.
   */
  invitesOn?: boolean;
}) {
  const tabs: ReadonlyArray<readonly [ShareModalSection, string]> = [
    ["public-link", "Public link"],
    ...(invitesOn ? ([["invite", "Invite by email"]] as const) : []),
    ...(guestLinksOn ? ([["guest-edit", "Guest edit"]] as const) : []),
  ];
  return (
    <div
      role="tablist"
      aria-label="Share options"
      className="inline-flex w-fit overflow-hidden rounded-[6px] border border-[var(--rule-strong)] bg-[var(--paper-deep)]"
    >
      {tabs.map(([id, label], i) => (
        <button
          key={id}
          type="button"
          role="tab"
          aria-selected={section === id}
          onClick={() => onSectionChange(id)}
          data-active={section === id}
          className={`h-7 px-2.5 text-[12px] ${
            section === id ? `${PICK_ON} font-semibold` : PICK_OFF
          } ${i < tabs.length - 1 ? "border-r border-[var(--rule-strong)]" : ""}`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

export function PublicLinksSection({
  active,
  revoked,
  showRevoked,
  expiryChoice,
  customExpiry,
  busy,
  error,
  copyFeedback,
  onExpiryChoiceChange,
  onCustomExpiryChange,
  onCreate,
  onCopy,
  onRevoke,
  onToggleRevoked,
}: {
  active: ShareLinkRecord[];
  revoked: ShareLinkRecord[];
  showRevoked: boolean;
  expiryChoice: ExpiryChoice;
  customExpiry: string;
  busy: boolean;
  error: string | null;
  copyFeedback: string | null;
  onExpiryChoiceChange: (choice: ExpiryChoice) => void;
  onCustomExpiryChange: (value: string) => void;
  onCreate: () => void;
  onCopy: (url: string) => void;
  onRevoke: (shareLinkId: string) => void;
  onToggleRevoked: () => void;
}) {
  return (
    <section className="mt-4 space-y-5">
      <div>
        <h3 className={DIALOG_SECTION}>
          Create new link
        </h3>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <select
            aria-label="Expiry"
            value={expiryChoice}
            onChange={(e) => onExpiryChoiceChange(e.target.value as ExpiryChoice)}
            className={DIALOG_SELECT}
          >
            <option value="7d">Expires in 7 days</option>
            <option value="30d">Expires in 30 days</option>
            <option value="custom">Custom date…</option>
          </select>
          {expiryChoice === "custom" ? (
            <input
              type="date"
              aria-label="Expiry date"
              {...customExpiryDayRange()}
              value={customExpiry}
              onChange={(e) => onCustomExpiryChange(e.target.value)}
              className={`${DIALOG_INPUT} h-[30px] w-auto text-[12px]`}
            />
          ) : null}
          <button
            type="button"
            onClick={onCreate}
            disabled={busy}
            data-tone="accent"
            className={buttonClass("primary", "md")}
          >
            Create link
          </button>
        </div>
        {copyFeedback ? (
          <p className="mt-2 text-[12px] text-[var(--ink-muted)]">
            {copyFeedback}
          </p>
        ) : null}
        {error ? (
          <p role="alert" className="mt-2 text-[12px] text-[var(--danger-text)]">
            {error}
          </p>
        ) : null}
      </div>

      <div>
        <h3 className={DIALOG_SECTION}>
          Active links ({active.length})
        </h3>
        {active.length === 0 ? (
          <p className="mt-2 text-[12px] text-[var(--ink-muted)]">
            No active links yet.
          </p>
        ) : (
          <ul className="mt-1">
            {active.map((link) => (
              <ShareLinkRow
                key={link.id}
                link={link}
                busy={busy}
                onCopy={onCopy}
                onRevoke={onRevoke}
              />
            ))}
          </ul>
        )}
      </div>

      {revoked.length > 0 ? (
        <div>
          <button
            type="button"
            onClick={onToggleRevoked}
            className={buttonClass("ghost", "xs")}
          >
            {showRevoked ? "Hide" : "Show"} revoked / expired ({revoked.length})
          </button>
          {showRevoked ? (
            <ul className="mt-1 text-[12px] text-[var(--ink-muted)]">
              {revoked.map((link) => (
                <li
                  key={link.id}
                  className="truncate border-b border-[var(--rule)] py-1.5 line-through last:border-b-0"
                  title={shareLinkDisplayValue(link)}
                >
                  {shareLinkDisplayValue(link)}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

function ShareLinkRow({
  link,
  busy,
  onCopy,
  onRevoke,
}: {
  link: ShareLinkRecord;
  busy: boolean;
  onCopy: (url: string) => void;
  onRevoke: (shareLinkId: string) => void;
}) {
  const displayValue = shareLinkDisplayValue(link);
  return (
    <li
      data-testid="share-link-row"
      className="border-b border-[var(--rule)] py-2.5 text-[12px] last:border-b-0"
    >
      <div className="flex items-center gap-2">
        <input
          readOnly
          value={displayValue}
          onFocus={(e) => e.currentTarget.select()}
          aria-label="Share link"
          className={`${DIALOG_INPUT} h-7 flex-1 text-[12px]`}
        />
        <button
          type="button"
          onClick={() => {
            if (link.url) onCopy(link.url);
          }}
          disabled={!link.url}
          className={buttonClass("ghost")}
        >
          Copy
        </button>
        <button
          type="button"
          onClick={() => onRevoke(link.id)}
          disabled={busy}
          className={buttonClass("danger-outline")}
        >
          Revoke
        </button>
      </div>
      <div className="mt-1.5 flex flex-wrap items-center gap-x-3 text-[var(--ink-muted)]">
        <span>{formatExpiryLabel(link.expiresAt)}</span>
        <span>
          · {link.viewCount} view{link.viewCount === 1 ? "" : "s"}
        </span>
        {link.lastViewedAt ? (
          <span>· last viewed {new Date(link.lastViewedAt).toLocaleString()}</span>
        ) : null}
      </div>
    </li>
  );
}

function shareLinkDisplayValue(link: ShareLinkRecord): string {
  return link.url ?? `Stored link ${link.tokenPrefix ?? "hidden"}...`;
}

export function InviteSection({ walkthroughId }: { walkthroughId: string }) {
  return (
    <section className="mt-4">
      <h3 className={DIALOG_SECTION}>
        Invite by email
      </h3>
      <form action={inviteViewerAction} className="mt-2 flex items-center gap-2">
        <input type="hidden" name="walkthroughId" value={walkthroughId} />
        <input
          name="inviteeEmail"
          type="email"
          required
          placeholder="name@example.com"
          className={`${DIALOG_INPUT} flex-1`}
        />
        <button
          type="submit"
          className={buttonClass("primary", "md")}
        >
          Send invite
        </button>
      </form>
    </section>
  );
}
