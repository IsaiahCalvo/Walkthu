"use client";

import { useSyncExternalStore, type DragEvent } from "react";
import type { ProjectEntry } from "@/lib/suite/project-types";
import { destinationProjects, loadAllProjects } from "./move-to-project-dialog";

/**
 * Dragging documents onto a project (KAL-932), as Survey's Documents list
 * does (DocumentsLedger, HubShell's ProjectDropList): a desktop row, or every
 * picked row when the drag starts on one of them, is dragged to a project
 * that the side menu lists under Projects while the drag is on.
 *
 * The list (HomeIndex) and the side menu (home-sidebar.tsx) sit apart, so
 * they meet here: the list starts a drag and says what a drop does; the
 * menu reads whether a drag is on and hands it the project it lands on.
 */
export const DOCUMENT_DRAG_TYPE = "application/x-walkthru-document-ids";

export type DocumentDrag = {
  ids: string[];
  /** Moves the dragged documents into the project they were dropped on. */
  drop: (project: ProjectEntry) => void;
};

/** What a list row needs to be dragged (left out: it can't be). */
export type RowDrag = {
  /** One of the dragged rows: it dims while the others' copy travels. */
  dragging: boolean;
  onDragStart: (event: DragEvent<HTMLElement>) => void;
  onDragEnd: () => void;
};

let current: DocumentDrag | null = null;
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

export const documentDrag = {
  get: () => current,
  start(drag: DocumentDrag) {
    current = drag;
    emit();
  },
  end() {
    if (!current) return;
    current = null;
    emit();
  },
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
};

/** The drag on now, or null. */
export function useDocumentDrag(): DocumentDrag | null {
  return useSyncExternalStore(documentDrag.subscribe, documentDrag.get, () => null);
}

/** True when what is being dragged is Home's documents (not a file). */
export function isDocumentDrag(dataTransfer: DataTransfer | null | undefined): boolean {
  const types = dataTransfer?.types;
  if (!types) return false;
  return Array.from(types).includes(DOCUMENT_DRAG_TYPE);
}

/** The ids a drop carries (none when it is not Home's own drag). */
export function readDocumentDragIds(dataTransfer: DataTransfer | null | undefined): string[] {
  try {
    const ids = JSON.parse(dataTransfer?.getData(DOCUMENT_DRAG_TYPE) || "[]");
    return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === "string" && id.length > 0) : [];
  } catch {
    return [];
  }
}

/** Words on the dragged copy: the name, or how many. */
export function dragLabel(names: readonly string[]): string {
  if (names.length === 1) return names[0] || "Document";
  return `${names.length} documents`;
}

/**
 * The copy that travels under the pointer: the lift look (SUITE-RULES Drag
 * and drop, globals.css --drag-lift-*), one solid fill, a soft shadow and
 * 6px corners, with the name or the count. It is drawn once for the drag
 * image and taken off the page at once.
 */
export function makeDragImage(names: readonly string[]): HTMLElement | null {
  if (typeof document === "undefined") return null;
  const ghost = document.createElement("div");
  ghost.setAttribute("data-document-drag-image", "");
  Object.assign(ghost.style, {
    position: "fixed",
    top: "-1000px",
    left: "-1000px",
    maxWidth: "260px",
    padding: "8px 12px",
    background: "var(--drag-lift-bg, var(--bg-elev-3))",
    boxShadow: "var(--drag-lift-shadow)",
    borderRadius: "var(--drag-lift-radius, 6px)",
    color: "var(--ink)",
    font: "600 13px/1.4 var(--font-sans, inherit)",
    whiteSpace: "nowrap",
    overflow: "hidden",
    textOverflow: "ellipsis",
    pointerEvents: "none",
  });
  ghost.textContent = dragLabel(names);
  document.body.appendChild(ghost);
  return ghost;
}


// The projects a drag can land in. Read again at the start of every drag
// (KAL-931 D8); the last answer shows meanwhile, and is forgotten when Home
// changes a project, so a deleted one is never offered from memory.
let dropCache: ProjectEntry[] | null = null;
let dropRead: Promise<ProjectEntry[]> | null = null;
let dropGeneration = 0;

export function cachedDropProjects(): ProjectEntry[] | null {
  return dropCache;
}

/** One read at a time; the answer becomes the cached list. */
export function readDropProjects(load: () => ReturnType<typeof loadAllProjects> = loadAllProjects): Promise<ProjectEntry[]> {
  if (dropRead) return dropRead;
  const generation = dropGeneration;
  const read = load().then(destinationProjects).then((list) => {
    if (generation === dropGeneration) dropCache = list;
    return list;
  }).finally(() => {
    if (dropRead === read) dropRead = null;
  });
  dropRead = read;
  return read;
}

/** Home changed a project (deleted, restored, renamed, made): forget the list. */
export function forgetDropProjects() {
  dropGeneration += 1;
  dropCache = null;
  dropRead = null;
}
