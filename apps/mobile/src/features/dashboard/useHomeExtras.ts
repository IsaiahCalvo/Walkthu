import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { hasLabel, sortedLabels, type HomeExtras } from "./homeLibrary";
import { deleteLabel, loadHomeExtras, markWalkthroughOpened, writeLabels } from "./homeExtras";

const NOT_READY = "Labels aren’t available yet. Try again later.";

type Saved = { labels: Record<string, readonly string[]>; openedAt: Record<string, string> };

/** This person's labels and opens from the last visit, so a card doesn't
 * grow a label row (and push the cards under it down) as Home opens. */
const memory = new Map<string, HomeExtras>();
const savedKey = (userId: string) => "walkthru.homeExtras." + userId;

function fromSaved(raw: string | null): Pick<HomeExtras, "labels" | "openedAt"> | null {
  try {
    const parsed = JSON.parse(raw ?? "null") as Saved | null;
    if (!parsed || typeof parsed !== "object") return null;
    const labels = new Map<string, string[]>();
    for (const [id, list] of Object.entries(parsed.labels ?? {})) {
      if (Array.isArray(list)) labels.set(id, list.filter((label): label is string => typeof label === "string"));
    }
    const openedAt = new Map<string, string>();
    for (const [id, at] of Object.entries(parsed.openedAt ?? {})) if (typeof at === "string") openedAt.set(id, at);
    return { labels, openedAt };
  } catch {
    return null;
  }
}

function toSaved(extras: HomeExtras): string {
  return JSON.stringify({
    labels: Object.fromEntries(extras.labels),
    openedAt: Object.fromEntries(extras.openedAt),
  } satisfies Saved);
}

const EMPTY: HomeExtras = {
  labels: new Map(), openedAt: new Map(), createdAt: new Map(), projects: new Map(), pages: new Map(), sizes: new Map(),
};

export type HomeExtrasApi = {
  extras: HomeExtras;
  addLabels: (ids: readonly string[], labels: readonly string[]) => void;
  removeLabel: (ids: readonly string[], label: string) => void;
  /** Marks a document opened now (Last opened), on the server and here. */
  noteOpened: (id: string) => void;
};

/**
 * Home's extras for these documents: what was read last time at once, then
 * a fresh read whenever the list (`reloadKey`) changes. A label change shows
 * at once and is written in the background; if the write fails (the table
 * isn't there yet, or the document can't be opened) it is taken back and
 * `onError` says so, as the web's useHomeLabels does.
 */
export function useHomeExtras(
  userId: string,
  ids: readonly string[],
  reloadKey: unknown,
  onError?: (message: string) => void,
): HomeExtrasApi {
  const [base, setBase] = useState<HomeExtras>(() => memory.get(userId) ?? EMPTY);
  // Per document, the list this visit last set, over what was read.
  const [edits, setEdits] = useState<ReadonlyMap<string, readonly string[]>>(() => new Map());
  const [opened, setOpened] = useState<ReadonlyMap<string, string>>(() => new Map());
  const idsKey = useMemo(() => [...ids].sort().join(","), [ids]);
  const idsRef = useRef(ids);
  idsRef.current = ids;
  const errorRef = useRef(onError);
  errorRef.current = onError;

  useEffect(() => {
    if (memory.has(userId)) return;
    let live = true;
    void AsyncStorage.getItem(savedKey(userId)).then((raw) => {
      const saved = fromSaved(raw);
      if (live && saved && !memory.has(userId)) setBase((current) => ({ ...current, ...saved }));
    }).catch(() => {});
    return () => { live = false; };
  }, [userId]);

  useEffect(() => {
    let live = true;
    const list = idsRef.current;
    if (!list.length) return;
    void loadHomeExtras(list).then((fresh) => {
      if (!live) return;
      memory.set(userId, fresh);
      setBase(fresh);
      void AsyncStorage.setItem(savedKey(userId), toSaved(fresh)).catch(() => {});
    }).catch(() => {});
    return () => { live = false; };
  }, [userId, idsKey, reloadKey]);

  const extras = useMemo<HomeExtras>(() => {
    if (!edits.size && !opened.size) return base;
    const labels = new Map(base.labels);
    for (const [id, list] of edits) {
      if (list.length) labels.set(id, list);
      else labels.delete(id);
    }
    const openedAt = new Map(base.openedAt);
    for (const [id, at] of opened) openedAt.set(id, at);
    return { ...base, labels, openedAt };
  }, [base, edits, opened]);
  const labelsRef = useRef(extras.labels);
  labelsRef.current = extras.labels;

  const setLists = useCallback((lists: ReadonlyMap<string, readonly string[]>) => {
    setEdits((current) => {
      const next = new Map(current);
      for (const [id, list] of lists) next.set(id, list);
      return next;
    });
  }, []);

  const addLabels = useCallback((ids: readonly string[], labels: readonly string[]) => {
    const before = new Map<string, readonly string[]>();
    const after = new Map<string, readonly string[]>();
    const rows: Array<{ walkthrough_id: string; label: string }> = [];
    for (const id of ids) {
      const current = labelsRef.current.get(id) ?? [];
      const fresh = labels.filter((label) => !hasLabel(current, label));
      if (!fresh.length) continue;
      before.set(id, current);
      after.set(id, sortedLabels([...current, ...fresh]));
      for (const label of fresh) rows.push({ walkthrough_id: id, label });
    }
    if (!rows.length) return;
    setLists(after);
    void writeLabels(rows).catch(() => {
      setLists(before);
      errorRef.current?.(NOT_READY);
    });
  }, [setLists]);

  const removeLabel = useCallback((ids: readonly string[], label: string) => {
    const before = new Map<string, readonly string[]>();
    const after = new Map<string, readonly string[]>();
    const exact: Array<{ id: string; label: string }> = [];
    for (const id of ids) {
      const current = labelsRef.current.get(id) ?? [];
      const match = current.find((item) => item.toLowerCase() === label.toLowerCase());
      if (!match) continue;
      before.set(id, current);
      after.set(id, current.filter((item) => item !== match));
      exact.push({ id, label: match });
    }
    if (!exact.length) return;
    setLists(after);
    void Promise.all(exact.map(({ id, label: name }) => deleteLabel(id, name))).catch(() => {
      setLists(before);
      errorRef.current?.(NOT_READY);
    });
  }, [setLists]);

  const noteOpened = useCallback((id: string) => {
    setOpened((current) => new Map(current).set(id, new Date().toISOString()));
    void markWalkthroughOpened(id).then((at) => {
      if (at) setOpened((current) => new Map(current).set(id, at));
    });
  }, []);

  return useMemo(() => ({ extras, addLabels, removeLabel, noteOpened }), [extras, addLabels, removeLabel, noteOpened]);
}
