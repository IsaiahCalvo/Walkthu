"use client";

import { useState, type ReactNode } from "react";
import { DIALOG_INPUT } from "@/components/dialog-look";
import { createSuiteProject } from "@/lib/suite/project-client";
import { Skeleton, SkeletonBlock, skeletonWidth } from "@/components/skeleton/skeleton";
import type { ProjectAsset, ProjectEntry } from "@/lib/suite/project-types";
import {
  BUTTON,
  BUTTON_PRIMARY,
  DETAIL_HEAD,
  ICON_BUTTON,
  LABEL,
  LIST_CARD_HEAD,
  LIST_CARD_LIST,
  LIST_CARD_NAME,
  LIST_CARD_ROW,
  PAGE_CARD,
  PAGE_COUNT,
  PICK_ON,
} from "./home-control-classes";
import { HomeSearchField } from "./home-search-field";

/** A row in one of the picked project's tables: Survey's file row, 42px. */
export const TABLE_ROW =
  "flex min-h-[42px] min-w-0 items-center gap-3 px-2.5 py-1.5 text-[12px] text-[var(--ink)]";

const range = (n: number) => Array.from({ length: n }, (_, i) => i);
const noop = () => {};

/** Grey rows of the real rows' size while a list loads, never a blank. */
export function PlaceholderRows({ count, rowClass, label }: { count: number; rowClass: string; label: string }) {
  return (
    <Skeleton label={label}>
      <div data-testid="projects-placeholder">
        {range(count).map((i) => (
          <div key={i} aria-hidden="true" className={`${rowClass} pointer-events-none`}>
            <SkeletonBlock w={skeletonWidth(i)} h={10} />
          </div>
        ))}
      </div>
    </Skeleton>
  );
}

/**
 * The open project's head while nothing is picked yet (the list still
 * loading, or a linked project on its way): the loaded head's own box, a
 * grey name in it, and its 28px/44px controls held unseen, so the tables
 * under it never move when it lands — including on a phone, where those
 * controls grow to 44px and wrap.
 */
export function DetailHeadPlaceholder({
  linked = false,
  hasFilePicker = false,
}: {
  linked?: boolean;
  hasFilePicker?: boolean;
}) {
  return (
    <div className={DETAIL_HEAD} data-testid="project-detail-head-placeholder" aria-hidden="true">
      <nav className={`flex shrink-0 items-center gap-2 ${linked ? "" : "md:hidden"}`}>
        <button type="button" tabIndex={-1} className={`${BUTTON} invisible`}>
          All projects
        </button>
      </nav>
      <Skeleton label="Loading project…" className="flex h-[35px] min-w-[160px] flex-1 items-center">
        <SkeletonBlock w="38%" h={14} />
      </Skeleton>
      <div className="invisible flex min-w-0 flex-wrap items-center gap-2">
        {linked ? null : <span className={ICON_BUTTON} />}
        <HomeSearchField label="Search documents" value="" onChange={noop} />
        <button type="button" tabIndex={-1} className={BUTTON}>Share / Members</button>
        {hasFilePicker ? (
          <button type="button" tabIndex={-1} className={BUTTON_PRIMARY}>New / Import</button>
        ) : (
          <button type="button" tabIndex={-1} className={BUTTON}>New document in project</button>
        )}
      </div>
    </div>
  );
}

export function ProjectListPane({
  projects,
  loading,
  failed,
  hiddenOnPhone,
  pickedId,
  emptyText,
  onPick,
  onRetry,
  footer,
  onProjectCreated,
}: {
  /** Survey's list card opens with "+ New project" (KAL-917). */
  onProjectCreated?: (project: ProjectEntry) => void;
  projects: ProjectEntry[] | null;
  loading: boolean;
  failed: boolean;
  hiddenOnPhone: boolean;
  pickedId: string | null;
  emptyText: string | null;
  onPick: (project: ProjectEntry) => void;
  onRetry: () => void;
  footer: ReactNode;
}) {
  return (
    <section
      aria-label="Project list"
      className={`flex min-h-0 flex-col overflow-hidden p-2 ${PAGE_CARD} max-md:rounded-none max-md:border-x-0 ${
        hiddenOnPhone ? "max-md:hidden" : ""
      }`}
    >
      {onProjectCreated ? <NewProjectHead onCreated={onProjectCreated} /> : null}
      {/* Survey's side list: a line on top, full-width 50px rows each with a
          line under it, the picked one filled edge to edge (KAL-907). */}
      <div
        data-testid="project-list-rows"
        className={`${LIST_CARD_LIST} flex min-h-0 flex-1 flex-col overflow-y-auto ${footer ? "" : "-mb-2"}`}
      >
        {loading ? <PlaceholderRows count={6} rowClass={LIST_CARD_ROW} label="Loading projects…" /> : null}
        {failed ? (
          <div role="alert" className="flex flex-col items-start gap-2 px-4 py-3">
            <p className={PAGE_COUNT}>Could not load projects.</p>
            <button type="button" className={BUTTON} onClick={onRetry}>Try again</button>
          </div>
        ) : null}
        {emptyText ? <p className={`px-4 py-3.5 ${PAGE_COUNT}`}>{emptyText}</p> : null}
        {projects?.map((entry) => {
          const picked = entry.id === pickedId;
          return (
            <button
              key={entry.id}
              type="button"
              data-project-id={entry.id}
              aria-current={picked ? "true" : undefined}
              onClick={() => onPick(entry)}
              className={`${LIST_CARD_ROW} shrink-0 ${picked ? PICK_ON : "cursor-pointer"}`}
            >
              <span className={LIST_CARD_NAME}>{entry.name}</span>
            </button>
          );
        })}
      </div>
      {footer}
    </section>
  );
}

function NewProjectHead({ onCreated }: { onCreated: (project: ProjectEntry) => void }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <div className="shrink-0">
      {/* Survey's list head (.hub-panel-head): one 28px line, the coral
          button on the left, 49px from the card's edge to the list's line. */}
      <div className={LIST_CARD_HEAD} data-testid="project-list-head">
        <button type="button" className={BUTTON_PRIMARY} aria-expanded={open} onClick={() => setOpen(!open)}>
          <svg aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
            <path d="M8 3v10M3 8h10" />
          </svg>
          New project
        </button>
      </div>
      {open ? (
        <form className="mx-1.5 mb-2 grid gap-2" onSubmit={(event) => {
          event.preventDefault();
          setBusy(true);
          setError("");
          void createSuiteProject(name.trim()).then((entry) => {
            setBusy(false);
            setOpen(false);
            setName("");
            onCreated(entry);
          }, (failure: Error) => { setBusy(false); setError(failure.message); });
        }}>
          <input autoFocus className={DIALOG_INPUT} aria-label="Project name" placeholder="Project name" required maxLength={200}
            value={name} onChange={(event) => setName(event.target.value)}
            onKeyDown={(event) => { if (event.key === "Escape") setOpen(false); }} />
          <div className="flex justify-end gap-[5px]">
            <button type="button" className={BUTTON} onClick={() => setOpen(false)}>Cancel</button>
            <button type="submit" className={BUTTON_PRIMARY} disabled={busy || !name.trim()}>Create project</button>
          </div>
          {error ? <p role="alert" className="text-[12px] text-[var(--danger-text)]">{error}</p> : null}
        </form>
      ) : null}
    </div>
  );
}

/** One table on the picked project: a label and count, a small column head,
 * then Survey-style rows parted by a line. */
export function AssetTable({
  title,
  entries,
  emptyText = "None linked yet.",
  render,
  selectedId = null,
}: {
  title: string;
  entries: ProjectAsset[];
  emptyText?: string;
  render: (entry: ProjectAsset) => ReactNode;
  /** A row a link named (?doc=), shown in the selected fill. */
  selectedId?: string | null;
}) {
  return (
    <section aria-label={title} className="min-w-0">
      <h3 className={`flex h-7 items-center gap-1.5 ${LABEL}`}>
        {title}
        <span className="font-normal tabular-nums">{entries.length}</span>
      </h3>
      {entries.length ? (
        <>
          <div role="presentation" className={`flex items-center px-2.5 pb-1.5 ${LABEL} font-normal`}>
            <span>Name</span>
          </div>
          <ul className="divide-y divide-[var(--rule)] border-y" style={{ borderColor: "var(--rule)" }}>
            {entries.map((entry) => (
              <li
                key={entry.id}
                id={entry.id === selectedId ? `project-doc-${entry.id}` : undefined}
                aria-current={entry.id === selectedId ? "true" : undefined}
                className={entry.id === selectedId ? "bg-[var(--bg-elev-3)]" : undefined}
              >
                {render(entry)}
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className={`px-2.5 py-2 ${PAGE_COUNT}`}>{emptyText}</p>
      )}
    </section>
  );
}

/** The picked project's tables while they load: label rows and grey rows. */
export function DetailPlaceholder() {
  return (
    <Skeleton label="Loading project…" className="flex flex-col gap-5">
      {range(2).map((group) => (
        <div key={group} aria-hidden="true" data-testid="projects-placeholder">
          <div className="flex h-7 items-center"><SkeletonBlock w={72} h={8} /></div>
          {range(3).map((i) => (
            <div key={i} className={`${TABLE_ROW} pointer-events-none`}>
              <SkeletonBlock w={skeletonWidth(i + group)} h={10} />
            </div>
          ))}
        </div>
      ))}
    </Skeleton>
  );
}
