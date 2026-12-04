import { useEffect, useRef, useState } from "react";
import { createUuid } from "@/lib/ids";
import { supabase } from "@/lib/supabase";
import { listPlanMarks, storePlanMarks } from "@/storage/localDatabase";
import { syncOutbox } from "@/sync/syncQueue";
import { hitMark, makeStroke, type DrawTool, type MarkPoint, type PlanMark } from "./marks";

type Change = { ids: string[]; deleted: boolean };

export function usePlanMarks(userId: string, walkthroughId: string, floorId: string | null, pageIndex: number, fail: (error: unknown) => void) {
  const [marks, setMarks] = useState<PlanMark[]>([]);
  const [draft, setDraft] = useState<MarkPoint[] | null>(null);
  const current = useRef(marks);
  const [history, setHistory] = useState<{ undo: Change[]; redo: Change[] }>({ undo: [], redo: [] });
  const busy = useRef(false);
  const scope = `${floorId}:${pageIndex}`;
  const activeScope = useRef(scope);
  activeScope.current = scope;

  async function load() {
    const result = await listPlanMarks(userId, walkthroughId);
    current.current = result;
    setMarks(result);
  }

  async function refresh() {
    for (let offset = 0; ; offset += 500) {
      const { data, error } = await supabase.from("annotations")
        .select("id,walkthrough_id,floor_id,page_index,version,deleted_at,stroke")
        .eq("walkthrough_id", walkthroughId).order("id").range(offset, offset + 499);
      if (error) throw error;
      await storePlanMarks(userId, (data ?? []) as PlanMark[]);
      if (!data || data.length < 500) break;
    }
    await load();
  }

  useEffect(() => { void load().catch(fail); }, [walkthroughId, userId]);
  useEffect(() => {
    setDraft(null);
    setHistory({ undo: [], redo: [] });
  }, [scope]);

  const visible = marks.filter((mark) => mark.floor_id === floorId && mark.page_index === pageIndex && !mark.deleted_at);

  async function save(rows: PlanMark[], edit: "create" | "delete" | "restore", next: typeof history) {
    if (!rows.length || busy.current || activeScope.current !== scope) return;
    busy.current = true;
    try {
      await storePlanMarks(userId, rows, edit);
      await load();
      if (activeScope.current === scope) setHistory(next);
      void syncOutbox(userId).then((result) => {
        if (result.deadLettered) fail(new Error("Some marks couldn’t sync."));
      }).catch(fail);
    } catch (error) {
      fail(error);
    } finally {
      busy.current = false;
    }
  }

  function changed(ids: string[], deleted: boolean) {
    return current.current.filter((mark) => ids.includes(mark.id)).map((mark) => ({
      ...mark, deleted_at: deleted ? new Date().toISOString() : null, version: mark.version + 1,
    }));
  }

  function create(tool: Exclude<DrawTool, "eraser">, points: MarkPoint[], text?: string) {
    if (!floorId || !points.length || (!text && tool === "callout")) return;
    const id = createUuid();
    void save([{
      id, floor_id: floorId, walkthrough_id: walkthroughId, page_index: pageIndex,
      version: 1, deleted_at: null, stroke: makeStroke(tool, points, text),
    }], "create", { undo: [...history.undo, { ids: [id], deleted: false }], redo: [] });
  }

  function draw(tool: DrawTool, points: MarkPoint[], width: number, height: number) {
    if (!points.length || activeScope.current !== scope) return;
    if (tool === "callout") {
      setDraft(points);
    } else if (tool === "eraser") {
      const ids = visible.filter((mark) => points.some((point) => hitMark(mark.stroke, point, width, height))).map(({ id }) => id);
      void save(changed(ids, true), "delete", { undo: [...history.undo, { ids, deleted: true }], redo: [] });
    } else if (points.some((point) => point.xPct !== points[0]!.xPct || point.yPct !== points[0]!.yPct)) {
      create(tool, points);
    }
  }

  function restoreHistory(direction: "undo" | "redo") {
    const entries = history[direction];
    const entry = entries.at(-1);
    if (!entry) return;
    const deleted = direction === "redo" ? entry.deleted : !entry.deleted;
    const next = direction === "undo"
      ? { undo: entries.slice(0, -1), redo: [...history.redo, entry] }
      : { redo: entries.slice(0, -1), undo: [...history.undo, entry] };
    void save(changed(entry.ids, deleted), deleted ? "delete" : "restore", next);
  }

  return { visible, refresh, draft, setDraft, create, draw, history, restoreHistory };
}
