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
    <div className="mt-4 flex gap-1 border-b border-[var(--rule,#2c2c2f)]">
      {tabs.map(([id, label]) => (
        <button
          key={id}
          type="button"
          onClick={() => onSectionChange(id)}
          data-active={section === id}
          className={`-mb-px rounded-t-[2px] border border-b-0 px-3 py-1.5 text-[12px] font-medium ${
            section === id
              ? "border-[var(--rule,#2c2c2f)] bg-[var(--paper-deep,#131315)] text-[var(--ink,#e8e7e2)]"
              : "border-transparent text-[var(--ink-muted,#8c8c8a)] hover:text-[var(--ink,#e8e7e2)]"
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
        <h3 className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--ink-quiet,#5c5c5a)]">
          Create new link
        </h3>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <select
            aria-label="Expiry"
            value={expiryChoice}
            onChange={(e) => onExpiryChoiceChange(e.target.value as ExpiryChoice)}
            className="rounded-[2px] border border-[var(--rule,#2c2c2f)] bg-[var(--paper-deep,#131315)] px-2 py-1.5 text-[13px] text-[var(--ink,#e8e7e2)] outline-none"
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
              className="rounded-[2px] border border-[var(--rule,#2c2c2f)] bg-[var(--paper-deep,#131315)] px-2 py-1.5 text-[13px] text-[var(--ink,#e8e7e2)] outline-none"
            />
          ) : null}
          <button
            type="button"
            onClick={onCreate}
            disabled={busy}
            className="rounded-[2px] border border-[var(--accent,#e07a5e)] bg-[var(--accent,#e07a5e)] px-3 py-1.5 text-[13px] font-medium text-white disabled:opacity-50"
          >
            Create link
          </button>
        </div>
        {copyFeedback ? (
          <p className="mt-2 text-[12px] text-[var(--ink-muted,#8c8c8a)]">
            {copyFeedback}
          </p>
        ) : null}
        {error ? (
          <p className="mt-2 text-[12px] text-[var(--accent,#e07a5e)]">
            {error}
          </p>
        ) : null}
      </div>

      <div>
        <h3 className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--ink-quiet,#5c5c5a)]">
          Active links ({active.length})
        </h3>
        {active.length === 0 ? (
          <p className="mt-2 text-[12px] text-[var(--ink-muted,#8c8c8a)]">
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
            className="text-[12px] text-[var(--ink-muted,#8c8c8a)] hover:text-[var(--ink,#e8e7e2)]"
          >
            {showRevoked ? "Hide" : "Show"} revoked / expired ({revoked.length})
          </button>
          {showRevoked ? (
            <ul className="mt-2 space-y-1 text-[12px] text-[var(--ink-muted,#8c8c8a)]">
              {revoked.map((link) => (
                <li
                  key={link.id}
                  className="truncate rounded-[2px] border border-[var(--rule,#2c2c2f)] bg-[var(--paper-deep,#131315)] px-2 py-1 line-through"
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
      className="rounded-[2px] border border-[var(--rule,#2c2c2f)] bg-[var(--paper-deep,#131315)] p-2 text-[12px]"
    >
      <div className="flex items-center gap-2">
        <input
          readOnly
          value={displayValue}
          onFocus={(e) => e.currentTarget.select()}
          className="flex-1 rounded-[2px] border border-[var(--rule-strong,#3f3f43)] bg-[var(--paper,#1c1c1e)] px-2 py-1 text-[12px] text-[var(--ink,#e8e7e2)] outline-none"
        />
        <button
          type="button"
          onClick={() => {
            if (link.url) onCopy(link.url);
          }}
          disabled={!link.url}
          className="rounded-[2px] border border-[var(--rule-strong,#3f3f43)] bg-[var(--paper,#1c1c1e)] px-2 py-1 text-[12px] text-[var(--ink,#e8e7e2)] hover:border-[var(--accent,#e07a5e)]"
        >
          Copy
        </button>
        <button
          type="button"
          onClick={() => onRevoke(link.id)}
          disabled={busy}
          className="rounded-[2px] border border-[var(--accent,#e07a5e)] px-2 py-1 text-[12px] text-[var(--accent,#e07a5e)] hover:bg-[var(--accent-tint,rgba(224,122,94,0.15))] disabled:opacity-50"
        >
          Revoke
        </button>
      </div>
      <div className="mt-1 flex items-center gap-3 text-[var(--ink-muted,#8c8c8a)]">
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
      <h3 className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--ink-quiet,#5c5c5a)]">
        Invite by email
      </h3>
      <form action={inviteViewerAction} className="mt-2 flex items-center gap-2">
        <input type="hidden" name="walkthroughId" value={walkthroughId} />
        <input
          name="inviteeEmail"
          type="email"
          required
          placeholder="name@example.com"
          className="flex-1 rounded-[2px] border border-[var(--rule,#2c2c2f)] bg-[var(--paper-deep,#131315)] px-3 py-2 text-[13px] text-[var(--ink,#e8e7e2)] outline-none placeholder:text-[var(--ink-quiet,#5c5c5a)] focus:border-[var(--accent,#e07a5e)]"
        />
        <button
          type="submit"
          className="rounded-[2px] border border-[var(--accent,#e07a5e)] bg-[var(--accent,#e07a5e)] px-4 py-2 text-[13px] font-medium text-white"
        >
          Send invite
        </button>
      </form>
    </section>
  );
}
