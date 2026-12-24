"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { addWalkthroughEventListener } from "@/lib/walkthrough-events";
import { createClient } from "@/utils/supabase/client";
import { HISTORY_COLUMNS, HISTORY_COLUMNS_BEFORE, mergeHistoryRows, type WalkHistoryRow } from "./walk-history";

// As Survey's History: 50 lines at a time, and while the panel shows only what
// came since the newest line is asked for (with a little overlap, for lines
// that reach the server late).
const PAGE = 50;
const REFRESH_MS = 10_000;
const OVERLAP_MS = 2 * 60_000;
/** A save of your own shows this soon after it. */
const OWN_SAVE_MS = 700;

type Range = { before?: string; since?: string };

export async function readHistory(walkthroughId: string, { before, since }: Range): Promise<WalkHistoryRow[]> {
  const supabase = createClient();
  const ask = (columns: string) => {
    let query = supabase.from("drawing_history_events").select(columns).eq("walkthrough_id", walkthroughId);
    if (before) query = query.lt("occurred_at", before);
    if (since) query = query.gte("occurred_at", since);
    return query.order("occurred_at", { ascending: false }).order("id", { ascending: false }).limit(PAGE);
  };
  let { data, error } = await ask(HISTORY_COLUMNS);
  // 42703: this database does not have the two new columns yet.
  if (error?.code === "42703") ({ data, error } = await ask(HISTORY_COLUMNS_BEFORE));
  if (error) throw error;
  return (data ?? []) as unknown as WalkHistoryRow[];
}

export function useWalkHistory(walkthroughId: string, active: boolean) {
  const [rows, setRows] = useState<WalkHistoryRow[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [older, setOlder] = useState<"none" | "more" | "loading" | "failed">("none");
  const [now, setNow] = useState(() => Date.now());
  const rowsRef = useRef<WalkHistoryRow[] | null>(null);
  const busy = useRef(false);
  const again = useRef(false);

  const keep = (read: WalkHistoryRow[]) => {
    rowsRef.current = mergeHistoryRows(rowsRef.current ?? [], read);
    setRows(rowsRef.current);
  };

  const refresh = useCallback(async () => {
    if (busy.current) {
      again.current = true;
      return;
    }
    busy.current = true;
    try {
      do {
        again.current = false;
        const newest = rowsRef.current?.[0];
        const read = await readHistory(
          walkthroughId,
          newest ? { since: new Date(Date.parse(newest.occurred_at) - OVERLAP_MS).toISOString() } : {},
        );
        if (!newest) setOlder(read.length === PAGE ? "more" : "none");
        // More happened than one page holds: start again from the newest.
        else if (read.length === PAGE && !read.some((row) => row.id === newest.id)) {
          rowsRef.current = [];
          setOlder("more");
        }
        keep(read);
        setFailed(false);
      } while (again.current);
    } catch {
      setFailed(true);
    } finally {
      busy.current = false;
      setNow(Date.now());
    }
  }, [walkthroughId]);

  useEffect(() => {
    if (!active) return;
    const look = () => {
      if (document.visibilityState !== "hidden") void refresh();
    };
    let soon: ReturnType<typeof setTimeout> | undefined;
    const first = setTimeout(look, 0);
    const timer = setInterval(look, REFRESH_MS);
    document.addEventListener("visibilitychange", look);
    const stop = addWalkthroughEventListener("walkthrough.plan.edited", ({ detail }) => {
      if (detail?.walkthroughId !== walkthroughId) return;
      clearTimeout(soon);
      soon = setTimeout(look, OWN_SAVE_MS);
    });
    return () => {
      clearTimeout(first);
      clearTimeout(soon);
      clearInterval(timer);
      document.removeEventListener("visibilitychange", look);
      stop();
    };
  }, [active, refresh, walkthroughId]);

  const loadOlder = useCallback(async () => {
    const last = rowsRef.current?.at(-1);
    if (!last) return;
    setOlder("loading");
    try {
      const read = await readHistory(walkthroughId, { before: last.occurred_at });
      keep(read);
      setOlder(read.length === PAGE ? "more" : "none");
    } catch {
      setOlder("failed");
    }
  }, [walkthroughId]);

  return { rows, failed, older, now, refresh, loadOlder };
}
