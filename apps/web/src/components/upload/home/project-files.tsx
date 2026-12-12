"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import { useRouter } from "next/navigation";
import type { ProjectAsset, ProjectEntry } from "@/lib/suite/project-types";
import { LABEL, LEDGER_HEAD, LEDGER_ROW, PAGE_COUNT, ledgerGridClass } from "./home-control-classes";
import { fmtEditedTime, fmtLongDate, fmtSize } from "./home-formatters";
import type { Walkthrough } from "./home-types";
import { useHomePhone } from "./home-pointer";
import { useHomeToast } from "./home-toast";
import { HomeRowMenu, RowMoreButton, useRowMenu, type RowMenuItem } from "./home-row-menu";
import { MoveToProjectDialog, type ProjectChangeMode } from "./move-to-project-dialog";
import {
  allPicked,
  keyIsForSomethingElse,
  nextSelection,
  pruneSelection,
  selectionModeFromEvent,
  toggleAll,
} from "./document-selection";
import { SELECT_ICONS, SelectAllBox, SelectCheckbox, SelectModeBar, SelectToggle, type SelectAction } from "./select-mode-bar";
import { SwipeActionsRow, type SwipeAction } from "./swipe-actions-row";
import { useDocumentActions, type DocumentRef } from "./use-document-actions";
import { WalkthroughThumbnail } from "../walkthrough-thumbnail";

export const NEED_EDIT = "You need edit access to this project.";
export const NOT_OWNER_DELETE = "Only a document’s owner can delete it.";

/**
 * The picked project's Walkthru documents in Home's own columns (KAL-907):
 * picture, File, Project, Last edited and Size, as Survey lists a project's
 * files the way it lists Documents. Since KAL-932 they pick, move, copy,
 * remove and delete as Documents do: Select mode (All, Move, Copy, Remove
 * from project, Delete), a ⋯ / right-click menu per row, and on a phone a
 * row slides left for the same actions.
 */
export function ProjectFiles({
  project,
  entries,
  documentsById,
  editableWalkIds,
  emptyText,
  userId = null,
  onChanged,
}: {
  project: ProjectEntry;
  entries: ProjectAsset[];
  documentsById?: ReadonlyMap<string, Walkthrough>;
  editableWalkIds: string[];
  emptyText: string;
  userId?: string | null;
  /** The server changed: read the project and Home's list again. */
  onChanged?: () => void;
}) {
  const toast = useHomeToast();
  const actions = useDocumentActions({ onChanged, showToast: toast.show });
  const phone = useHomePhone();
  const [selectMode, setSelectMode] = useState(false);
  const [selected, setSelected] = useState<ReadonlySet<string>>(() => new Set());
  const [moveTarget, setMoveTarget] = useState<{ docs: DocumentRef[]; mode: ProjectChangeMode } | null>(null);
  const anchor = useRef<string | null>(null);
  const rowMenu = useRowMenu<ProjectAsset>();
  const router = useRouter();

  const shown = useMemo(
    () => entries.filter(({ id }) => !actions.hiddenIds.has(id)),
    [entries, actions.hiddenIds],
  );
  const shownIds = useMemo(() => shown.map(({ id }) => id), [shown]);
  const picked = shown.filter(({ id }) => selected.has(id));
  useEffect(() => {
    setSelected((prev) => pruneSelection(prev, shownIds));
  }, [shownIds]);

  const exitSelectMode = useCallback(() => {
    setSelectMode(false);
    setSelected(new Set());
  }, []);
  useEffect(() => {
    if (!selectMode) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !event.defaultPrevented && !keyIsForSomethingElse(event.target)) exitSelectMode();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selectMode, exitSelectMode]);

  const editor = project.role !== "viewer";
  const ref = (entry: ProjectAsset): DocumentRef => ({
    id: entry.id,
    name: documentsById?.get(entry.id)?.name ?? entry.name,
    projectId: project.id,
  });
  const ownsAll = (rows: ProjectAsset[]) =>
    Boolean(userId) && rows.every(({ id }) => documentsById?.get(id)?.owner_id === userId);
  const reasons = (rows: ProjectAsset[]) => ({
    move: editor ? null : NEED_EDIT,
    remove: editor ? null : NEED_EDIT,
    delete: ownsAll(rows) ? null : NOT_OWNER_DELETE,
  });

  const run = (key: string, rows: ProjectAsset[]) => {
    const docs = rows.map(ref);
    if (key === "move" || key === "copy") setMoveTarget({ docs, mode: key });
    else if (key === "remove") void actions.removeFromProject(docs, project.id);
    else if (key === "delete") void actions.archive(docs);
    else if (key === "open" && rows[0]) router.push(hrefFor(rows[0]));
  };
  const hrefFor = (entry: ProjectAsset) => editableWalkIds.includes(entry.id)
    ? `/walkthroughs/${entry.id}` : `/survey-projects/${project.id}/walks/${entry.id}`;

  const selectActions = (rows: ProjectAsset[]): SelectAction[] => {
    const why = reasons(rows);
    return [
      { key: "move", label: "Move to project", verb: "move", icon: SELECT_ICONS.move, can: why.move ?? true, run: () => run("move", rows) },
      { key: "copy", label: "Copy to project", verb: "copy", icon: SELECT_ICONS.copy, run: () => run("copy", rows) },
      { key: "remove", label: "Remove from project", verb: "remove", icon: SELECT_ICONS.remove, can: why.remove ?? true, run: () => run("remove", rows) },
      { key: "delete", label: "Delete", verb: "delete", icon: SELECT_ICONS.delete, danger: true, can: why.delete ?? true, run: () => run("delete", rows) },
    ];
  };
  const swipeActions = (entry: ProjectAsset): SwipeAction[] => {
    const why = reasons([entry]);
    return [
      { key: "move", label: "Move", icon: SELECT_ICONS.move, reason: why.move, run: () => run("move", [entry]) },
      { key: "remove", label: "Remove", icon: SELECT_ICONS.remove, reason: why.remove, run: () => run("remove", [entry]) },
      { key: "delete", label: "Delete", icon: SELECT_ICONS.delete, danger: true, reason: why.delete, run: () => run("delete", [entry]) },
    ];
  };
  const menuItems = (rows: ProjectAsset[]): RowMenuItem[] => {
    const why = reasons(rows);
    return [
      ...(rows.length === 1 ? [{ key: "open", label: "Open" }] : []),
      { key: "move", label: "Move to project…", icon: SELECT_ICONS.move, reason: why.move },
      { key: "copy", label: "Copy to project…", icon: SELECT_ICONS.copy },
      { key: "remove", label: "Remove from project", icon: SELECT_ICONS.remove, reason: why.remove },
      { key: "delete", label: "Delete", icon: SELECT_ICONS.delete, danger: true, reason: why.delete },
    ];
  };
  // A right-click inside a multi-selection acts on every pick.
  const menuRows = rowMenu.menu
    ? selected.has(rowMenu.menu.row.id) && picked.length > 1 ? picked : [rowMenu.menu.row]
    : [];

  const onRowClick = (entry: ProjectAsset) => (event: MouseEvent<HTMLButtonElement>) => {
    const next = nextSelection({
      order: shownIds,
      selected,
      anchor: anchor.current,
      id: entry.id,
      mode: selectionModeFromEvent(event, true),
    });
    anchor.current = next.anchor;
    setSelected(next.selected);
  };
  const onToggleAll = () => setSelected(toggleAll(selected, shownIds));

  return (
    <section aria-label="Documents" className="min-w-0">
      <div className="flex min-h-7 flex-wrap items-center gap-1.5">
        <h3 className={`flex h-7 items-center gap-1.5 ${LABEL}`}>
          Documents
          <span className="font-normal tabular-nums">{shown.length}</span>
        </h3>
        {shown.length ? (
          <div className={`ml-auto flex min-w-0 items-center gap-1 ${phone && selectMode ? "w-full flex-row-reverse justify-end" : ""}`}>
            {selectMode ? (
              <SelectModeBar
                label="Document actions"
                phone={phone}
                count={picked.length}
                total={shownIds.length}
                allSelected={allPicked(selected, shownIds)}
                onToggleAll={onToggleAll}
                actions={selectActions(picked)}
                onExplain={(reason) => toast.show({ text: reason })}
              />
            ) : null}
            <SelectToggle
              testId="project-files-select"
              active={selectMode}
              onChange={(on) => (on ? setSelectMode(true) : exitSelectMode())}
            />
          </div>
        ) : null}
      </div>
      {shown.length ? (
        <div className="home-ledger-scroll min-w-0">
          <div role="presentation" className={`${LEDGER_HEAD} ${ledgerGridClass(false)} max-sm:hidden`} data-testid="project-documents-head">
            <span className="flex items-center justify-center">
              {selectMode ? <span className="-my-[7px] flex"><SelectAllBox count={picked.length} total={shownIds.length} onToggleAll={onToggleAll} /></span> : null}
            </span>
            <span />
            <span className="px-[14px]" data-ledger-label="">File</span>
            <span className="home-col-project pr-3" data-ledger-label="">Project</span>
            <span className="home-col-edited" data-ledger-label="">Last edited</span>
            <span className="home-col-size" data-ledger-label="">Size</span>
            <span />
          </div>
          <ul>
            {shown.map((entry) => {
              const doc = documentsById?.get(entry.id);
              const name = doc?.name ?? entry.name;
              const isPicked = selected.has(entry.id);
              const cells = (
                <>
                  <span className="flex items-center justify-center px-2 empty:px-0">
                    {selectMode ? <SelectCheckbox checked={isPicked} /> : null}
                  </span>
                  <span className="flex items-center justify-center">
                    <WalkthroughThumbnail walkthroughId={entry.id} thumbnail={doc?.thumbnail} variant="row" />
                  </span>
                  <span className="flex min-w-0 flex-col justify-center px-[14px] py-3">
                    <span className="truncate text-[13px] font-semibold">{name}</span>
                    <span className="hidden truncate text-[12px] leading-[1.4] text-[var(--ink-muted)] max-sm:block">
                      {[project.name, fmtLongDate(doc?.updated_at) || null].filter(Boolean).join(" · ")}
                    </span>
                  </span>
                  <span className="home-col-project min-w-0 truncate py-3 pr-3 text-[12px] text-[var(--ink-muted)]">
                    {project.name}
                  </span>
                  <span className="home-col-edited min-w-0 py-[10px] text-[11px] leading-[1.35] tabular-nums">
                    <span className="block font-semibold">{doc ? fmtEditedTime(doc.updated_at) : " "}</span>
                    <span className="block text-[var(--ink-muted)]">{doc ? fmtLongDate(doc.updated_at) : " "}</span>
                  </span>
                  <span className="home-col-size min-w-0 py-3 text-[11px] tabular-nums">{fmtSize(doc?.size_bytes)}</span>
                  <span />
                </>
              );
              const rowClass = `${LEDGER_ROW} ${ledgerGridClass(false)} w-full cursor-pointer text-left text-[var(--ink)]`;
              return (
                <li key={entry.id}>
                  <SwipeActionsRow
                    disabled={!phone || selectMode}
                    actions={swipeActions(entry)}
                    onExplain={(reason) => toast.show({ text: reason })}
                  >
                    <div
                      className="group relative grid"
                      onContextMenu={selectMode ? undefined : (event) => {
                        event.preventDefault();
                        rowMenu.open(entry, { x: event.clientX, y: event.clientY, touch: false });
                      }}
                    >
                      {selectMode ? (
                        <button
                          type="button"
                          data-project-document={entry.id}
                          aria-pressed={isPicked}
                          aria-label={name}
                          onClick={onRowClick(entry)}
                          className={rowClass}
                          style={{ background: isPicked ? "var(--bg-elev-3)" : undefined }}
                        >
                          {cells}
                        </button>
                      ) : (
                        <>
                          <Link className={rowClass} data-project-document={entry.id} aria-label={name} href={hrefFor(entry)}>
                            {cells}
                          </Link>
                          <span className="absolute right-[6px] top-1/2 z-10 -translate-y-1/2 max-sm:right-0">
                            <RowMoreButton name={name} onOpen={(at) => rowMenu.open(entry, at)} />
                          </span>
                        </>
                      )}
                    </div>
                  </SwipeActionsRow>
                </li>
              );
            })}
          </ul>
        </div>
      ) : (
        <p className={`px-2.5 py-2 ${PAGE_COUNT}`}>{emptyText}</p>
      )}
      {rowMenu.menu && menuRows.length ? (
        <HomeRowMenu
          at={rowMenu.menu.at}
          label={menuRows.length > 1 ? `Actions for ${menuRows.length} documents` : `Actions for ${menuRows[0].name}`}
          items={menuItems(menuRows)}
          onClose={rowMenu.close}
          onPick={(key) => run(key, menuRows)}
        />
      ) : null}
      {moveTarget ? (
        <MoveToProjectDialog
          count={moveTarget.docs.length}
          itemName={moveTarget.docs[0]?.name}
          initialMode={moveTarget.mode}
          currentProjectId={project.id}
          onClose={() => setMoveTarget(null)}
          onConfirm={(destination, mode) => actions.changeProject(moveTarget.docs, destination, mode)}
        />
      ) : null}
      {toast.node}
    </section>
  );
}
