"use client";

import { SkeletonBlock } from "@/components/skeleton/skeleton";
import { ACTION_ICONS } from "@/components/ui/action-icons";
import { countLabel } from "@/vendor/survey-home/countLabel.js";
import { WalkthroughThumbnail } from "../walkthrough-thumbnail";
import { KIND_NAME, type ArchiveEntry } from "./archive-panel";
import { buttonClass, LABEL } from "./home-control-classes";
import { fmtLongDate } from "./home-formatters";
import { HomeIcon } from "./home-icons";
import { Fact, ICON_BUTTON, PANE_CONTROL, SQUARE_BUTTON } from "./walkthrough-preview-pane";

/**
 * Archive's preview pane, as Documents' (KAL-1001): what the picked thing is,
 * how long it is kept, Restore, and Delete forever in the red square.
 */
export function ArchivePreviewPane({ entry, kept, urgent, busy = false, deleteReason = null, leaving = false, onClose, onRestore, onDelete, onExplain }: {
  entry: ArchiveEntry;
  /** How long it is kept, in words. */
  kept: string;
  /** Three days or fewer are left. */
  urgent: boolean;
  busy?: boolean;
  /** Why it can't be deleted forever here. */
  deleteReason?: string | null;
  leaving?: boolean;
  onClose: () => void;
  onRestore: () => void;
  onDelete: () => void;
  onExplain: (reason: string) => void;
}) {
  const project = entry.kind === "project";
  const template = entry.kind === "template";
  const meta = [
    KIND_NAME[entry.kind],
    entry.categories ? countLabel(entry.categories.length, "Category", "Categories") : null,
    project && entry.documentCount ? countLabel(entry.documentCount, "Survey document") : null,
    entry.pages ? countLabel(entry.pages, "page") : null,
  ].filter(Boolean).join(" · ");
  return (
    <aside
      aria-label={leaving ? undefined : "Preview"}
      data-testid={leaving ? undefined : "archive-preview"}
      data-home-pane=""
      className="relative box-border flex h-full min-h-0 flex-col overflow-hidden p-[18px] phone:hidden"
    >
      <div className="flex flex-none items-center justify-between">
        <span className={LABEL}>Preview</span>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close preview"
          data-tip="Close preview"
          data-tip-side="below"
          data-plain-states=""
          className={`home-icon-btn ${ICON_BUTTON}`}
        >
          <HomeIcon name="close" size={13} style={{ width: 13, height: 13 }} />
        </button>
      </div>
      <h2 className="mt-2.5 line-clamp-2 flex-none text-[15px] font-bold leading-[1.4] [overflow-wrap:anywhere]" style={{ color: "var(--ink)" }}>{entry.name}</h2>
      <p className="mt-1 min-h-[17px] flex-none text-[12px] leading-[1.4] [overflow-wrap:anywhere]" style={{ color: "var(--ink-muted)" }}>{meta}</p>
      {project ? (
        <div className="mt-3.5 flex h-[120px] flex-none items-center justify-center rounded-[6px] bg-[var(--bg-elev-2)] text-[var(--ink-muted)]" aria-hidden="true">
          <HomeIcon name="folder" size={40} />
        </div>
      ) : template ? (
        <ul aria-label="Categories" className="mt-3.5 min-h-0 shrink overflow-y-auto rounded-[6px] bg-[var(--bg-elev-2)] px-3 py-1.5 text-[12px] text-[var(--ink)]">
          {entry.categories?.length
            ? entry.categories.map((name, at) => <li key={`${at}:${name}`} className="truncate py-1">{name}</li>)
            : <li className="py-1 text-[var(--ink-muted)]">No Categories in this template.</li>}
        </ul>
      ) : (
        <div className="mt-3.5 flex min-h-0 shrink flex-col">
          <WalkthroughThumbnail key={entry.id} walkthroughId={entry.id} thumbnail={entry.thumbnail} variant="preview" priority />
        </div>
      )}
      <dl className="mt-3.5 grid flex-none gap-2.5">
        <Fact label="Archived">{fmtLongDate(entry.archivedAt) || "—"}</Fact>
        {project || template ? null : <Fact label="Last edited">{fmtLongDate(entry.updatedAt) || "—"}</Fact>}
        <Fact label="Time remaining">
          <span style={{ color: urgent ? "var(--danger-text)" : undefined }}>{kept}</span>
        </Fact>
      </dl>
      <div className="min-h-0 flex-1" />
      <div className="mt-3.5 flex flex-none gap-2">
        <button type="button" disabled={busy} onClick={onRestore} className={`${buttonClass("primary")} ${PANE_CONTROL} min-w-0 flex-1`}>
          Restore
        </button>
        <button
          type="button"
          aria-label="Delete forever"
          data-tip={deleteReason ?? "Delete forever"}
          data-tip-side="above"
          disabled={busy}
          aria-disabled={deleteReason ? true : undefined}
          onClick={() => (deleteReason ? onExplain(deleteReason) : onDelete())}
          className={`${SQUARE_BUTTON} ${deleteReason ? "cursor-not-allowed! text-[var(--disabled-ink)]!" : "text-[var(--danger-text)]!"}`}
        >
          {ACTION_ICONS.delete}
        </button>
      </div>
    </aside>
  );
}

/** The pane's place while Archive loads, so the list never changes width. */
export function ArchivePreviewSkeleton() {
  return (
    <div data-home-pane="" aria-hidden="true" className="box-border min-w-0 overflow-hidden p-[18px] phone:hidden">
      <span className={LABEL}>Preview</span>
      <SkeletonBlock w="60%" h={14} className="mt-4 block" />
      <SkeletonBlock w="40%" className="mt-3 block" />
      <SkeletonBlock h={160} className="mt-5 block" />
    </div>
  );
}
