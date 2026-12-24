"use client";

import { useSyncExternalStore } from "react";
import type { PersistedImportedPdfAnnotationEdit } from "@/lib/imported-pdf-annotation-edit-contract";
import type { AnnotationRecord } from "@/lib/walkthroughs";
import type { PageSizePt } from "../stroke-layer/measure-tool";

/**
 * Hands the stroke layer's live annotations to the Markups panel in the
 * rail. The two sit in different branches of the viewer, and the stroke
 * layer only loads a sheet's marks when the sheet renders, so the panel also
 * asks it (through the registered loader) to load every sheet once.
 */
export type MarkupsLoadStatus = "idle" | "loading" | "ready" | "error";

export type MarkupsSnapshot = {
  annotationsByPage: Record<string, AnnotationRecord[]>;
  selectedIds: ReadonlySet<string>;
  status: MarkupsLoadStatus;
  /** pageKey → paper size in PDF points, for sheets that have rendered. */
  pageSizes: ReadonlyMap<string, PageSizePt>;
  /** pageKey → the saved changes to the PDF's own marks, for pages that have any. */
  pdfEdits: PdfEditsByPage;
};

export type PdfEditsByPage = ReadonlyMap<string, readonly PersistedImportedPdfAnnotationEdit[]>;

const EMPTY_SELECTION: ReadonlySet<string> = new Set();
const NO_PDF_EDITS: PdfEditsByPage = new Map();

type Entry = {
  snapshot: MarkupsSnapshot;
  loader: (() => Promise<void>) | null;
  /** The panel asked before the stroke layer registered its loader. */
  wanted: boolean;
};

const entries = new Map<string, Entry>();
const listeners = new Set<() => void>();
let pageSizes: ReadonlyMap<string, PageSizePt> = new Map();

function emit() {
  for (const listener of listeners) listener();
}

function entryFor(walkthroughId: string): Entry {
  let entry = entries.get(walkthroughId);
  if (!entry) {
    entry = {
      snapshot: { annotationsByPage: {}, selectedIds: EMPTY_SELECTION, status: "idle", pageSizes, pdfEdits: NO_PDF_EDITS },
      loader: null,
      wanted: false,
    };
    entries.set(walkthroughId, entry);
  }
  return entry;
}

function update(walkthroughId: string, patch: Partial<MarkupsSnapshot>) {
  const entry = entryFor(walkthroughId);
  entry.snapshot = { ...entry.snapshot, ...patch };
  emit();
}

export function publishMarkups(
  walkthroughId: string,
  annotationsByPage: Record<string, AnnotationRecord[]>,
  selectedIds: ReadonlySet<string>,
) {
  const current = entryFor(walkthroughId).snapshot;
  if (current.annotationsByPage === annotationsByPage && current.selectedIds === selectedIds) return;
  update(walkthroughId, { annotationsByPage, selectedIds });
}

/** The edits' own provider says what has been changed on each page. */
export function publishPdfEdits(walkthroughId: string, pdfEdits: PdfEditsByPage) {
  if (!pdfEdits.size && !entryFor(walkthroughId).snapshot.pdfEdits.size) return;
  update(walkthroughId, { pdfEdits });
}

export function setMarkupPageSize(pageKey: string, size: PageSizePt | null) {
  const current = pageSizes.get(pageKey);
  if (size === null ? !current : current?.width === size.width && current?.height === size.height) return;
  const next = new Map(pageSizes);
  if (size) next.set(pageKey, size);
  else next.delete(pageKey);
  pageSizes = next;
  for (const entry of entries.values()) entry.snapshot = { ...entry.snapshot, pageSizes };
  emit();
}

/** A rendered sheet's paper size in PDF points, or undefined. */
export function getMarkupPageSize(pageKey: string): PageSizePt | undefined {
  return pageSizes.get(pageKey);
}

/** The stroke layer registers how to load every sheet's marks. */
export function registerMarkupsLoader(walkthroughId: string, loader: () => Promise<void>) {
  const entry = entryFor(walkthroughId);
  entry.loader = loader;
  if (entry.wanted) requestAllMarkups(walkthroughId);
  return () => {
    if (entry.loader === loader) entry.loader = null;
  };
}

/** Load every sheet's marks once; later calls reuse the result. */
export function requestAllMarkups(walkthroughId: string) {
  const entry = entryFor(walkthroughId);
  const { status } = entry.snapshot;
  if (status === "loading" || status === "ready") return;
  if (!entry.loader) {
    entry.wanted = true;
    return;
  }
  entry.wanted = false;
  update(walkthroughId, { status: "loading" });
  entry.loader().then(
    () => update(walkthroughId, { status: "ready" }),
    () => update(walkthroughId, { status: "error" }),
  );
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** What the stroke layer has published for a walk now. */
export const readMarkups = (walkthroughId: string): MarkupsSnapshot => entryFor(walkthroughId).snapshot;

export function useMarkupsSnapshot(walkthroughId: string): MarkupsSnapshot {
  return useSyncExternalStore(
    subscribe,
    () => entryFor(walkthroughId).snapshot,
    () => entryFor(walkthroughId).snapshot,
  );
}

/** Tests only. */
export function resetMarkupsStore() {
  entries.clear();
  pageSizes = new Map();
  emit();
}
