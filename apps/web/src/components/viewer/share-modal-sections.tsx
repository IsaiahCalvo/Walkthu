import { inviteViewerAction, type ShareLinkRecord } from "@/app/actions/share-actions";
import { formatExpiryLabel } from "@/lib/share-links";
import type { ExpiryChoice, ShareModalSection } from "./share-modal-model";

export function ShareTabStrip({
  section,
  onSectionChange,
  guestLinksOn = false,
}: {
  section: ShareModalSection;
  onSectionChange: (section: ShareModalSection) => void;
  guestLinksOn?: boolean;
}) {
  const tabs: ReadonlyArray<readonly [ShareModalSection, string]> = [
    ["public-link", "Public link"],
    ["invite", "Invite by email"],
    ...(guestLinksOn ? ([["guest-edit", "Guest edit"]] as const) : []),
  ];
  return (
    <div className="mt-4 flex gap-1 border-b border-[var(--rule)]">
      {tabs.map(([id, label]) => (
        <button
          key={id}
          type="button"
          onClick={() => onSectionChange(id)}
          data-active={section === id}
          className={`-mb-px rounded-t-[2px] border border-b-0 px-3 py-1.5 text-[12px] font-medium ${
            section === id
              ? "border-[var(--rule)] bg-[var(--accent-bg)] text-[var(--ink)]"
              : "border-transparent text-[var(--ink-muted)] hover:bg-[var(--state-hover)] hover:text-[var(--ink)] active:bg-[var(--state-pressed)] active:transition-none"
          }`}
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
    <section className="mt-4 space-y-4">
      <div>
        <h3 className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--ink-quiet)]">
          Create new link
        </h3>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <select
            aria-label="Expiry"
            value={expiryChoice}
            onChange={(e) => onExpiryChoiceChange(e.target.value as ExpiryChoice)}
            className="cursor-pointer rounded-[2px] border border-[var(--rule)] bg-[var(--paper-deep)] px-2 py-1.5 text-[13px] text-[var(--ink)] outline-none transition-colors hover:bg-[var(--bg-elev-3)]"
          >
            <option value="7d">Expires in 7 days</option>
            <option value="30d">Expires in 30 days</option>
            <option value="never">Never expires</option>
            <option value="custom">Custom date…</option>
          </select>
          {expiryChoice === "custom" ? (
            <input
              type="date"
              value={customExpiry}
              onChange={(e) => onCustomExpiryChange(e.target.value)}
              className="rounded-[2px] border border-[var(--rule)] bg-[var(--paper-deep)] px-2 py-1.5 text-[13px] text-[var(--ink)] outline-none"
            />
          ) : null}
          <button
            type="button"
            onClick={onCreate}
            disabled={busy}
            className="rounded-[2px] border border-[var(--accent)] bg-[var(--accent)] px-3 py-1.5 text-[13px] font-medium text-[var(--on-accent)] disabled:opacity-50 hover:border-[var(--accent-hover)] hover:bg-[var(--accent-hover)] active:border-[var(--accent-pressed)] active:bg-[var(--accent-pressed)] active:transition-none disabled:cursor-not-allowed disabled:hover:bg-[var(--accent)]"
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
        <h3 className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--ink-quiet)]">
          Active links ({active.length})
        </h3>
        {active.length === 0 ? (
          <p className="mt-2 text-[12px] text-[var(--ink-muted)]">
            No active links yet.
          </p>
        ) : (
          <ul className="mt-2 space-y-2">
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
            className="text-[12px] text-[var(--ink-muted)] hover:text-[var(--ink)]"
          >
            {showRevoked ? "Hide" : "Show"} revoked / expired ({revoked.length})
          </button>
          {showRevoked ? (
            <ul className="mt-2 space-y-1 text-[12px] text-[var(--ink-muted)]">
              {revoked.map((link) => (
                <li
                  key={link.id}
                  className="truncate rounded-[2px] border border-[var(--rule)] bg-[var(--paper-deep)] px-2 py-1 line-through"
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
      className="rounded-[2px] border border-[var(--rule)] bg-[var(--paper-deep)] p-2 text-[12px]"
    >
      <div className="flex items-center gap-2">
        <input
          readOnly
          value={displayValue}
          onFocus={(e) => e.currentTarget.select()}
          className="flex-1 rounded-[2px] border border-[var(--rule-strong)] bg-[var(--paper)] px-2 py-1 text-[12px] text-[var(--ink)] outline-none"
        />
        <button
          type="button"
          onClick={() => {
            if (link.url) onCopy(link.url);
          }}
          disabled={!link.url}
          className="rounded-[2px] border border-[var(--rule-strong)] bg-[var(--paper)] px-2 py-1 text-[12px] text-[var(--ink)] hover:bg-[var(--state-hover)] active:bg-[var(--state-pressed)] active:transition-none disabled:cursor-not-allowed"
        >
          Copy
        </button>
        <button
          type="button"
          onClick={() => onRevoke(link.id)}
          disabled={busy}
          className="rounded-[2px] border border-[var(--accent)] px-2 py-1 text-[12px] text-[var(--accent)] disabled:opacity-50 hover:bg-[var(--accent-tint)] active:bg-[var(--state-pressed)] active:transition-none disabled:cursor-not-allowed"
        >
          Revoke
        </button>
      </div>
      <div className="mt-1 flex items-center gap-3 text-[var(--ink-muted)]">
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
      <h3 className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--ink-quiet)]">
        Invite by email
      </h3>
      <form action={inviteViewerAction} className="mt-2 flex items-center gap-2">
        <input type="hidden" name="walkthroughId" value={walkthroughId} />
        <input
          name="inviteeEmail"
          type="email"
          required
          placeholder="name@example.com"
          className="flex-1 rounded-[2px] border border-[var(--rule)] bg-[var(--paper-deep)] px-3 py-2 text-[13px] text-[var(--ink)] outline-none placeholder:text-[var(--ink-quiet)] focus:border-[var(--accent)]"
        />
        <button
          type="submit"
          className="rounded-[2px] border border-[var(--accent)] bg-[var(--accent)] px-4 py-2 text-[13px] font-medium text-[var(--on-accent)] hover:border-[var(--accent-hover)] hover:bg-[var(--accent-hover)] active:border-[var(--accent-pressed)] active:bg-[var(--accent-pressed)] active:transition-none disabled:cursor-not-allowed disabled:hover:bg-[var(--accent)]"
        >
          Send invite
        </button>
      </form>
    </section>
  );
}
