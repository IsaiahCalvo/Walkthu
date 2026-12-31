"use client";

import type { ReactNode } from "react";
import { WalkthroughThumbnail } from "../walkthrough-thumbnail";
import { fmtLongDate, fmtSize, relativeTime } from "./home-formatters";
import { LabelCell } from "./home-label-bits";
import type { AnchorRect } from "./home-popover";
import { buttonClass, LABEL } from "./home-control-classes";
import type { SettingsUser, Walkthrough } from "./home-types";
import { DocumentTeam } from "./document-team";
import { ACTION_ICONS } from "@/components/ui/action-icons";
import { HomeIcon } from "./home-icons";

/** Survey's 24px icon button (hub-icon-btn): no box, the glyph brightens. */
export const ICON_BUTTON =
  "inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-[6px] text-[var(--ink-muted)] transition-colors hover:text-[var(--ink)] relative pointer-coarse:after:absolute pointer-coarse:after:-inset-2.5 pointer-coarse:after:content-['']";

/** The footer stays 28px on a tablet too, so all three buttons fit the pane;
 * the touch pad reaches 44px tall round each one. */
export const PANE_CONTROL = "relative h-7! min-h-7! text-[11px]! after:absolute after:-inset-y-2 after:inset-x-0";

/** Survey's square icon button beside Open: 28px, a 16px glyph. */
export const SQUARE_BUTTON = `${buttonClass("ghost")} ${PANE_CONTROL} w-7 px-0! [&_svg]:h-4! [&_svg]:w-4! pointer-coarse:after:-inset-x-1`;

/**
 * Survey's Preview pane (DocumentsLedger, KAL-907): the picked document's
 * name, its project and size, its plan at its own shape, its dates, and
 * Open. The pane never scrolls as a whole: the picture may shrink on a short
 * pane and Open stays at the foot. Beside the list on a desktop only.
 */
export function WalkthroughPreviewPane({
  walkthrough: w,
  onClose,
  onOpen,
  onShare,
  shareReason = null,
  onExplain,
  onDownload,
  labels,
  onLabels,
  nowMs,
  account,
  leaving = false,
}: {
  /** Gliding out (KAL-907 round 5): a picture of the pane, not the pane. */
  leaving?: boolean;
  walkthrough: Walkthrough;
  /** Kept for callers; the pane shows Survey's absolute dates. */
  updatedAtReferenceTimeMs?: number;
  onClose: () => void;
  onOpen: () => void;
  /** Kept for callers: Download took the ⋯'s place (KAL-907 round 4). */
  onOpenMenu?: (at: { x: number; y: number; touch: boolean }) => void;
  /** Share this document (the row menu's Share…), Survey's square Share. */
  onShare?: () => void;
  /** Why Share is off (only the owner may), said on a press. */
  shareReason?: string | null;
  onExplain?: (reason: string) => void;
  /** Download its plan file, Survey's square Download after Share. */
  onDownload?: () => void;
  /** This person's labels on it; with onLabels the Labels fact shows. */
  labels?: readonly string[];
  onLabels?: (rect: AnchorRect, opener: HTMLElement) => void;
  /** Now, for Last opened. */
  nowMs?: number;
  /** You, for Team; without it there is no Team. */
  account?: Pick<SettingsUser, "id" | "displayName" | "email">;
}) {
  const meta = previewMeta(w);

  return (
    <aside
      aria-label={leaving ? undefined : "Preview"}
      data-testid={leaving ? undefined : "walkthrough-preview"}
      data-home-pane=""
      className="relative box-border flex h-full min-h-0 flex-col overflow-hidden p-[18px] phone:hidden"
    >
      <div className="flex flex-none items-center justify-between">
        <span className={LABEL}>Preview</span>
        <button type="button" onClick={onClose} aria-label="Close preview" data-plain-states="" className={`home-icon-btn ${ICON_BUTTON}`}>
          <HomeIcon name="close" size={13} style={{ width: 13, height: 13 }} />
        </button>
      </div>
      <h2
        className="mt-2.5 line-clamp-2 flex-none text-[15px] font-bold leading-[1.4] [overflow-wrap:anywhere]"
        style={{ color: "var(--ink)" }}
      >
        {w.name}
      </h2>
      <p
        className="mt-1 min-h-[17px] flex-none text-[12px] leading-[1.4] [overflow-wrap:anywhere]"
        style={{ color: "var(--ink-muted)" }}
        data-testid="walkthrough-preview-meta"
      >
        {meta}
      </p>
      {/* The plan at its own shape, full width and at most 360px tall. */}
      <div className="mt-3.5 flex min-h-0 shrink flex-col">
        <WalkthroughThumbnail
          key={w.id}
          walkthroughId={w.id}
          thumbnail={w.thumbnail}
          variant="preview"
          priority
        />
      </div>
      {account ? <DocumentTeam walkthrough={w} account={account} /> : null}
      {/* Survey's facts, in its order: Last edited, Created, Last opened,
          Labels. */}
      <dl className="mt-3.5 grid flex-none gap-2.5" data-testid="walkthrough-preview-facts">
        <Fact label="Last edited">{fmtLongDate(w.updated_at) || "—"}</Fact>
        <Fact label="Created">{fmtLongDate(w.created_at) || "—"}</Fact>
        <Fact label="Last opened" testId="walkthrough-preview-opened">
          {w.opened_at ? relativeTime(w.opened_at, nowMs) : "Not opened yet"}
        </Fact>
        {onLabels ? (
          <div className="min-w-0">
            <dt className={LABEL}>Labels</dt>
            <dd className="mt-[3px] flex min-w-0">
              <LabelCell labels={labels ?? []} onOpen={onLabels} />
            </dd>
          </div>
        ) : null}
      </dl>
      {/* Soaks up spare height so Open stays at the foot, as in Survey. */}
      <div className="min-h-0 flex-1" />
      {/* Survey's footer: Open file filling the width, then its 28px square
          icon buttons, Share and Download. */}
      <div className="mt-3.5 flex flex-none gap-2" data-testid="walkthrough-preview-footer">
        <button
          type="button"
          data-testid="walkthrough-preview-open"
          onClick={onOpen}
          className={`${buttonClass("primary")} ${PANE_CONTROL} min-w-0 flex-1`}
        >
          Open file
        </button>
        {onShare ? (
          <button
            type="button"
            aria-label="Invite people or copy link"
            data-tip={shareReason ?? "Invite people or copy link"}
            data-tip-side="above"
            data-testid="walkthrough-preview-share"
            aria-disabled={shareReason ? true : undefined}
            onClick={() => (shareReason ? onExplain?.(shareReason) : onShare())}
            className={`${SQUARE_BUTTON}${shareReason ? " cursor-not-allowed! text-[var(--disabled-ink)]!" : ""}`}
          >
            {ACTION_ICONS.share}
          </button>
        ) : null}
        {onDownload ? (
          <button
            type="button"
            aria-label="Export original"
            data-tip="Export original"
            data-tip-side="above"
            data-testid="walkthrough-preview-download"
            data-home-download=""
            onClick={onDownload}
            className={SQUARE_BUTTON}
          >
            {ACTION_ICONS.download}
          </button>
        ) : null}
      </div>
      {/* Mouse only: a finger opens with a tap. */}
      <p
        className="mt-2 flex-none text-center text-[11px] pointer-coarse:hidden"
        style={{ color: "var(--ink-muted)" }}
      >
        Double-click a row or press Enter to open it
      </p>
    </aside>
  );
}

/**
 * Survey's meta line under the name ("On this device · 3.1 KB", Plot's
 * "On this device · 353.9 KB · 24 pages"): where it is, its size and its
 * pages, each part when known. A walkthrough's place is its project, or the
 * site address when it is in none. Never an empty line: with nothing known
 * it says so, as the phone card does.
 */
export function previewMeta(w: Pick<Walkthrough, "project" | "address" | "size_bytes" | "stats">): string {
  const pages = w.stats?.pages ?? 0;
  return [
    w.project?.name?.trim() || w.address?.trim() || null,
    fmtSize(w.size_bytes) || null,
    pages > 0 ? `${pages} page${pages === 1 ? "" : "s"}` : null,
  ]
    .filter(Boolean)
    .join(" · ") || "No details";
}

export function Fact({ label, children, testId }: { label: string; children: ReactNode; testId?: string }) {
  return (
    <div className="min-w-0" data-testid={testId}>
      <dt className={LABEL}>{label}</dt>
      <dd className="mt-[3px] truncate text-[12px] tabular-nums" style={{ color: "var(--ink)" }}>
        {children}
      </dd>
    </div>
  );
}
