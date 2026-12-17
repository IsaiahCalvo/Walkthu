import { textHighlightStroke, rectFromQuad, type TextMarkup } from "../../../../web/src/lib/text-markup";
import { paintFor, paintStroke, type ToolPaints } from "./toolPaint";
import { measurementStroke, type MeasureKind } from "./pageMeasure";
import type { MeasureScale } from "../../../../web/src/lib/measure/measure-scale";
import { validVertices } from "./vertexPath";
import { useEffect, useMemo, useRef, useState } from "react";
import { createUuid } from "@/lib/ids";
import { supabase } from "@/lib/supabase";
import { listCachedWalkthroughs, listPlanMarks, storePlanMarks } from "@/storage/localDatabase";
import { syncOutbox } from "@/sync/syncQueue";
import { eraserHitTest, makeStroke, type DrawTool, type EraserRadius, type MarkPoint, type MarkStroke, type PlanMark } from "./marks";
import { batchEligible } from "./markBatch";
import { duplicateStroke, duplicateStrokes, editablePlanMark, pickPlanMark, sameStroke, updatablePlanMark, updatedPlanMark } from "./markSelection";

import { createMarkWriteQueue } from "./markWriteQueue";

type Change = { ids: string[]; deleted: boolean } | { id: string; before: MarkStroke; after: MarkStroke };
const stale = "This mark changed or is no longer editable. Select it again.";
type History = { undo: Change[]; redo: Change[] };
const emptyHistory: History = { undo: [], redo: [] };
/** One page's step in the floor's order of changes: Undo and Redo act on the newest, whichever page it is on. */
type Step = { key: string; floorId: string | null; pageIndex: number };
type Order = { undo: Step[]; redo: Step[] };

function sheetKey(floorId: string | null, pageIndex: number) {
  return JSON.stringify([floorId, pageIndex]);
}

export function usePlanMarks(userId: string, walkthroughId: string, floorId: string | null, pageIndex: number,
  fail: (error: unknown) => void, ownerId?: string, paints?: ToolPaints) {
  // Accepted writes may outlive the screen. Keep their working set separate
  // from the next account or walkthrough, even while SQLite is still busy.
  const cache = useMemo(() => ({
    marks: [] as PlanMark[],
    histories: new Map<string, History>(),
    // Survey's history covers the whole document: each page keeps its own
    // steps, and this keeps the order they were made in across the floor.
    order: { undo: [], redo: [] } as Order,
    needsReload: false,
    latestWrite: Promise.resolve(),
  }), [userId, walkthroughId, ownerId]);
  const [snapshot, setSnapshot] = useState({ cache, marks: cache.marks });
  const marks = snapshot.cache === cache ? snapshot.marks : [];
  const [draft, setDraft] = useState<MarkPoint[] | null>(null);
  const draftPageWidth = useRef(0);
  const scope = useMemo(() => ({ cache, floorId, pageIndex }), [cache, floorId, pageIndex]);
  const activeScope = useRef<typeof scope | null>(scope);
  activeScope.current = scope;
  const [queue] = useState(() => createMarkWriteQueue());
  // A fresh scope rejects gestures from a prior visit, but a return to the
  // same sheet resumes the history of its last committed write.
  const key = sheetKey(floorId, pageIndex);
  const here: Step = { key, floorId, pageIndex };
  // The floor's Undo and Redo steps, oldest first, each by the page it changes.
  const history = {
    undo: cache.order.undo.filter(step => step.floorId === floorId).map(step => step.pageIndex),
    redo: cache.order.redo.filter(step => step.floorId === floorId).map(step => step.pageIndex),
  };

  function publish(rows: PlanMark[]) {
    cache.marks = rows;
    if (activeScope.current?.cache === cache) setSnapshot({ cache, marks: rows });
  }

  async function load() {
    const rows = await listPlanMarks(userId, walkthroughId);
    if (cache.histories.size) {
      const current = new Map(rows.map((row) => [row.id, row]));
      for (const old of cache.marks) {
        const sheet = sheetKey(old.floor_id, old.page_index);
        if (!cache.histories.has(sheet)) continue;
        const row = current.get(old.id);
        // Do not replay a local action against a different revision or a
        // moved/locked record. Keep other sheets' history intact.
        if (!row || old.version !== row.version || old.floor_id !== row.floor_id ||
            old.page_index !== row.page_index || old.walkthrough_id !== row.walkthrough_id ||
            Boolean(old.deleted_at) !== Boolean(row.deleted_at) || old.kind !== row.kind || !sameStroke(old.stroke, row.stroke)) {
          cache.histories.delete(sheet);
          cache.order.undo = cache.order.undo.filter(step => step.key !== sheet);
          cache.order.redo = cache.order.redo.filter(step => step.key !== sheet);
        }
      }
    }
    cache.needsReload = false;
    publish(rows);
  }

  async function refresh() {
    for (let offset = 0; ; offset += 500) {
      const { data, error } = await supabase.from("annotations")
        .select("id,walkthrough_id,floor_id,page_index,version,deleted_at,kind,stroke,updated_at")
        .eq("walkthrough_id", walkthroughId).order("id").range(offset, offset + 499);
      if (error) throw error;
      // Network waits stay outside the queue. Merge a batch and reconcile
      // history together so a queued Undo cannot see pre-sync revisions.
      await queue(async () => {
        if (activeScope.current?.cache !== cache) return;
        const versions = new Map(cache.marks.map((mark) => [mark.id, mark.version]));
        const incoming = ((data ?? []) as PlanMark[]).filter((mark) =>
          mark.walkthrough_id === walkthroughId && mark.version >= (versions.get(mark.id) ?? 0));
        if (incoming.length) {
          await storePlanMarks(userId, incoming);
          cache.needsReload = true;
        }
        await load();
      });
      if (!data || data.length < 500 || activeScope.current?.cache !== cache) break;
    }
  }

  useEffect(() => { void queue(load).catch(fail); }, [cache]);
  useEffect(() => {
    activeScope.current = scope;
    setDraft(null);
    return () => {
      activeScope.current = null;
    };
  }, [scope]);

  const onPage = (mark: PlanMark, page = pageIndex) => mark.walkthrough_id === walkthroughId && mark.floor_id === floorId && mark.page_index === page;
  const visible = marks.filter((mark) => onPage(mark) && !mark.deleted_at);

  type Edit = ({ rows: PlanMark[]; action: "create" | "delete" | "restore"; next: History }
    | { rows: [PlanMark]; action: "update"; previous: PlanMark; next: History }) & { step?: "undo" | "redo" };

  /** Keep the floor's order of changes in step with a page's committed history. */
  function record(at: Step, step?: "undo" | "redo") {
    const order = cache.order;
    if (!step) {
      // A new change ends every Redo on the floor, as in one document.
      for (const entry of order.redo) {
        if (entry.floorId !== at.floorId || entry.key === at.key) continue;
        const stacks = cache.histories.get(entry.key);
        if (stacks) cache.histories.set(entry.key, { undo: stacks.undo, redo: [] });
      }
      order.redo = order.redo.filter(entry => entry.floorId !== at.floorId);
      order.undo.push(at);
      return;
    }
    const from = order[step], to = order[step === "undo" ? "redo" : "undo"];
    for (let index = from.length - 1; index >= 0; index--) {
      if (from[index]!.key !== at.key) continue;
      from.splice(index, 1);
      break;
    }
    to.push(at);
  }

  function enqueue(buildEdit: (stacks: History, at: Step) => Edit | undefined, verify?: () => Promise<void>,
    target?: () => Step | undefined) {
    // Reject late gestures here. Once accepted, the edit belongs to this
    // page even if the user navigates away before it reaches the queue head.
    if (activeScope.current !== scope) return;
    cache.latestWrite = queue(async () => {
      // A sync batch can commit and then fail to read back. Never write an
      // undo, erase or redo against the old cache before retrying that read.
      if (verify) await verify();
      if (cache.needsReload) await load();
      const at = target ? target() : here;
      if (!at) return;
      const edit = buildEdit(cache.histories.get(at.key) ?? emptyHistory, at);
      if (!edit || !edit.rows.length) return;
      if (edit.action === "update") {
        try {
          await storePlanMarks(userId, edit.rows, edit.action, edit.previous);
        } catch (error) {
          // Another mounted screen may have saved first. Reconcile history
          // before accepting the next edit, even if this read also fails.
          cache.needsReload = true;
          await load().catch(fail);
          throw error;
        }
      } else {
        await storePlanMarks(userId, edit.rows, edit.action);
      }
      // Advance history only after SQLite commits. Each queued edit uses the
      // last committed revision and history, even if React has not rendered yet.
      cache.histories.set(at.key, edit.next);
      record(at, edit.step);
      void syncOutbox(userId, { afterWrite: true }).then((result) => {
        if (result.deadLettered) fail(new Error("Some marks couldn’t sync."));
      }).catch(fail);
      const updated = new Map(cache.marks.map((mark) => [mark.id, mark]));
      for (const mark of edit.rows) updated.set(mark.id, mark);
      publish([...updated.values()]);
    });
    return cache.latestWrite;
  }

  function save(buildEdit: (stacks: History, at: Step) => Edit | undefined, target?: () => Step | undefined) {
    void enqueue(buildEdit, undefined, target)?.catch(fail);
  }

  function changed(ids: string[], deleted: boolean, page = pageIndex) {
    const selected = new Set(ids);
    const rows = cache.marks.filter((mark) => onPage(mark, page) && selected.has(mark.id) && !mark.stroke.locked);
    if (rows.length !== selected.size) return [];
    return rows.map((mark) => ({
      ...mark, deleted_at: deleted ? new Date().toISOString() : null, version: mark.version + 1,
    }));
  }

  function pick(point: MarkPoint, width: number, height: number, zoom: number) {
    return activeScope.current === scope ? pickPlanMark(visible, point, width, height, zoom) : null;
  }

  function selectedRow(mark: PlanMark) {
    // The offline walk cache carries the owner ID, but no editor grant.
    if (!floorId || !userId || ownerId !== userId || activeScope.current !== scope ||
        !onPage(mark) || mark.deleted_at) return null;
    const row = cache.marks.find(candidate => candidate.id === mark.id);
    return row && onPage(row) && row.version === mark.version && row.kind === mark.kind &&
      sameStroke(row.stroke, mark.stroke) && editablePlanMark(row) ? row : null;
  }

  function canEdit(mark: PlanMark) {
    return !cache.needsReload && Boolean(selectedRow(mark));
  }

  function canUpdate(mark: PlanMark) {
    const row = !cache.needsReload && selectedRow(mark);
    return Boolean(row && updatablePlanMark(row));
  }

  async function update(mark: PlanMark, stroke: MarkStroke) {
    if (!userId || userId !== ownerId) throw new Error("View only here. Open this walkthrough on the web to check edit access.");
    const selected = selectedRow(mark);
    if (!selected) throw new Error(stale);
    // The gesture or style sheet can continue changing while SQLite is busy.
    // Capture an independent value before yielding to any earlier write.
    const after: MarkStroke = JSON.parse(JSON.stringify(stroke));
    await enqueue(stacks => {
      const row = selectedRow(selected);
      if (!row) throw new Error(stale);
      const next = updatedPlanMark(row, after);
      if (sameStroke(row.stroke, after)) return;
      const change = { id: row.id, before: row.stroke, after };
      return { rows: [next], action: "update", previous: row, next: { undo: [...stacks.undo, change], redo: [] } };
    });
  }

  /** The newest row of a mark on this page that may still be changed, matched by id only. */
  function latestRow(id: string) {
    if (!floorId || !userId || ownerId !== userId) return null;
    const row = cache.marks.find(candidate => candidate.id === id);
    return row && onPage(row) && !row.deleted_at && editablePlanMark(row) && updatablePlanMark(row) ? row : null;
  }

  /**
   * A strip or sheet change to the picked mark. Several can come before the
   * first lands, so each is applied inside the write queue to the newest row
   * of that mark (matched by id, not by version): one write and one Undo step
   * each, none lost and none failing because an earlier one is still saving.
   */
  async function updateLatest(mark: PlanMark, change: (row: PlanMark) => MarkStroke | null) {
    if (!userId || userId !== ownerId) throw new Error("View only here. Open this walkthrough on the web to check edit access.");
    if (activeScope.current !== scope || !latestRow(mark.id)) throw new Error(stale);
    await enqueue(stacks => {
      const row = latestRow(mark.id);
      if (!row) throw new Error(stale);
      const next = change(row);
      if (!next || sameStroke(row.stroke, next)) return;
      const after: MarkStroke = JSON.parse(JSON.stringify(next));
      const step = { id: row.id, before: row.stroke, after };
      return { rows: [updatedPlanMark(row, after)], action: "update", previous: row,
        next: { undo: [...stacks.undo, step], redo: [] } };
    });
  }

  async function editSelection(mark: PlanMark, action: "create" | "delete") {
    if (!userId || userId !== ownerId) throw new Error("View only here. Open this walkthrough on the web to check edit access.");
    if (!selectedRow(mark)) throw new Error(stale);
    await enqueue(stacks => {
      // A refresh, page change or earlier write may have invalidated the pick.
      const row = selectedRow(mark);
      if (!row) throw new Error(stale);
      const deleted = action === "delete";
      const id = deleted ? row.id : createUuid();
      const rows = deleted ? changed([id], true) : [{
        id, walkthrough_id: walkthroughId, floor_id: row.floor_id, page_index: pageIndex,
        kind: row.kind ?? "pen", version: 1, deleted_at: null,
        stroke: duplicateStroke(row.stroke, cache.marks.filter(m => onPage(m) && !m.deleted_at)),
      }];
      return { rows, action, next: { undo: [...stacks.undo, { ids: [id], deleted }], redo: [] } };
    });
  }

  async function duplicateSelection(selection: PlanMark[]) {
    const picks = [...selection];
    if (!userId || userId !== ownerId || !picks.length || new Set(picks.map(row => row.id)).size !== picks.length ||
        picks.some(mark => !selectedRow(mark) || !batchEligible(mark))) throw new Error(stale);
    await enqueue(stacks => {
      const selected = new Set(picks.map(mark => selectedRow(mark)));
      if (selected.has(null) || selected.size !== picks.length) throw new Error(stale);
      const page = cache.marks.filter(mark => onPage(mark) && !mark.deleted_at);
      const originals = page.filter(mark => selected.has(mark));
      const copies = duplicateStrokes(originals.map(row => row.stroke), page);
      const rows: PlanMark[] = originals.map((row, i) => ({
        id: createUuid(), walkthrough_id: walkthroughId, floor_id: row.floor_id, page_index: pageIndex,
        kind: row.kind ?? "pen", version: 1, deleted_at: null, stroke: copies[i]!,
      }));
      return { rows, action: "create", next: {
        undo: [...stacks.undo, { ids: rows.map(row => row.id), deleted: false }], redo: [],
      } };
    }, async () => {
      // A second screen, sync or sign-out can invalidate the picks while
      // the group waits behind a write. Make no copies if any pick changed.
      const walks = await listCachedWalkthroughs(userId);
      if (!walks.some(walk => walk.id === walkthroughId && walk.owner_id === userId && !walk.archived_at)) {
        throw new Error("This walkthrough is no longer available to edit.");
      }
      await load();
    });
  }

  function create(tool: Exclude<DrawTool, "eraser">, points: MarkPoint[], text?: string) {
    if (!floorId || !points.length || (!text?.trim() && (tool === "callout" || tool === "text"))) return;
    const stroke = paintStroke(makeStroke(tool, points, text, draftPageWidth.current), paints?.[tool]);
    if ((tool === "polygon" || tool === "polyline") && !validVertices(tool, points)) return;
    if (tool === "rectangle" || tool === "ellipse" || tool === "cloud") {
      const first = stroke.points[0]!;
      if (stroke.points.every(p => p.xPct === first.xPct) || stroke.points.every(p => p.yPct === first.yPct)) return;
    }
    const id = createUuid();
    save((stacks) => ({ rows: [{
      id, floor_id: floorId, walkthrough_id: walkthroughId, page_index: pageIndex,
      version: 1, deleted_at: null, kind: tool === "highlighter" ? "highlighter" : "pen", stroke,
    }], action: "create", next: { undo: [...stacks.undo, { ids: [id], deleted: false }], redo: [] } }));
  }

  function saveMarkup(target: number, markup: TextMarkup) {
    if (!floorId || target !== pageIndex) return;
    const paint = paintFor("highlighter", paints ?? {});
    const stroke = textHighlightStroke({ text: markup.text, rects: markup.quads.map(rectFromQuad) },
      paint.color, markup.kind, paint.opacity);
    const id = createUuid();
    return enqueue(stacks => ({ rows: [{
      id, floor_id: floorId, walkthrough_id: walkthroughId, page_index: pageIndex,
      updated_at: new Date().toISOString(), version: 1, deleted_at: null, kind: "highlighter", stroke,
    }], action: "create", next: { undo: [...stacks.undo, { ids: [id], deleted: false }], redo: [] } }));
  }

  function saveMeasurement(kind: MeasureKind, points: MarkPoint[], scale?: MeasureScale) {
    if (!floorId) return;
    const stroke = measurementStroke(kind, points, scale);
    if (!stroke) return;
    const id = createUuid();
    return enqueue(stacks => ({ rows: [{
      id, floor_id: floorId, walkthrough_id: walkthroughId, page_index: pageIndex,
      updated_at: new Date().toISOString(), version: 1, deleted_at: null, kind: "pen", stroke,
    }], action: "create", next: { undo: [...stacks.undo, { ids: [id], deleted: false }], redo: [] } }));
  }

  // Number markers as ordinary text so older clients can display, move
  // and edit them. Resolve the next number inside the serialized save, even
  // for several taps before the first SQLite write completes.
  function count(point: MarkPoint, pageWidth: number, pageHeight: number) {
    if (!floorId || !(pageWidth > 0 && pageHeight > 0)) return;
    save(stacks => {
      const next = cache.marks.reduce((n, mark) => {
        const label = mark.stroke.text;
        if (!onPage(mark) || mark.deleted_at || label?.kind !== "text" || !/^#\d{1,8}$/.test(label.value)) return n;
        return Math.max(n, Number(label.value.slice(1)) + 1);
      }, 1);
      const text = "#" + next;
      const stroke = makeStroke("text", [point], text, pageWidth);
      const size = stroke.text!.fontSizePx;
      const w = Math.min(1, (text.length * 0.8 + 0.25) * size / pageWidth);
      const h = Math.min(1, 1.4 * size / pageHeight);
      const x = Math.max(0, Math.min(point.xPct - w / 2, 1 - w));
      const y = Math.max(0, Math.min(point.yPct - h / 2, 1 - h));
      const origin = { xPct: x, yPct: y };
      stroke.points = [origin, { xPct: x + w, yPct: y }, { xPct: x + w, yPct: y + h }, { xPct: x, yPct: y + h }, origin];
      stroke.geometry = { type: "centerline", segments: [stroke.points] };
      const id = createUuid();
      return { rows: [{
        id, floor_id: floorId, walkthrough_id: walkthroughId, page_index: pageIndex,
        version: 1, deleted_at: null, kind: "pen", stroke,
      }], action: "create", next: { undo: [...stacks.undo, { ids: [id], deleted: false }], redo: [] } };
    });
  }

  function draw(tool: DrawTool, points: MarkPoint[], width: number, height: number, zoom: number, eraserRadius: EraserRadius = 12) {
    if (!points.length || activeScope.current !== scope) return;
    if (tool === "callout" || tool === "text") {
      draftPageWidth.current = width / zoom;
      setDraft(points);
    } else if (tool === "eraser") {
      save((stacks) => {
        const hits = eraserHitTest(points, width, height, zoom, eraserRadius);
        const ids = cache.marks.filter((mark) => onPage(mark) && !mark.deleted_at &&
          hits(mark.stroke)).map(({ id }) => id);
        return {
          rows: changed(ids, true), action: "delete",
          next: { undo: [...stacks.undo, { ids, deleted: true }], redo: [] },
        };
      });
    } else if (points.some((point) => point.xPct !== points[0]!.xPct || point.yPct !== points[0]!.yPct)) {
      create(tool, points);
    }
  }

  /**
   * Undo or Redo the floor's newest step, on whichever page it was made (the
   * screen brings that page into use and into view).
   */
  function restoreHistory(direction: "undo" | "redo") {
    save((stacks, at) => {
      const entries = stacks[direction];
      const entry = entries.at(-1);
      if (!entry) return;
      const next = direction === "undo"
        ? { undo: entries.slice(0, -1), redo: [...stacks.redo, entry] }
        : { redo: entries.slice(0, -1), undo: [...stacks.undo, entry] };
      if ("before" in entry) {
        const row = cache.marks.find(candidate => candidate.id === entry.id && onPage(candidate, at.pageIndex));
        const undo = direction === "undo";
        if (!row || !userId || ownerId !== userId || !sameStroke(row.stroke, undo ? entry.after : entry.before)) {
          throw new Error(stale);
        }
        return { rows: [updatedPlanMark(row, undo ? entry.before : entry.after)], action: "update", previous: row, next, step: direction };
      }
      const deleted = direction === "redo" ? entry.deleted : !entry.deleted;
      return { rows: changed(entry.ids, deleted, at.pageIndex), action: deleted ? "delete" : "restore", next, step: direction };
    }, () => [...cache.order[direction]].reverse().find(step => step.floorId === floorId));
  }

  return {
    /** Every mark of the walkthrough read so far, deleted ones included (the Annotations list filters them). */
    all: marks,
    visible, refresh,
    /** Read the walkthrough's marks from the phone again (after a save made outside this hook, such as the engine plan's). */
    reload: () => queue(load),
    waitForWrites: () => cache.latestWrite, draft, setDraft, create, count, saveMarkup, saveMeasurement, draw, history, restoreHistory,
    pick, canEdit, canUpdate, update, updateLatest, duplicateSelection, duplicate: (mark: PlanMark) => editSelection(mark, "create"),
    remove: (mark: PlanMark) => editSelection(mark, "delete"),
  };
}
