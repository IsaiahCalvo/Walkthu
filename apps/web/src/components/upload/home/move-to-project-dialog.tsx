"use client";

import { useEffect, useRef, useState } from "react";
import { DialogCloseButton } from "@/components/dialog-close-button";
import {
  DIALOG_BODY,
  DIALOG_CARD,
  DIALOG_FOOT,
  DIALOG_HEAD,
  DIALOG_INPUT,
  DIALOG_LABEL,
  DIALOG_SCRIM,
  DIALOG_SUB,
  DIALOG_TITLE,
  buttonClass,
} from "@/components/dialog-look";
import { useBackLayer } from "@/lib/back-layer";
import { useDialogFocus } from "@/lib/dialog-focus";
import { isLooseSurveyDocuments, type ProjectEntry, type ProjectList } from "@/lib/suite/project-types";
import { Segment } from "./settings-controls-primitives";

export type ProjectChangeMode = "move" | "copy";

/** The projects a document can go into: real ones this person edits. */
export function destinationProjects(list: ProjectList | null): ProjectEntry[] {
  return (list?.projects ?? []).filter((entry) => entry.role !== "viewer" && !isLooseSurveyDocuments(entry.id));
}

/**
 * Move or copy documents into a project, Survey's MoveCopyModal (KAL-932):
 * Move and Copy as one switch, the project list under a search, and the
 * project a document is in now greyed out for Move. Move takes it out of
 * the project it was in; Copy makes a duplicate in the picked project and
 * leaves the original where it is.
 */
export function MoveToProjectDialog({
  count,
  itemName = "",
  initialMode,
  currentProjectId = null,
  onConfirm,
  onClose,
  loadProjects = loadAllProjects,
}: {
  count: number;
  /** With one document, its name is the title. */
  itemName?: string;
  initialMode: ProjectChangeMode;
  /** The one project every document is in now and nowhere else: moving
   * them there changes nothing, so it is greyed out for Move. */
  currentProjectId?: string | null;
  onConfirm: (project: ProjectEntry, mode: ProjectChangeMode) => Promise<void>;
  onClose: () => void;
  loadProjects?: () => Promise<ProjectList>;
}) {
  const [mode, setMode] = useState<ProjectChangeMode>(initialMode);
  const [projects, setProjects] = useState<ProjectEntry[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [query, setQuery] = useState("");
  const [destId, setDestId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Back closes it, as its cross does (not while it is working).
  const busyRef = useRef(busy);
  useEffect(() => {
    busyRef.current = busy;
  }, [busy]);
  useBackLayer(true, () => {
    if (!busyRef.current) onClose();
  });
  const [error, setError] = useState("");
  const cardRef = useRef<HTMLDivElement>(null);
  const trapFocus = useDialogFocus(cardRef);

  useEffect(() => {
    let live = true;
    loadProjects().then(
      (list) => { if (live) { setProjects(destinationProjects(list)); setLoadFailed(false); } },
      () => { if (live) setLoadFailed(true); },
    );
    return () => { live = false; };
  }, [loadProjects, attempt]);

  const needle = query.trim().toLowerCase();
  const shown = projects?.filter((entry) => !needle || entry.name.toLowerCase().includes(needle)) ?? [];
  const destination = projects?.find((entry) => entry.id === destId) ?? null;
  const here = (id: string) => mode === "move" && currentProjectId !== null && id === currentProjectId;
  const canConfirm = destination !== null && !here(destination.id) && !busy;
  const title = count === 1 && itemName ? itemName : `${count} document${count === 1 ? "" : "s"}`;


  async function confirm() {
    if (!destination || !canConfirm) return;
    setBusy(true);
    setError("");
    try {
      await onConfirm(destination, mode);
      onClose();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : `Could not ${mode} the documents.`);
      setBusy(false);
    }
  }

  // Rendered inside Home (not portalled) so it keeps Home's palette vars.
  return (
    <div
      className={`${DIALOG_SCRIM} z-[210]`}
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
        <div className={DIALOG_HEAD}>
          <div className="min-w-0">
            <p className={DIALOG_LABEL}>Move or copy to a project</p>
            <h2 id="move-to-project-title" className={`${DIALOG_TITLE} mt-1 [overflow-wrap:anywhere]`}>{title}</h2>
          </div>
          <DialogCloseButton onClick={onClose} disabled={busy} />
        </div>
        <div className={`${DIALOG_BODY} flex flex-col gap-3`}>
          <Segment<ProjectChangeMode>
            value={mode}
            onChange={setMode}
            options={[{ id: "move", label: "Move" }, { id: "copy", label: "Copy" }]}
          />
          <p className={`${DIALOG_SUB} mt-0`}>
            {mode === "move"
              ? "Moves the documents into the project you pick."
              : "Puts a copy of each document in the project you pick; the originals stay where they are."}
          </p>
          <input
            type="search"
            aria-label="Search projects"
            placeholder="Search projects"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            className={DIALOG_INPUT}
          />
          <div
            role="listbox"
            aria-label="Destination project"
            className="max-h-[220px] overflow-y-auto rounded-[6px] border border-[var(--rule)]"
          >
            {loadFailed ? (
              <div role="alert" className="flex items-center gap-2 p-3 text-[12px] text-[var(--ink-muted)]">
                Could not load projects.
                <button type="button" className={buttonClass("ghost", "xs")} onClick={() => setAttempt((n) => n + 1)}>Try again</button>
              </div>
            ) : projects === null ? (
              <p role="status" className="p-3 text-[12px] text-[var(--ink-muted)]">Loading projects…</p>
            ) : shown.length === 0 ? (
              <p className="p-3 text-[12px] text-[var(--ink-muted)]">
                {projects.length === 0 ? "No projects you can add documents to." : "No projects match."}
              </p>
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
                    className={`block min-h-9 w-full truncate border-l-2 px-3 py-2 text-left text-[13px] pointer-coarse:min-h-11 phone:min-h-11 ${
                      index ? "border-t border-t-[var(--rule)]" : ""
                    } ${picked ? "border-l-[var(--accent)] bg-[var(--bg-elev-3)]" : "border-l-transparent"} ${
                      isHere ? "text-[var(--disabled-ink)]" : "text-[var(--ink)]"
                    }`}
                  >
                    {entry.name}{isHere ? " (in it now)" : ""}
                  </button>
                );
              })
            )}
          </div>
          {error ? <p role="alert" className="text-[12px] text-[var(--danger-text)]">{error}</p> : null}
        </div>
        <div className={DIALOG_FOOT}>
          <button type="button" className={buttonClass("ghost")} disabled={busy} onClick={onClose}>Cancel</button>
          <button
            type="button"
            data-testid="move-to-project-confirm"
            className={buttonClass("primary")}
            disabled={!canConfirm}
            aria-busy={busy || undefined}
            onClick={() => void confirm()}
          >
            {busy ? (mode === "move" ? "Moving…" : "Copying…") : mode === "move" ? "Move here" : "Copy here"}
          </button>
        </div>
      </div>
    </div>
  );
}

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
    if (!response.ok) throw new Error("Could not load projects.");
    const list = (await response.json()) as ProjectList;
    projects.push(...(list.projects ?? []));
    offset = typeof list.nextOffset === "number" && list.nextOffset > offset ? list.nextOffset : null;
  }
  const seen = new Set<string>();
  return {
    projects: projects.filter(({ id }) => (seen.has(id) ? false : (seen.add(id), true))),
    previousOffset: null,
    nextOffset: null,
  };
}
