"use client";

import { accountFace, accountName } from "@/lib/account-face";
import { useBackLayer } from "@/lib/back-layer";
import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent, type MouseEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { countLabel } from "@/vendor/survey-home/countLabel.js";
import type { ProjectAsset, ProjectEntry } from "@/lib/suite/project-types";
import { searchedFor } from "@/components/clear-search";
import { LABEL } from "./home-control-classes";
import { HomeEmptyState } from "./home-empty-state";
import { HomeIcon } from "./home-icons";
import { fmtLongDate, fmtShortWhen } from "./home-formatters";
import { useOfflineCopies } from "@/lib/desktop/offline-copies";
import { useProjectPeople } from "./project-people";
import { LockedBadge, OfflineBadge } from "./row-badges";
import type { ProjectView } from "./project-view-switch";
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
import { DOCUMENT_DRAG_TYPE, documentDrag, makeDragImage } from "./document-drag";
import { SELECT_ICONS, SelectCheckbox, SelectModeBar, SelectToggle, type SelectAction } from "./select-mode-bar";
import { SwipeActionsRow, type SwipeAction } from "./swipe-actions-row";
import { useDocumentActions, type DocumentRef } from "./use-document-actions";
import { RowPictureHeight, RowPictureMaxWidth } from "../row-picture-height";
import { WalkthroughThumbnail } from "../walkthrough-thumbnail";
import { lockedReason } from "@/lib/walkthrough-lock-copy";
import { useListGlide } from "@/vendor/survey-viewer/src/utils/listGlide.js";
import { failureWords } from "@/vendor/survey-home/failureWords.js";

export const NEED_EDIT = "You need edit access to this project.";
/** A project lets everyone on it read a teammate's walk. Copying it or filing
 * it elsewhere needs the walk itself (the database checks the same). */
export const ASK_OWNER = "Ask the owner to share this document with you first.";
export const NOT_OWNER_DELETE = "Only a document’s owner can delete it.";

/** Who owns a project's document: the route sends it; Home's own list is
 * the fallback for an older server. */
export function ownerOf(entry: ProjectAsset, documentsById?: ReadonlyMap<string, Walkthrough>): string | undefined {
  return entry.ownerId ?? documentsById?.get(entry.id)?.owner_id;
}

// In a narrow pane (an upright tablet) the owner is a face alone and the columns
// close up, as Survey's: the fixed ones left the name no room at all. In a third
// of an iPad's screen the row is its picture, its name and its menu.
const FILE_GRID =
  "grid grid-cols-[24px_40px_minmax(0,1fr)_90px_90px_28px] items-center gap-3 px-2.5 @max-[480px]:grid-cols-[24px_32px_minmax(0,1fr)_36px_52px_28px] @max-[480px]:gap-x-2 @max-[300px]:grid-cols-[24px_32px_minmax(0,1fr)_28px] @max-[300px]:[&>:nth-child(4)]:hidden @max-[300px]:[&>:nth-child(5)]:hidden phone:grid-cols-[40px_minmax(0,1fr)_44px]";

/**
 * The picked project's Walkthru documents, as Survey lists a project's files
 * (ProjectsFolderTree .projects-file-grid): 42px rows of picture, name,
 * owner and when it was edited, the ⋮ at the end and, in Select mode, a
 * checkbox in its place. They move, copy, leave the project and delete as
 * Documents' do (KAL-932):
 *
 * - a click opens a row, as in Survey; Shift- or Cmd/Ctrl-click picks, and
 *   Select mode adds the checkboxes;
 * - what is picked shows the actions bar (Move, Copy, Remove from project,
 *   Delete);
 * - a ⋮ / right-click menu per row, a desktop drag onto a project in the
 *   side menu, and on a phone a row slides left for the same actions.
 */
/**
 * Where a phone's page head takes this list's Select and its bar, as Survey's
 * and the other Home pages do. Left beside the word Files, the bar needed a
 * line of its own and pushed every row down (KAL-1018).
 */
export type PhoneSelectSlots = {
  toggle: HTMLElement | null;
  bar: HTMLElement | null;
  /** How many are picked, or null when the list isn't picking. */
  onPicking: (count: number | null) => void;
  /** Team and the project's own menu, at the end of the count's line, as
   *  Survey's: the menu holds Settings and the Send rows (KAL-1076). */
  tools?: ReactNode;
};

export function ProjectFiles({
  project,
  entries,
  documentsById,
  editableWalkIds,
  search = null,
  onNew,
  uploading = false,
  view = "list",
  userId = null,
  onChanged,
  phoneSelect = null,
}: {
  project: ProjectEntry;
  entries: ProjectAsset[];
  documentsById?: ReadonlyMap<string, Walkthrough>;
  editableWalkIds: string[];
  /** A search that may hide files: its words, and how to clear it. */
  search?: { query: string; onClear?: () => void } | null;
  /** New / Import, offered when the project holds nothing. */
  onNew?: () => void;
  uploading?: boolean;
  view?: ProjectView;
  userId?: string | null;
  /** The server changed: read the project and Home's list again. */
  onChanged?: () => void;
  phoneSelect?: PhoneSelectSlots | null;
}) {
  const toast = useHomeToast();
  const entryIds = useMemo(() => entries.map(({ id }) => id), [entries]);
  const actions = useDocumentActions({ onChanged, showToast: toast.show, listedIds: entryIds });
  const phone = useHomePhone();
  const sectionRef = useRef<HTMLElement>(null);
  const [selectMode, setSelectMode] = useState(false);
  const [selected, setSelected] = useState<ReadonlySet<string>>(() => new Set());
  const [moveTarget, setMoveTarget] = useState<{ docs: DocumentRef[]; mode: ProjectChangeMode } | null>(null);
  const [draggingIds, setDraggingIds] = useState<ReadonlySet<string>>(() => new Set());
  const anchor = useRef<string | null>(null);
  const rowMenu = useRowMenu<ProjectAsset>();
  const router = useRouter();
  const explain = (reason: string) => toast.show({ text: reason });

  const shown = useMemo(
    () => entries.filter(({ id }) => !actions.hiddenIds.has(id)),
    [entries, actions.hiddenIds],
  );
  const shownIds = useMemo(() => shown.map(({ id }) => id), [shown]);
  useListGlide(sectionRef, shownIds.join(), `${project.id} ${search?.query ?? ""} ${view}`);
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
  // The page head gives its row to the bar while this list picks.
  const onPicking = phoneSelect?.onPicking;
  const selecting = selectMode && shown.length > 0;
  useEffect(() => {
    onPicking?.(selecting ? picked.length : null);
  }, [onPicking, selecting, picked.length]);
  useEffect(() => () => onPicking?.(null), [onPicking]);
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

  // Who made each document: you by your own account, others by Survey's lookup.
  const people = useProjectPeople(project.id, entries.some((entry) => ownerOf(entry, documentsById)));
  const ownerFace = (entry: ProjectAsset) => {
    const id = ownerOf(entry, documentsById);
    const person = (id ? people.get(id) : undefined)
      // Someone who left the project still made their files.
      ?? (entry.ownerName ? { name: entry.ownerName, email: null } : undefined);
    if (!id || !person) return null;
    const account = { id, displayName: person.name, email: person.email };
    return { ...accountFace(account), first: accountName(account).split(" ")[0] };
  };

  const offlineCopies = useOfflineCopies();
  const editor = project.role !== "viewer";
  const ref = (entry: ProjectAsset): DocumentRef => ({
    id: entry.id,
    name: documentsById?.get(entry.id)?.name ?? entry.name,
    // Move from here takes it out of this project.
    projectIds: [project.id],
    locked: Boolean(documentsById?.get(entry.id)?.lock),
  });
  const ownsAll = (rows: ProjectAsset[]) =>
    Boolean(userId) && rows.every((entry) => ownerOf(entry, documentsById) === userId);
  const docsOf = (rows: ProjectAsset[]) => rows.map((entry) => ({ lock: documentsById?.get(entry.id)?.lock }));
  const onlyThroughProject = (rows: ProjectAsset[]) => rows.some((entry) => {
    const owner = ownerOf(entry, documentsById);
    return Boolean(owner) && owner !== userId && !editableWalkIds.includes(entry.id) && !documentsById?.has(entry.id);
  });
  const reasons = (rows: ProjectAsset[]) => ({
    move: !editor ? NEED_EDIT : onlyThroughProject(rows) ? ASK_OWNER : lockedReason(docsOf(rows), "move"),
    copy: onlyThroughProject(rows) ? ASK_OWNER : null,
    remove: !editor ? NEED_EDIT : lockedReason(docsOf(rows), "move"),
    delete: !ownsAll(rows) ? NOT_OWNER_DELETE : lockedReason(docsOf(rows), "delete"),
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
      { key: "copy", label: "Copy to project…", verb: "copy", icon: SELECT_ICONS.copyTo, can: why.copy ?? true, run: () => run("copy", rows) },
      { key: "remove", label: "Remove from project", verb: "remove", icon: SELECT_ICONS.remove, can: why.remove ?? true, run: () => run("remove", rows) },
      { key: "delete", label: "Delete", verb: "delete", icon: SELECT_ICONS.delete, danger: true, can: why.delete ?? true, run: () => run("delete", rows) },
    ];
  };
  const swipeActions = (entry: ProjectAsset): SwipeAction[] => {
    const why = reasons([entry]);
    return [
      { key: "move", label: "Move", reason: why.move, run: () => run("move", [entry]) },
      { key: "delete", label: "Delete", danger: true, reason: why.delete, run: () => run("delete", [entry]) },
    ];
  };
  const menuItems = (rows: ProjectAsset[]): RowMenuItem[] => {
    const why = reasons(rows);
    return [
      ...(rows.length === 1 ? [{ key: "open", label: "Open", icon: <HomeIcon name="document" /> }] : []),
      { key: "move", label: "Move to project…", icon: SELECT_ICONS.move, reason: why.move },
      { key: "copy", label: "Copy to project…", icon: SELECT_ICONS.copyTo, reason: why.copy },
      { key: "remove", label: "Remove from project", icon: SELECT_ICONS.remove, reason: why.remove },
      { key: "delete", label: "Delete", icon: SELECT_ICONS.delete, danger: true, reason: why.delete },
    ];
  };
  // A right-click inside a multi-selection acts on every pick.
  const menuRows = rowMenu.menu
    ? selected.has(rowMenu.menu.row.id) && picked.length > 1 ? picked : [rowMenu.menu.row]
    : [];

  const onRowClick = (entry: ProjectAsset) => (event: MouseEvent<HTMLButtonElement>) => {
    if (!selectMode && !event.shiftKey && !event.metaKey && !event.ctrlKey) {
      openEntry(entry);
      return;
    }
    const next = nextSelection({
      order: shownIds,
      selected,
      anchor: anchor.current,
      id: entry.id,
      mode: selectionModeFromEvent(event, selectMode),
    });
    anchor.current = next.anchor;
    setSelected(next.selected);
  };
  const onToggleAll = () => setSelected(toggleAll(selected, shownIds));

  // A desktop row (or every pick it is one of) drags onto a project in the
  // side menu: Move, out of this project (Survey's list, KAL-932).
  const canDrag = !phone && !selectMode && editor;
  const dragProps = (entry: ProjectAsset) => canDrag && !onlyThroughProject([entry]) ? {
    draggable: true,
    "data-dragging": draggingIds.has(entry.id) ? "true" : undefined,
    onDragStart: (event: DragEvent<HTMLElement>) => {
      const multi = selected.has(entry.id) && picked.length > 1;
      const rows = multi ? picked.filter((row) => !onlyThroughProject([row])) : [entry];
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
            toast.show({ kind: "error", text: failureWords("Couldn’t move the documents. Try again.", error) });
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

  const selectToggle = (
    <SelectToggle
      look={phoneSelect ? "count" : "icon"}
      testId="project-files-select"
      active={selectMode}
      onChange={(on) => (on ? setSelectMode(true) : exitSelectMode())}
    />
  );
  const selectBar = (
    <SelectModeBar
      label="Document actions"
      section={!phone}
      phone={phone}
      rowBar={Boolean(phoneSelect)}
      count={picked.length}
      total={shownIds.length}
      allSelected={allPicked(selected, shownIds)}
      onToggleAll={onToggleAll}
      actions={selectActions(picked)}
      onExplain={explain}
    />
  );

  return (
    <section ref={sectionRef} aria-label="Files" className="min-w-0">
      {phoneSelect?.toggle && shown.length ? createPortal(selectToggle, phoneSelect.toggle) : null}
      {phoneSelect?.bar && selecting ? createPortal(selectBar, phoneSelect.bar) : null}
      <div className="flex min-h-7 flex-wrap items-center gap-1.5 desk:mb-1">
        <h3 className={`flex h-7 items-center gap-1.5 ${LABEL}`}>
          {phoneSelect ? countLabel(shown.length, "file") : <>
            Files
            <span className="font-normal tabular-nums">{shown.length}</span>
          </>}
        </h3>
        {phoneSelect?.tools ? <div className="-mr-[13px] ml-auto flex items-center">{phoneSelect.tools}</div> : null}
        {shown.length && !phoneSelect ? (
          <div className={`ml-auto flex min-w-0 items-center gap-0.5 ${phone && selectMode ? "w-full" : ""}`}>
            {selectToggle}
            {holding ? selectBar : null}
          </div>
        ) : null}
      </div>
      {shown.length && view === "grid" ? (
        <ul className="home-tiles px-0! pt-1!">
          {shown.map((entry) => {
            const doc = documentsById?.get(entry.id);
            const name = doc?.name ?? entry.name;
            const edited = doc?.updated_at ?? entry.updatedAt;
            const isPicked = selected.has(entry.id);
            const owner = ownerFace(entry);
            return (
              <li
                key={entry.id}
                data-glide={entry.id}
                className={`home-tile group ${isPicked ? "is-selected" : ""}`}
                data-held-menu="" onContextMenu={selectMode ? undefined : (event) => {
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
                  {...dragProps(entry)}
                  className="flex w-full min-w-0 flex-1 cursor-pointer flex-col items-stretch rounded-[inherit] text-left transition-opacity [&_img]:pointer-events-none"
                  style={{ opacity: draggingIds.has(entry.id) ? 0.5 : undefined }}
                >
                  <span className="home-tile__thumb">
                    <WalkthroughThumbnail walkthroughId={entry.id} thumbnail={doc?.thumbnail ?? entry.preview} variant="fill" />
                  </span>
                  <span className="home-tile__foot">
                    <span className="home-tile__text">
                      <span className="home-tile__name">{name}</span>
                      <span className="home-tile__meta">{[owner?.first, edited ? fmtShortWhen(edited) : null].filter(Boolean).join(" · ") || "\u00a0"}</span>
                    </span>
                  </span>
                </button>
                {selectMode ? null : (
                  <span className="home-tile__more"><RowMoreButton name={name} onOpen={(at) => rowMenu.open(entry, at)} /></span>
                )}
              </li>
            );
          })}
        </ul>
      ) : shown.length ? (
        <div className="@container min-w-0">
          <div role="presentation" className={`${FILE_GRID} pb-1.5 text-[11px] leading-[1.4] text-[var(--ink-muted)] phone:hidden!`} data-testid="project-documents-head">
            <span />
            <span />
            <span>Name</span>
            <span>Owner</span>
            <span>Edited</span>
            <span />
          </div>
          {/* On a phone the rows start under the heading and end under its
              button: their inset is the press fill's, outside the column. */}
          <ul className="phone:-mx-2.5">
            {shown.map((entry) => {
              const doc = documentsById?.get(entry.id);
              const name = doc?.name ?? entry.name;
              const edited = doc?.updated_at ?? entry.updatedAt;
              const isPicked = selected.has(entry.id);
              const dragging = draggingIds.has(entry.id);
              const owner = ownerFace(entry);
              return (
                <li key={entry.id} data-glide={entry.id} className="home-file-row relative">
                  <SwipeActionsRow
                    disabled={!phone || selectMode}
                    actions={swipeActions(entry)}
                    onExplain={explain}
                  >
                    <div
                      className="group relative grid"
                      data-held-menu="" onContextMenu={selectMode ? undefined : (event) => {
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
                        {...dragProps(entry)}
                        className={`${FILE_GRID} min-h-[42px] w-full cursor-pointer rounded-[6px] text-left text-[12px] text-[var(--ink)] transition-[background-color,opacity] duration-[var(--motion-state)] ease-[var(--ease-state)] phone:h-auto phone:min-h-[52px] [&_img]:pointer-events-none`}
                        style={{ background: isPicked ? "var(--bg-elev-3)" : undefined, opacity: dragging ? 0.5 : undefined }}
                      >
                        {/* Survey's handle column, so the names here and in the other apps' files below line up. */}
                        <span aria-hidden="true" className="phone:hidden" />
                        <span className="flex h-[26px] min-w-0 items-center justify-center overflow-hidden">
                          <RowPictureHeight.Provider value={26}>
                            <RowPictureMaxWidth.Provider value={40}>
                              <WalkthroughThumbnail walkthroughId={entry.id} thumbnail={doc?.thumbnail ?? entry.preview} variant="row" />
                            </RowPictureMaxWidth.Provider>
                          </RowPictureHeight.Provider>
                        </span>
                        <span className="min-w-0">
                          <span className="flex min-w-0 items-center">
                            <span className="line-clamp-2 min-w-0 leading-[16px] [overflow-wrap:anywhere] phone:text-[13px] phone:font-semibold">{name}</span>
                            {doc?.lock ? <LockedBadge lock={doc.lock} className="ml-1.5 phone:hidden" /> : null}
                            {offlineCopies.get(entry.id) === "kept" ? <OfflineBadge className="ml-1.5 phone:hidden" /> : null}
                          </span>
                          <span className="hidden truncate leading-[1.4] text-[var(--ink-muted)] phone:block">
                            {doc?.lock ? <LockedBadge lock={doc.lock} className="mr-[5px] align-[-2px]" /> : null}
                            {offlineCopies.get(entry.id) === "kept" ? <OfflineBadge className="mr-[5px] align-[-2px]" /> : null}
                            {fmtLongDate(edited)}
                          </span>
                        </span>
                        <span className="flex min-w-0 items-center gap-1.5 phone:hidden">
                          {owner ? (
                            <>
                              <span
                                aria-hidden="true"
                                className="grid h-[18px] w-[18px] flex-none place-items-center rounded-full text-[7.6px] font-semibold"
                                style={{ background: owner.fill, color: owner.ink }}
                              >{owner.initials}</span>
                              <span className="truncate text-[11px] text-[var(--ink-muted)] @max-[480px]:hidden">{owner.first}</span>
                            </>
                          ) : <span className="text-[11px] text-[var(--ink-muted)]">—</span>}
                        </span>
                        <span className="text-[11px] leading-[16px] tabular-nums text-[var(--ink-muted)] phone:hidden">{fmtShortWhen(edited)}</span>
                        <span className="grid place-items-center">
                          {selectMode ? <SelectCheckbox checked={isPicked} /> : null}
                        </span>
                      </button>
                      {selectMode ? null : (
                        <span className="absolute right-3.5 top-1/2 z-10 -translate-y-1/2 phone:right-3">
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
        entries.length === 0 && search ? (
          <HomeEmptyState icon="search" line="No files match your search." description={searchedFor(search.query)}
            secondaryLabel={search.onClear ? "Clear search" : undefined} onSecondary={search.onClear} />
        ) : (
          <HomeEmptyState
            icon="document"
            line="No files in this project yet."
            description={onNew ? "Make a new document, or bring in a PDF." : "Files people add here show up in this list."}
            actionLabel={onNew ? "New / Import" : undefined}
            onAction={onNew}
            actionDisabled={uploading}
          />
        )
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
