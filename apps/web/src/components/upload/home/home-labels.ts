"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import { createClient } from "@/utils/supabase/client";
import type { Walkthrough } from "./home-types";

/**
 * Home's labels (KAL-907 round 4), Survey's exactly (homeLibrary.js): your
 * own words on a document, kept per person (walkthrough_labels), shown as
 * row chips, listed under Documents with counts, searched by the search box
 * and picked in Filter.
 */
export const LABEL_MAX_LENGTH = 40;

const byName = (a: string, b: string) => a.localeCompare(b, undefined, { sensitivity: "base", numeric: true });

/** Survey's label field: "Separate labels with commas". Spaces round each
 * go; empty pieces and repeats (any case) go; a label longer than 40 letters
 * is cut. Case is kept as typed. */
export function parseLabelInput(text: string): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const piece of String(text || "").split(",")) {
    const label = piece.replace(/\s+/g, " ").trim().slice(0, LABEL_MAX_LENGTH).trim();
    if (!label) continue;
    const key = label.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(label);
  }
  return out;
}

/** What the label field holds while typing: a label stops at 40 letters there
 * and then, so nothing is cut after Enter (Survey's limitTagInput). */
export function limitLabelInput(text: string): string {
  return text
    .split(",")
    .map((piece) => piece.slice(0, piece.length - piece.trimStart().length + LABEL_MAX_LENGTH))
    .join(",");
}

export type LabelsByDoc = ReadonlyMap<string, readonly string[]>;

/** The same empty list each time, so a row with no labels isn't drawn anew. */
const NO_LABELS: readonly string[] = [];

/** Each label once with how many of these documents carry it, a to z: the
 * Labels list under Documents. */
export function labelCounts(labelsByDoc: LabelsByDoc, docIds: Iterable<string>): Array<{ label: string; count: number }> {
  const counts = new Map<string, number>();
  const names = new Map<string, string>();
  for (const id of docIds) {
    for (const label of labelsByDoc.get(id) ?? []) {
      const key = label.toLowerCase();
      counts.set(key, (counts.get(key) ?? 0) + 1);
      if (!names.has(key)) names.set(key, label);
    }
  }
  return [...counts.keys()]
    .map((key) => ({ label: names.get(key) as string, count: counts.get(key) as number }))
    .sort((a, b) => byName(a.label, b.label));
}

/** Every label you have used, a to z: the popover's toggle chips. */
export function allLabels(labelsByDoc: LabelsByDoc): string[] {
  return labelCounts(labelsByDoc, labelsByDoc.keys()).map((row) => row.label);
}

export function hasLabel(labels: readonly string[] | undefined, label: string): boolean {
  const key = String(label || "").toLowerCase();
  return (labels ?? []).some((item) => item.toLowerCase() === key);
}

function sorted(list: readonly string[]): string[] {
  return [...list].sort(byName);
}

export type HomeLabels = {
  /** Each document's labels, a to z. */
  byDoc: LabelsByDoc;
  of: (id: string) => readonly string[];
  add: (ids: readonly string[], labels: readonly string[]) => void;
  remove: (ids: readonly string[], label: string) => void;
};

const NOT_READY = "Labels aren’t available yet. Try again later.";

/**
 * The labels Home shows and edits: what the server sent with each document,
 * with this visit's changes laid over it. A change shows at once and is
 * written in the background; if the write fails (the table isn't there yet,
 * or the walkthrough can't be opened) it is taken back and `onError` says so.
 */
export function useHomeLabels(
  walkthroughs: readonly Walkthrough[],
  onError?: (message: string) => void,
): HomeLabels {
  // Per document: the list this visit last set, over the server's.
  const [edits, setEdits] = useState<ReadonlyMap<string, readonly string[]>>(() => new Map());
  const byDoc = useMemo(() => {
    const map = new Map<string, readonly string[]>();
    for (const w of walkthroughs) {
      const list = edits.get(w.id) ?? w.labels ?? [];
      if (list.length) map.set(w.id, list);
    }
    for (const [id, list] of edits) {
      if (!map.has(id) && list.length) map.set(id, list);
    }
    return map;
  }, [walkthroughs, edits]);
  const byDocRef = useRef(byDoc);
  byDocRef.current = byDoc;
  const errorRef = useRef(onError);
  errorRef.current = onError;

  const setLists = useCallback((lists: ReadonlyMap<string, readonly string[]>) => {
    setEdits((current) => {
      const next = new Map(current);
      for (const [id, list] of lists) next.set(id, list);
      return next;
    });
  }, []);

  const add = useCallback((ids: readonly string[], labels: readonly string[]) => {
    const before = new Map<string, readonly string[]>();
    const after = new Map<string, readonly string[]>();
    const rows: Array<{ walkthrough_id: string; label: string }> = [];
    for (const id of ids) {
      const current = byDocRef.current.get(id) ?? [];
      const fresh = labels.filter((label) => !hasLabel(current, label));
      if (!fresh.length) continue;
      before.set(id, current);
      after.set(id, sorted([...current, ...fresh]));
      for (const label of fresh) rows.push({ walkthrough_id: id, label });
    }
    if (!rows.length) return;
    setLists(after);
    void Promise.resolve()
      .then(() => createClient().from("walkthrough_labels").upsert(rows, { onConflict: "user_id,walkthrough_id,label", ignoreDuplicates: true }))
      .then((result) => {
        if (result?.error) throw result.error;
      })
      .catch(() => {
        setLists(before);
        errorRef.current?.(NOT_READY);
      });
  }, [setLists]);

  const remove = useCallback((ids: readonly string[], label: string) => {
    const before = new Map<string, readonly string[]>();
    const after = new Map<string, readonly string[]>();
    const exact: Array<{ id: string; label: string }> = [];
    for (const id of ids) {
      const current = byDocRef.current.get(id) ?? [];
      const match = current.find((item) => item.toLowerCase() === label.toLowerCase());
      if (!match) continue;
      before.set(id, current);
      after.set(id, current.filter((item) => item !== match));
      exact.push({ id, label: match });
    }
    if (!exact.length) return;
    setLists(after);
    void Promise.all(exact.map(({ id, label: name }) =>
      Promise.resolve()
        .then(() => createClient().from("walkthrough_labels").delete().eq("walkthrough_id", id).eq("label", name))
        .then((result) => {
          if (result?.error) throw result.error;
        })))
      .catch(() => {
        setLists(before);
        errorRef.current?.(NOT_READY);
      });
  }, [setLists]);

  const of = useCallback((id: string) => byDoc.get(id) ?? NO_LABELS, [byDoc]);
  return useMemo(() => ({ byDoc, of, add, remove }), [byDoc, of, add, remove]);
}
