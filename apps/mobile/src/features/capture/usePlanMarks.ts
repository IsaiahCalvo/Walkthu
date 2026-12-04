import { useEffect, useMemo, useRef, useState } from "react";
import { createUuid } from "@/lib/ids";
import { supabase } from "@/lib/supabase";
import { listPlanMarks, storePlanMarks } from "@/storage/localDatabase";
import { syncOutbox } from "@/sync/syncQueue";
import { hitMark, makeStroke, type DrawTool, type MarkPoint, type PlanMark } from "./marks";

import { createMarkWriteQueue } from "./markWriteQueue";

type Change = { ids: string[]; deleted: boolean };

export function usePlanMarks(userId: string, walkthroughId: string, floorId: string | null, pageIndex: number, fail: (error: unknown) => void) {
  const [marks, setMarks] = useState<PlanMark[]>([]);
  const [draft, setDraft] = useState<MarkPoint[] | null>(null);
  const current = useRef(marks);
  const scope = useMemo(() => ({ userId, walkthroughId, floorId, pageIndex }), [userId, walkthroughId, floorId, pageIndex]);
  const activeScope = useRef<typeof scope | null>(scope);
  activeScope.current = scope;
  const [queue] = useState(() => createMarkWriteQueue());
  const stacks = useMemo(() => ({ undo: [] as Change[], redo: [] as Change[] }), [scope]);
  const [historyView, setHistory] = useState({ scope, ...stacks });
  const history = historyView.scope === scope ? historyView : stacks;

  async function load() {
    const result = await listPlanMarks(userId, walkthroughId);
    if (activeScope.current?.userId === userId && activeScope.current.walkthroughId === walkthroughId) {
      current.current = result;
      setMarks(result);
    }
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
    await queue(load);
  }

  useEffect(() => { void queue(load).catch(fail); }, [walkthroughId, userId]);
  useEffect(() => {
    activeScope.current = scope;
    setDraft(null);
    return () => {
      activeScope.current = null;
    };
  }, [scope]);

  const onPage = (mark: PlanMark) => mark.walkthrough_id === walkthroughId && mark.floor_id === floorId && mark.page_index === pageIndex;
  const visible = marks.filter((mark) => onPage(mark) && !mark.deleted_at);

  type Edit = { rows: PlanMark[]; action: "create" | "delete" | "restore"; next: typeof stacks };
  function save(buildEdit: () => Edit | undefined) {
    void queue(async () => {
      if (activeScope.current !== scope) return;
      const edit = buildEdit();
      if (!edit || !edit.rows.length) return;
      await storePlanMarks(userId, edit.rows, edit.action);
      // Advance history only after SQLite commits. Each queued edit uses the
      // last committed revision and history, even if React has not rendered yet.
      Object.assign(stacks, edit.next);
      if (activeScope.current === scope) setHistory({ scope, ...stacks });
      void syncOutbox(userId).then((result) => {
        if (result.deadLettered) fail(new Error("Some marks couldn’t sync."));
      }).catch(fail);
      if (activeScope.current?.userId === userId && activeScope.current.walkthroughId === walkthroughId) {
        const updated = new Map(current.current.map((mark) => [mark.id, mark]));
        for (const mark of edit.rows) updated.set(mark.id, mark);
        current.current = [...updated.values()];
        setMarks(current.current);
      }
    }).catch(fail);
  }

  function changed(ids: string[], deleted: boolean) {
    return current.current.filter((mark) => ids.includes(mark.id)).map((mark) => ({
      ...mark, deleted_at: deleted ? new Date().toISOString() : null, version: mark.version + 1,
    }));
  }

  function create(tool: Exclude<DrawTool, "eraser">, points: MarkPoint[], text?: string) {
    if (!floorId || !points.length || (!text && tool === "callout")) return;
    const id = createUuid();
    save(() => ({ rows: [{
      id, floor_id: floorId, walkthrough_id: walkthroughId, page_index: pageIndex,
      version: 1, deleted_at: null, stroke: makeStroke(tool, points, text),
    }], action: "create", next: { undo: [...stacks.undo, { ids: [id], deleted: false }], redo: [] } }));
  }

  function draw(tool: DrawTool, points: MarkPoint[], width: number, height: number) {
    if (!points.length || activeScope.current !== scope) return;
    if (tool === "callout") {
      setDraft(points);
    } else if (tool === "eraser") {
      save(() => {
        const ids = current.current.filter((mark) => onPage(mark) && !mark.deleted_at &&
          points.some((point) => hitMark(mark.stroke, point, width, height))).map(({ id }) => id);
        return {
          rows: changed(ids, true), action: "delete",
          next: { undo: [...stacks.undo, { ids, deleted: true }], redo: [] },
        };
      });
    } else if (points.some((point) => point.xPct !== points[0]!.xPct || point.yPct !== points[0]!.yPct)) {
      create(tool, points);
    }
  }

  function restoreHistory(direction: "undo" | "redo") {
    save(() => {
      const entries = stacks[direction];
      const entry = entries.at(-1);
      if (!entry) return;
      const deleted = direction === "redo" ? entry.deleted : !entry.deleted;
      const next = direction === "undo"
        ? { undo: entries.slice(0, -1), redo: [...stacks.redo, entry] }
        : { redo: entries.slice(0, -1), undo: [...stacks.undo, entry] };
      return { rows: changed(entry.ids, deleted), action: deleted ? "delete" : "restore", next };
    });
  }

  return { visible, refresh, draft, setDraft, create, draw, history, restoreHistory };
}
