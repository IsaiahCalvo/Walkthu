"use client";

import { useRef, type MouseEvent, type ReactNode } from "react";
import { HomeIcon } from "./home-icons";
import { Skeleton, SkeletonBlock, skeletonWidth } from "@/components/skeleton/skeleton";
import { useListGlide } from "@/vendor/survey-viewer/src/utils/listGlide.js";
import { countLabel } from "@/vendor/survey-home/countLabel.js";
import { isLooseSurveyDocuments, type ProjectEntry } from "@/lib/suite/project-types";
import {
  BUTTON,
  BUTTON_PRIMARY,
  PHONE_CONTROL,
  DETAIL_HEAD,
  LIST_CARD_HEAD,
  LIST_CARD_LIST,
  LIST_CARD_NAME,
  LIST_CARD_ROW,
  PAGE_CARD,
  PAGE_COUNT,
  PICK_ON,
} from "./home-control-classes";
import { RowMoreButton, type RowMenuAt } from "./home-row-menu";
import { SortableRow, SortableRows } from "./home-sortable";
import type { ProjectTeam } from "./project-people";
import { ProjectTeamSummary } from "./project-team";
import { SelectCheckbox } from "./select-mode-bar";
import { SwipeActionsRow, type SwipeAction } from "./swipe-actions-row";
import { TryAgainButton } from "@/components/try-again-button";

/** A grey row standing in for one of the picked project's files. */
const TABLE_ROW =
  "flex min-h-[42px] min-w-0 items-center gap-3 px-2.5 py-1.5 text-[12px] text-[var(--ink)]";

const noop = () => {};
const range = (n: number) => Array.from({ length: n }, (_, i) => i);

/** Grey rows of the real rows' size while a list loads, never a blank. */
export function PlaceholderRows({ count, rowClass, label }: { count: number; rowClass: string; label: string }) {
  return (
    <Skeleton label={label}>
      <div data-testid="projects-placeholder">
        {range(count).map((i) => (
          <div key={i} aria-hidden="true" className={`${rowClass} pl-[52px]! phone:pl-[42px]! pointer-events-none`}>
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
 * grey name in it, so the tables under it never move when it lands.
 */
export function DetailHeadPlaceholder() {
  return (
    <div className={DETAIL_HEAD} data-testid="project-detail-head-placeholder" aria-hidden="true">
      <Skeleton label="Loading project…" className="flex h-[36.8px] min-w-[160px] flex-1 items-center">
        <SkeletonBlock w="38%" h={14} />
      </Skeleton>
    </div>
  );
}

export function ProjectListPane({
  projects,
  loading,
  failed,
  hiddenClass,
  pickedId,
  emptyText,
  empty = null,
  onPick,
  onRetry,
  footer,
  onNewProject,
  headless = false,
  selectMode = false,
  selectedIds,
  onRowClick,
  onOpenMenu,
  swipeActions,
  swipe = false,
  onExplain,
  headEnd = null,
  selectHead = null,
  teamOf,
  looseCount,
  onReorder,
  search = "",
}: {
  /** What the person typed: a list it narrows changes at once. */
  search?: string;
  /** Who is on a project and how many files it holds, for the line under its name. */
  teamOf?: (projectId: string) => ProjectTeam | null;
  /** How many files are in no project. */
  looseCount?: number;
  /** The order the rows were dragged into. Without it rows stay put. */
  onReorder?: (ids: string[]) => void;
  /** Select mode (KAL-932): a click picks rows instead of opening one. */
  selectMode?: boolean;
  selectedIds?: ReadonlySet<string>;
  onRowClick?: (project: ProjectEntry, event: MouseEvent<HTMLButtonElement>) => void;
  /** A project's ⋯ / right-click menu. Without it rows show none. */
  onOpenMenu?: (project: ProjectEntry, at: RowMenuAt) => void;
  /** A phone row's swipe; none for an entry that gets no actions. */
  swipeActions?: (project: ProjectEntry) => SwipeAction[];
  /** A phone: rows slide left for their actions. */
  swipe?: boolean;
  onExplain?: (reason: string) => void;
  /** Beside "+ New project": the Select toggle. */
  headEnd?: ReactNode;
  /** In Select mode, beside it instead: Done and the actions. */
  selectHead?: ReactNode;
  /** Survey's list card opens with "+ New project" (KAL-917). */
  onNewProject?: () => void;
  /** A phone: New project and Select sit in the page's header rows, so the
   * card is the rows alone. */
  headless?: boolean;
  projects: ProjectEntry[] | null;
  loading: boolean;
  /** Why it did not load, in words. */
  failed: string | null;
  /** Hides the list while one pane shows the picked project (phone or narrow window). */
  hiddenClass: string;
  pickedId: string | null;
  emptyText: string | null;
  /** Instead of `emptyText`: the whole-page empty look, where the list is
   * all that shows. */
  empty?: ReactNode;
  onPick: (project: ProjectEntry) => void;
  onRetry: () => void;
  footer: ReactNode;
}) {
  const listRef = useRef<HTMLDivElement>(null);
  // Sorted, so only a project that comes or goes counts: a dropped one has its own glide.
  useListGlide(listRef, (projects ?? []).map(({ id }) => id).sort().join(), search);
  return (
    <section
      aria-label="Project list"
      className={`flex min-h-0 flex-col overflow-hidden ${headless ? "" : "p-2"} ${PAGE_CARD} ${
        hiddenClass
      }`}
    >
      {headless || !onNewProject ? null : (
        // Survey's list head (.hub-panel-head): one 28px line, the coral
        // button on the left, 49px from the card's edge to the list's line.
        // Select mode shortens the button's words and stands beside it.
        <div className={`${LIST_CARD_HEAD} shrink-0 phone:flex-wrap`} data-testid="project-list-head">
          <NewProjectButton compact={selectMode} onClick={onNewProject} />
          <span className="ml-auto flex items-center gap-0.5">{selectMode ? selectHead : headEnd}</span>
        </div>
      )}
      {/* Survey's side list: a line on top, full-width 50px rows each with a
          line under it, the picked one filled edge to edge (KAL-907). Block
          flow, so a swipe row never shrinks under the list's height. */}
      <div
        ref={listRef}
        data-testid="project-list-rows"
        className={`${headless ? "" : LIST_CARD_LIST} min-h-0 flex-1 overflow-y-auto ${footer || headless ? "" : "-mb-2"}`}
      >
        {loading ? <PlaceholderRows count={6} rowClass={LIST_CARD_ROW} label="Loading projects…" /> : null}
        {failed ? (
          <div role="alert" className="flex flex-col items-center gap-2.5 px-4 py-10 text-center">
            <p className={PAGE_COUNT}>{failed}</p>
            <TryAgainButton className={BUTTON} onAgain={onRetry} />
          </div>
        ) : null}
        {empty ?? (emptyText ? <p className={`px-4 py-3.5 ${PAGE_COUNT}`}>{emptyText}</p> : null)}
        <SortableRows ids={(projects ?? []).filter(({ id }) => !isLooseSurveyDocuments(id)).map(({ id }) => id)} onReorder={onReorder ?? noop}>
          {projects?.map((entry) => {
            const picked = entry.id === pickedId;
            const checked = selectedIds?.has(entry.id) ?? false;
            const actions = swipeActions?.(entry) ?? [];
            const menu = onOpenMenu && actions.length && !selectMode ? onOpenMenu : null;
            const loose = isLooseSurveyDocuments(entry.id);
            return (
              <SortableRow key={entry.id} id={entry.id} name={entry.name} disabled={!onReorder || loose}>
                {(handle) => (
                  <SwipeActionsRow actions={actions} disabled={selectMode || !swipe} onExplain={onExplain}>
                    <div
                      className="group relative flex items-center"
                      data-held-menu=""
                      onContextMenu={menu ? (event) => {
                        event.preventDefault();
                        menu(entry, { x: event.clientX, y: event.clientY, touch: false });
                      } : undefined}
                    >
                      <button
                        type="button"
                        data-project-id={entry.id}
                        aria-label={entry.name}
                        aria-current={picked && !selectMode ? "true" : undefined}
                        aria-pressed={selectMode ? checked : undefined}
                        onClick={(event) => (onRowClick ? onRowClick(entry, event) : onPick(entry))}
                        className={`${LIST_CARD_ROW} shrink-0 pl-[52px]! phone:pl-[42px]! ${actions.length ? "pr-12" : ""} ${selectMode && !loose ? `cursor-pointer ${checked ? "bg-[var(--bg-elev-3)]" : ""}` : picked && !selectMode ? PICK_ON : "cursor-pointer"}`}
                      >
                        <span className={LIST_CARD_NAME} data-tip={entry.name} data-tip-side="right">{entry.name}</span>
                        {loose ? looseCount ? <span className="mt-[3px] phone:mt-1.5 block h-[18px] truncate text-[11px] tabular-nums leading-[1.3] text-[var(--ink-muted)]">{countLabel(looseCount, "Survey document")}</span> : null : <ProjectTeamSummary team={teamOf?.(entry.id) ?? null} />}
                      </button>
                      {/* Survey's 28px handle column; only it drags. */}
                      {handle ? <span className="absolute left-4 top-1/2 grid w-7 phone:left-[10px] -translate-y-1/2 place-items-center">{handle}</span> : null}
                      {menu ? (
                        <span className="absolute right-4 top-1/2 -translate-y-1/2 phone:right-1">
                          <RowMoreButton name={entry.name} onOpen={(at) => menu(entry, at)} />
                        </span>
                      ) : selectMode && actions.length ? (
                        // Where the ⋮ was, as Survey's, so the name never moves.
                        <span className="pointer-events-none absolute right-[21px] top-1/2 grid phone:right-[9px] -translate-y-1/2 place-items-center">
                          <SelectCheckbox checked={checked} />
                        </span>
                      ) : null}
                    </div>
                  </SwipeActionsRow>
                )}
              </SortableRow>
            );
          })}
        </SortableRows>
      </div>
      {footer}
    </section>
  );
}

/** The page's coral "+ New project": the list card's head, or a phone's
 * second header row. Beside Select mode's buttons it says only "New". */
export function NewProjectButton({ onClick, compact = false }: { onClick: () => void; compact?: boolean }) {
  return (
    <button type="button" className={`${BUTTON_PRIMARY} ${PHONE_CONTROL}`} aria-label="New project" aria-haspopup="dialog" onClick={onClick}>
      <HomeIcon name="plus" />
      {compact ? "New" : "New project"}
    </button>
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
