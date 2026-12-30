"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/utils/supabase/client";
import { keepWork, knownWork, workIsStale, type KnownWork, type OtherAppWork } from "@/vendor/survey-home/newImport.js";

export const OTHER_APPS = ["Survey", "Plot"] as const;
export type OtherApp = (typeof OTHER_APPS)[number];

const deviceStorage = () => { try { return window.localStorage; } catch { return null; } };

/** Which of the other two apps this account has work in: one Survey document
 * of its own that isn't in Archive, or one Plot job in a Project, is enough.
 * One row of each is read, never the lists. */
async function askOtherAppWork(userId: string): Promise<OtherAppWork> {
  const db = createClient().schema("public");
  const [survey, plot] = await Promise.all([
    db.from("documents").select("id").eq("user_id", userId).is("user_archived_at", null).is("superseded_by", null).eq("archived", false).limit(1),
    db.rpc("plot_list_jobs").select("id").not("project_id", "is", null).limit(1),
  ]);
  if (survey.error || plot.error) throw survey.error ?? plot.error;
  const some = (rows: unknown) => Array.isArray(rows) && rows.length > 0;
  return { Survey: some(survey.data), Plot: some(plot.data) };
}

/**
 * The other apps this account has work in, for New / Import (KAL-1067, Survey's
 * home/useOtherAppWork.js). What this device knows shows at once. The server is
 * asked when that is old and the window opens, and once in a quiet moment on a
 * device that never asked, so the rows are there from the first frame. No
 * answer (offline) changes nothing.
 */
export function useOtherAppWork(userId: string | null | undefined, open: boolean): OtherAppWork | null {
  const [asked, setAsked] = useState<{ userId: string; work: KnownWork } | null>(null);
  const mine = asked && asked.userId === userId ? asked.work : knownWork(deviceStorage(), userId);
  const never = Boolean(userId) && !mine;
  useEffect(() => {
    if (!userId || !(open || never) || !workIsStale(knownWork(deviceStorage(), userId), OTHER_APPS)) return;
    let live = true;
    const timer = setTimeout(() => {
      void Promise.resolve().then(() => askOtherAppWork(userId)).then((apps) => {
        const work = keepWork(deviceStorage(), userId, apps);
        if (live) setAsked({ userId, work });
      }, () => {});
    }, open ? 0 : 4000);
    return () => { live = false; clearTimeout(timer); };
  }, [userId, open, never]);
  return mine?.apps ?? null;
}
