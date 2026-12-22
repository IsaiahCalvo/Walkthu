"use client";

import { useBackLayer } from "@/lib/back-layer";
import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent, type KeyboardEvent, type MouseEvent } from "react";
import { useRouter } from "next/navigation";
import type { ProjectAsset, ProjectEntry } from "@/lib/suite/project-types";
import { DOCUMENT_FILE, DOCUMENT_PICTURE, DOCUMENT_ROW, LABEL, LEDGER_HEAD, PAGE_COUNT, ledgerGridClass } from "./home-control-classes";
import { fmtEditedTime, fmtLongDate, fmtSize } from "./home-formatters";
import type { Walkthrough } from "./home-types";
import { opensOnTap, useHomePhone } from "./home-pointer";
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
import { DOCUMENT_DRAG_TYPE, documentDrag, makeDragImage } from "./document-drag";
import { SELECT_ICONS, SelectAllBox, SelectCheckbox, SelectModeBar, SelectToggle, type SelectAction } from "./select-mode-bar";
import { SwipeActionsRow, type SwipeAction } from "./swipe-actions-row";
import { useDocumentActions, type DocumentRef } from "./use-document-actions";
import { WalkthroughThumbnail } from "../walkthrough-thumbnail";

export const NEED_EDIT = "You need edit access to this project.";
export const NOT_OWNER_DELETE = "Only a document’s owner can delete it.";

/** Who owns a project's document: the route sends it; Home's own list is
 * the fallback for an older server. */
export function ownerOf(entry: ProjectAsset, documentsById?: ReadonlyMap<string, Walkthrough>): string | undefined {
  return entry.ownerId ?? documentsById?.get(entry.id)?.owner_id;
}

/**
 * The picked project's Walkthru documents in Home's own columns (KAL-907):
 * picture, File, Project, Last edited and Size, as Survey lists a project's
 * files the way it lists Documents. Since KAL-932 they pick, move, copy,
 * remove and delete as Documents do:
 *
 * - on a desktop a click picks a row (Shift-click a range, Cmd/Ctrl-click
 *   one more), and a double-click or Enter opens it; a finger's tap opens;
 * - what is picked shows the actions bar (Move, Copy, Remove from project,
 *   Delete); Select mode adds the checkboxes;
 * - a ⋯ / right-click menu per row, a desktop drag onto a project in the
 *   side menu, and on a phone a row slides left for the same actions.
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
  const entryIds = useMemo(() => entries.map(({ id }) => id), [entries]);
  const actions = useDocumentActions({ onChanged, showToast: toast.show, listedIds: entryIds });
  const phone = useHomePhone();
  const [selectMode, setSelectMode] = useState(false);
  const [selected, setSelected] = useState<ReadonlySet<string>>(() => new Set());
  const [moveTarget, setMoveTarget] = useState<{ docs: DocumentRef[]; mode: ProjectChangeMode } | null>(null);
  const [draggingIds, setDraggingIds] = useState<ReadonlySet<string>>(() => new Set());
  const anchor = useRef<string | null>(null);
  const lastPointerType = useRef("");
  const rowMenu = useRowMenu<ProjectAsset>();
  const router = useRouter();
  const explain = (reason: string) => toast.show({ text: reason });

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
  // Escape lets go of the picks (and leaves Select mode); Cmd/Ctrl+A picks
  // every shown row, as Documents' does (KAL-931 D15), while this list is on
  // screen and the key isn't meant for a field or a dialog.
  const holding = selectMode || selected.size > 0;
  // On a phone, Back leaves Select mode before it leaves the page (KAL-931 P4).
  useBackLayer(phone && selectMode, exitSelectMode);
  const sectionRef = useRef<HTMLElement>(null);
  const shownIdsRef = useRef(shownIds);
  useEffect(() => {
    shownIdsRef.current = shownIds;
  }, [shownIds]);
  useEffect(() => {
    function onKeyDown(event: globalThis.KeyboardEvent) {
      if (event.defaultPrevented || keyIsForSomethingElse(event.target)) return;
      const section = sectionRef.current;
      if (!section?.isConnected || section.closest("[aria-hidden='true'], [hidden], [inert]")) return;
      if ((event.metaKey || event.ctrlKey) && !event.altKey && event.key.toLowerCase() === "a") {
        if (!shownIdsRef.current.length) return;
        event.preventDefault();
        setSelected(new Set(shownIdsRef.current));
      } else if (event.key === "Escape" && holding) {
        exitSelectMode();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [holding, exitSelectMode]);

  const editor = project.role !== "viewer";
  const ref = (entry: ProjectAsset): DocumentRef => ({
    id: entry.id,
    name: documentsById?.get(entry.id)?.name ?? entry.name,
    // Move from here takes it out of this project.
    projectIds: [project.id],
  });
  const ownsAll = (rows: ProjectAsset[]) =>
    Boolean(userId) && rows.every((entry) => ownerOf(entry, documentsById) === userId);
  const reasons = (rows: ProjectAsset[]) => ({
    move: editor ? null : NEED_EDIT,
    remove: editor ? null : NEED_EDIT,
    delete: ownsAll(rows) ? null : NOT_OWNER_DELETE,
  });

  const hrefFor = (entry: ProjectAsset) => editableWalkIds.includes(entry.id)
    ? `/walkthroughs/${entry.id}` : `/survey-projects/${project.id}/walks/${entry.id}`;
  const openEntry = (entry: ProjectAsset) => router.push(hrefFor(entry));
  const run = (key: string, rows: ProjectAsset[]) => {
    const docs = rows.map(ref);
    if (key === "move" || key === "copy") setMoveTarget({ docs, mode: key });
    else if (key === "remove") void actions.removeFromProject(docs, project.id);
    else if (key === "delete") void actions.archive(docs);
    else if (key === "open" && rows[0]) openEntry(rows[0]);
  };

  const selectActions = (rows: ProjectAsset[]): SelectAction[] => {
    const why = reasons(rows);
    return [
      { key: "move", label: "Move to project…", verb: "move", icon: SELECT_ICONS.move, can: why.move ?? true, run: () => run("move", rows) },
      { key: "copy", label: "Copy to project…", verb: "copy", icon: SELECT_ICONS.copy, run: () => run("copy", rows) },
      { key: "remove", label: "Remove from project", verb: "remove", icon: SELECT_ICONS.remove, can: why.remove ?? true, run: () => run("remove", rows) },
      { key: "delete", label: "Delete", verb: "delete", icon: SELECT_ICONS.delete, danger: true, can: why.delete ?? true, run: () => run("delete", rows) },
    ];
  };
  const swipeActions = (entry: ProjectAsset): SwipeAction[] => {
    const why = reasons([entry]);
    return [
      { key: "move", label: "Move", title: "Move to project…", icon: SELECT_ICONS.move, reason: why.move, run: () => run("move", [entry]) },
      { key: "remove", label: "Remove", title: "Remove from project", icon: SELECT_ICONS.remove, reason: why.remove, run: () => run("remove", [entry]) },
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

  // As Documents (home-index.tsx): a desktop click picks, a finger opens.
  const onRowClick = (entry: ProjectAsset) => (event: MouseEvent<HTMLButtonElement>) => {
    const tap = opensOnTap(event, lastPointerType.current);
    if (!selectMode && tap) {
      openEntry(entry);
      return;
    }
    const next = nextSelection({
      order: shownIds,
      selected,
      anchor: anchor.current,
      id: entry.id,
      mode: selectionModeFromEvent(tap ? null : event, selectMode),
    });
    anchor.current = next.anchor;
    setSelected(next.selected);
  };
  const onRowKeyDown = (entry: ProjectAsset) => (event: KeyboardEvent<HTMLButtonElement>) => {
    if (selectMode || event.key !== "Enter" || event.defaultPrevented) return;
    event.preventDefault();
    openEntry(entry);
  };
  const onToggleAll = () => setSelected(toggleAll(selected, shownIds));

  // A desktop row (or every pick it is one of) drags onto a project in the
  // side menu: Move, out of this project (Survey's list, KAL-932).
  const canDrag = !phone && !selectMode && editor;
  const dragProps = (entry: ProjectAsset) => canDrag ? {
    draggable: true,
    "data-dragging": draggingIds.has(entry.id) ? "true" : undefined,
    onDragStart: (event: DragEvent<HTMLElement>) => {
      const multi = selected.has(entry.id) && picked.length > 1;
      const rows = multi ? picked : [entry];
      if (!multi) {
        anchor.current = entry.id;
        setSelected(new Set([entry.id]));
      }
      const docs = rows.map(ref);
      const ids = docs.map(({ id }) => id);
      try {
        event.dataTransfer.effectAllowed = "move";
        event.dataTransfer.setData(DOCUMENT_DRAG_TYPE, JSON.stringify(ids));
        const image = makeDragImage(docs.map(({ name }) => name));
        if (image) {
          event.dataTransfer.setDragImage(image, 16, 16);
          requestAnimationFrame(() => image.remove());
        }
      } catch {
        // A script-made DataTransfer may refuse some calls.
      }
      rowMenu.close();
      setDraggingIds(new Set(ids));
      documentDrag.start({
        ids,
        drop: (destination) => {
          if (destination.id === project.id) {
            toast.show({ text: `Already in ${project.name}` });
            return;
          }
          actions.changeProject(docs, destination, "move").catch((error: unknown) => {
            toast.show({ kind: "error", text: error instanceof Error ? error.message : "Couldn’t move the documents. Try again." });
          });
        },
      });
    },
    onDragEnd: () => {
      setDraggingIds(new Set());
      documentDrag.end();
    },
  } : {};
  useEffect(() => () => documentDrag.end(), []);

  return (
    <section ref={sectionRef} aria-label="Documents" className="min-w-0">
      <div className="flex min-h-7 flex-wrap items-center gap-1.5">
        <h3 className={`flex h-7 items-center gap-1.5 ${LABEL}`}>
          Documents
          <span className="font-normal tabular-nums">{shown.length}</span>
        </h3>
        {shown.length ? (
          <div className={`ml-auto flex min-w-0 items-center gap-1 ${phone && selectMode ? "w-full flex-row-reverse justify-end" : ""}`}>
            {holding ? (
              <SelectModeBar
                label="Document actions"
                phone={phone}
                count={picked.length}
                total={shownIds.length}
                allSelected={allPicked(selected, shownIds)}
                onToggleAll={onToggleAll}
                actions={selectActions(picked)}
                onExplain={explain}
              />
            ) : null}
            <SelectToggle
              look="icon"
              testId="project-files-select"
              active={selectMode}
              onChange={(on) => (on ? setSelectMode(true) : exitSelectMode())}
            />
          </div>
        ) : null}
      </div>
      {shown.length ? (
        <div
          className="home-ledger-scroll min-w-0"
          onPointerDownCapture={(event) => {
            lastPointerType.current = event.pointerType;
          }}
        >
          <div role="presentation" className={`${LEDGER_HEAD} ${ledgerGridClass(false)} phone:hidden!`} data-testid="project-documents-head">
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
              const dragging = draggingIds.has(entry.id);
              return (
                <li key={entry.id}>
                  <SwipeActionsRow
                    disabled={!phone || selectMode}
                    actions={swipeActions(entry)}
                    onExplain={explain}
                  >
                    <div
                      className="group relative grid"
                      onContextMenu={selectMode ? undefined : (event) => {
                        event.preventDefault();
                        rowMenu.open(entry, { x: event.clientX, y: event.clientY, touch: false });
                      }}
                    >
                      <button
                        type="button"
                        data-project-document={entry.id}
                        aria-pressed={isPicked}
                        aria-label={name}
                        onClick={onRowClick(entry)}
                        onDoubleClick={selectMode ? undefined : () => openEntry(entry)}
                        onKeyDown={onRowKeyDown(entry)}
                        {...dragProps(entry)}
                        className={`${DOCUMENT_ROW} ${ledgerGridClass(false)} w-full cursor-pointer text-left text-[var(--ink)] transition-[background-color,opacity] [&_img]:pointer-events-none`}
                        style={{ background: isPicked ? "var(--bg-elev-3)" : undefined, opacity: dragging ? 0.5 : undefined }}
                      >
                        <span className="flex items-center justify-center px-2 empty:px-0 phone:px-0">
                          {selectMode ? <SelectCheckbox checked={isPicked} /> : null}
                        </span>
                        <span className={DOCUMENT_PICTURE}>
                          <WalkthroughThumbnail walkthroughId={entry.id} thumbnail={doc?.thumbnail} variant="row" />
                        </span>
                        <span className={DOCUMENT_FILE}>
                          <span className="truncate text-[13px] font-semibold">{name}</span>
                          <span className="hidden truncate text-[12px] leading-[1.4] text-[var(--ink-muted)] phone:block">
                            {[project.name, fmtLongDate(doc?.updated_at) || null].filter(Boolean).join(" · ")}
                          </span>
                        </span>
                        <span className="home-col-project min-w-0 truncate py-3 pr-3 text-[12px] text-[var(--ink-muted)]">
                          {project.name}
                        </span>
                        <span className="home-col-edited min-w-0 py-[10px] text-[11px] leading-[1.35] tabular-nums">
                          <span className="block font-semibold">{doc ? fmtEditedTime(doc.updated_at) : " "}</span>
                          <span className="block text-[var(--ink-muted)]">{doc ? fmtLongDate(doc.updated_at) : " "}</span>
                        </span>
                        <span className="home-col-size min-w-0 py-3 text-[11px] tabular-nums">{fmtSize(doc?.size_bytes)}</span>
                        <span className="phone:hidden" />
                      </button>
                      {selectMode ? null : (
                        <span className="absolute right-[6px] top-1/2 z-10 -translate-y-1/2 phone:left-[-7px] phone:right-auto">
                          <RowMoreButton name={name} onOpen={(at) => rowMenu.open(entry, at)} />
                        </span>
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
      <HomeRowMenu
        at={rowMenu.menu && menuRows.length ? rowMenu.menu.at : null}
        label={menuRows.length > 1 ? `Actions for ${menuRows.length} documents` : `Actions for ${menuRows[0]?.name ?? "document"}`}
        items={menuItems(menuRows)}
        onClose={rowMenu.close}
        onExplain={explain}
        onPick={(key) => run(key, menuRows)}
      />
      {moveTarget ? (
        <MoveToProjectDialog
          count={moveTarget.docs.length}
          itemName={moveTarget.docs[0]?.name}
          initialMode={moveTarget.mode}
          currentProjectId={project.id}
          leavingProjectIds={[project.id]}
          onClose={() => setMoveTarget(null)}
          onConfirm={(destination, mode) => actions.changeProject(moveTarget.docs, destination, mode)}
        />
      ) : null}
      {toast.node}
    </section>
  );
}
