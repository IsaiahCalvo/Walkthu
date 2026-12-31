"use client";

import { TryAgainButton } from "@/components/try-again-button";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { DialogCloseButton } from "@/components/dialog-close-button";
import { PhoneSheet } from "@/components/phone-sheet";
import {
  DIALOG_CARD,
  DIALOG_FOOT,
  DIALOG_INPUT,
  DIALOG_SCRIM,
  buttonClass,
  dialogLeavingProps,
} from "@/components/dialog-look";
import { useBackLayer } from "@/lib/back-layer";
import { useDialogFocus } from "@/lib/dialog-focus";
import { isLooseSurveyDocuments, type ProjectEntry, type ProjectList } from "@/lib/suite/project-types";
import { useHomePhone } from "./home-pointer";
import { Segment } from "./settings-controls-primitives";
import { matchesSearch } from "@/lib/search-match";
import { failureWords } from "@/vendor/survey-home/failureWords.js";
import { ClearSearch } from "@/components/clear-search";
import BusyLabel from "@/vendor/survey-viewer/src/components/BusyLabel.jsx";

/** Survey's MoveCopyModal: 11px words round the 13px rows. */
const SMALL = "text-[11px] leading-[1.4] text-[var(--ink-muted)]";

export type ProjectChangeMode = "move" | "copy";

/** The projects a document can go into: real ones this person edits. */
export function destinationProjects(list: ProjectList | null): ProjectEntry[] {
  return (list?.projects ?? []).filter((entry) => entry.role !== "viewer" && !isLooseSurveyDocuments(entry.id));
}

/** "A, B and C" */
function listNames(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/**
 * What Move or Copy will do, in Survey's words (KAL-1001). A document in more
 * than one project leaves them all on a Move, which Survey's can't be, so
 * those projects are named (KAL-931 D6).
 */
export function changeProjectLine(
  mode: ProjectChangeMode,
  leavingNames: readonly string[],
  count = 1,
): { line: string; also: string | null } {
  if (mode === "copy") {
    return {
      line: count === 1
        ? "Copies the document into the chosen project; the original stays where it is."
        : "Copies the documents into the chosen project; originals stay where they are.",
      also: null,
    };
  }
  return {
    line: `Moves the ${count === 1 ? "document" : "documents"} into the chosen project.`,
    also: leavingNames.length > 1 ? `Also leaves: ${listNames(leavingNames)}` : null,
  };
}

/**
 * Move or copy documents into a project, Survey's MoveCopyModal (KAL-932):
 * Move and Copy as one switch, the project list (under a search once it is
 * long), and the project a document is in now greyed out for Move. Move takes it out of
 * the projects it was in (named in the dialog); Copy makes a duplicate in
 * the picked project and leaves the original where it is.
 *
 * On a desktop it is a dialog that takes the focus; on a phone it
 * is the suite's bottom sheet (Survey's phone does the same), which stands
 * on the keyboard and scrolls its own body, so Move here is always in reach,
 * upright or sideways (KAL-931 P1).
 */
export function MoveToProjectDialog({
  count,
  itemName = "",
  initialMode,
  currentProjectId = null,
  leavingProjectIds = [],
  onConfirm,
  onClose,
  loadProjects = loadAllProjects,
  closing = false,
}: {
  /** Closed and fading out (KAL-907 round 5). */
  closing?: boolean;
  count: number;
  /** With one document, its name is the title. */
  itemName?: string;
  initialMode: ProjectChangeMode;
  /** The one project every document is in now and nowhere else: moving
   * them there changes nothing, so it is greyed out for Move. */
  currentProjectId?: string | null;
  /** The projects a Move takes the documents out of (every one they are in
   * from Documents; only the shown one from a project's own list). */
  leavingProjectIds?: readonly string[];
  onConfirm: (project: ProjectEntry, mode: ProjectChangeMode) => Promise<void>;
  onClose: () => void;
  loadProjects?: () => Promise<ProjectList>;
}) {
  const phone = useHomePhone();
  const [mode, setMode] = useState<ProjectChangeMode>(initialMode);
  // The last list read shows at once and is read again behind it, so the
  // dialog opens at its full height instead of growing a moment later.
  const [list, setList] = useState<ProjectList | null>(() => (loadProjects === loadAllProjects ? lastProjects : null));
  const projects = useMemo(() => (list ? destinationProjects(list) : null), [list]);
  const names = useMemo(() => new Map((list?.projects ?? []).map((entry) => [entry.id, entry.name])), [list]);
  const [loadFailed, setLoadFailed] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [query, setQuery] = useState("");
  const [destId, setDestId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Back closes it, as its cross does (not while it is working). The phone
  // sheet keeps its own Back layer.
  const busyRef = useRef(busy);
  useEffect(() => {
    busyRef.current = busy;
  }, [busy]);
  const closeUnlessBusy = () => {
    if (!busyRef.current) onClose();
  };
  useBackLayer(!phone, closeUnlessBusy);
  const [error, setError] = useState("");
  const cardRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const trapFocus = useDialogFocus(cardRef, !closing);

  // A desktop dialog takes the focus at once (KAL-931 D3): its search, or
  // the picked Move or Copy when there is no project to search. A phone sheet
  // focuses its first button instead: a field would throw up the keyboard.
  // Survey shows it whenever there is a project to pick.
  const searchable = (projects?.length ?? 0) > 0;
  useLayoutEffect(() => {
    if (phone) return;
    const card = cardRef.current;
    if (card?.contains(document.activeElement) && !searchable) return;
    (searchRef.current ?? card?.querySelector<HTMLElement>("[role='radio'][aria-checked='true']"))?.focus({ preventScroll: true });
  }, [phone, searchable]);

  useEffect(() => {
    let live = true;
    loadProjects().then(
      (read) => {
        if (!live) return;
        setList(read);
        setLoadFailed(null);
      },
      (failure: unknown) => { if (live) setLoadFailed(failureWords("Could not load projects.", failure)); },
    );
    return () => { live = false; };
  }, [loadProjects, attempt]);

  const needle = query.trim().toLowerCase();
  const shown = projects?.filter((entry) => !needle || matchesSearch(entry.name, needle)) ?? [];
  const destination = projects?.find((entry) => entry.id === destId) ?? null;
  const here = (id: string) => mode === "move" && currentProjectId !== null && id === currentProjectId;
  const canConfirm = destination !== null && !here(destination.id) && !busy;
  const title = count === 1 && itemName ? itemName : `${count} document${count === 1 ? "" : "s"}`;
  const leaving = [...new Set(leavingProjectIds)].filter((id) => id && id !== destId);
  const leavingNames = leaving.map((id) => names.get(id) ?? "a project you can’t see");
  const { line, also } = changeProjectLine(mode, leavingNames, count);

  async function confirm() {
    if (!destination || !canConfirm) return;
    setBusy(true);
    setError("");
    try {
      await onConfirm(destination, mode);
      onClose();
    } catch (failure) {
      setError(failureWords(`Could not ${mode} the documents.`, failure));
      setBusy(false);
    }
  }

  const body = (
    <div className="flex flex-col gap-[14px]">
      <Segment<ProjectChangeMode>
        label="Move or copy"
        fill
        disabled={busy}
        value={mode}
        onChange={setMode}
        options={[{ id: "move", label: "Move" }, { id: "copy", label: "Copy" }]}
      />
      <div data-testid="move-to-project-line">
        <p className={SMALL}>{line}</p>
        {also ? <p className={`${SMALL} mt-1 [overflow-wrap:anywhere]`} data-testid="move-to-project-also">{also}</p> : null}
      </div>
      <div data-keyboard-reveal-target="list" className="-mt-3 pt-3 flex flex-col gap-[14px]">
        {searchable ? (
          <input
            ref={searchRef}
            type="text"
            role="searchbox"
            enterKeyHint="search"
            aria-label="Search projects"
            placeholder="Search projects"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            // 16px on a phone, so iOS never zooms the page (KAL-931 P10).
            className={`${DIALOG_INPUT} phone:text-[16px]`}
          />
        ) : null}
        {error ? <p role="alert" className="text-[12px] text-[var(--danger-text)]">{error}</p> : null}
        <div>
          <p id="move-to-project-list" className="mb-2 text-[11px] font-semibold leading-[normal] text-[var(--ink-muted)]">Destination project</p>
          <div
            role="listbox"
            aria-labelledby="move-to-project-list"
            className="max-h-[200px] overflow-y-auto rounded-[6px] border border-[var(--rule)] phone:max-h-none phone:overflow-visible"
          >
            {loadFailed ? (
              <div role="alert" className="grid justify-items-start gap-2 p-3 text-[12px] text-[var(--ink-muted)]">
                {loadFailed}
                <TryAgainButton className={buttonClass("ghost")} onAgain={() => setAttempt((n) => n + 1)} />
              </div>
            ) : projects === null ? (
              <p role="status" className="p-3 text-[12px] text-[var(--ink-muted)]">Loading projects…</p>
            ) : shown.length === 0 ? (
              <div role="status" className="p-3 text-[12px] text-[var(--ink-muted)]">
                {projects.length === 0 ? "No projects to move into. Make one on the Projects page first." : "No projects match."}
                {projects.length ? <ClearSearch query={query} onClear={() => setQuery("")} /> : null}
              </div>
            ) : (
              shown.map((entry, index) => {
                const isHere = here(entry.id);
                const picked = entry.id === destId;
                return (
                  <button
                    key={entry.id}
                    type="button"
                    role="option"
                    aria-selected={picked}
                    aria-disabled={isHere || undefined}
                    data-tip={isHere ? "The documents are in this project now" : undefined}
                    onClick={() => { if (!isHere) setDestId(entry.id); }}
                    className={`block w-full truncate border-l-2 px-3 py-[9px] text-left text-[13px] leading-[normal] pointer-coarse:min-h-11 phone:min-h-11 phone:text-[14px] ${
                      index ? "border-t border-t-[var(--rule)]" : ""
                    } ${picked ? "border-l-[var(--accent)] bg-[var(--bg-elev-3)]" : "border-l-transparent"} ${
                      isHere ? "text-[var(--disabled-ink)]" : "text-[var(--ink)]"
                    }`}
                  >
                    {entry.name}{isHere ? " (it is here now)" : ""}
                  </button>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );

  const buttons = (
    <>
      <button type="button" className={buttonClass("ghost")} disabled={busy} onClick={onClose}>Cancel</button>
      <button
        type="button"
        data-testid="move-to-project-confirm"
        className={buttonClass("primary")}
        disabled={!canConfirm}
        aria-busy={busy || undefined}
        onClick={() => void confirm()}
      >
        <BusyLabel busy={busy} doing={mode === "move" ? "Moving…" : "Copying…"}>{mode === "move" ? "Move here" : "Copy here"}</BusyLabel>
      </button>
    </>
  );

  if (phone) {
    return (
      <PhoneSheet
        open
        onClose={closeUnlessBusy}
        label="Move or copy to a project"
        title={title}
        subtitle="Move or copy to a project"
        testId="move-to-project-dialog"
        tall
        footer={buttons}
      >
        {body}
      </PhoneSheet>
    );
  }

  // Rendered inside Home (not portalled) so it keeps Home's palette vars.
  return (
    <div
      className={`${DIALOG_SCRIM} z-[210]`}
      {...dialogLeavingProps(closing)}
      onPointerDown={(event) => {
        if (event.target === event.currentTarget && !busy) onClose();
      }}
    >
      <div
        ref={cardRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="move-to-project-title"
        data-testid="move-to-project-dialog"
        onKeyDown={(event) => {
          if (event.key === "Escape" && !busy) {
            event.stopPropagation();
            onClose();
            return;
          }
          trapFocus(event);
        }}
        className={`${DIALOG_CARD} max-w-[420px]`}
      >
        <div className="flex items-start justify-between gap-3 border-b border-[var(--rule)] px-[18px] pb-[14px] pt-4">
          <div className="min-w-0 leading-[normal]">
            <p className="text-[11px] font-semibold text-[var(--ink-muted)]">Move or copy</p>
            <h2 id="move-to-project-title" className="mt-1 text-[17px] font-bold tracking-[-0.015em] [overflow-wrap:anywhere]">{title}</h2>
          </div>
          <DialogCloseButton onClick={onClose} disabled={busy} />
        </div>
        <div className="px-[18px] py-4">{body}</div>
        <div className={DIALOG_FOOT}>{buttons}</div>
      </div>
    </div>
  );
}

/** The list the dialog read last, shown while it reads again. */
let lastProjects: ProjectList | null = null;

/** The most pages read for one list: 40 pages of 50 projects. */
const MAX_PAGES = 40;

/**
 * Every project this person is in, read page by page (the route sends 50 at
 * a time), so a project past the first page can still be picked.
 */
export async function loadAllProjects(): Promise<ProjectList> {
  const projects: ProjectList["projects"] = [];
  let offset: number | null = 0;
  for (let page = 0; offset !== null && page < MAX_PAGES; page += 1) {
    const response = await fetch(`/api/suite/projects?offset=${offset}`, { cache: "no-store" });
    if (!response.ok) throw Object.assign(new Error(), { status: response.status });
    const list = (await response.json()) as ProjectList;
    projects.push(...(list.projects ?? []));
    offset = typeof list.nextOffset === "number" && list.nextOffset > offset ? list.nextOffset : null;
  }
  const seen = new Set<string>();
  lastProjects = {
    projects: projects.filter(({ id }) => (seen.has(id) ? false : (seen.add(id), true))),
    previousOffset: null,
    nextOffset: null,
  };
  return lastProjects;
}
