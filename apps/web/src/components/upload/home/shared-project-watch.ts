import { inIdChunks } from "@/lib/in-id-chunks";
import { useEffect, useRef } from "react";
import { createClient } from "@/utils/supabase/client";
import { isLooseSurveyDocuments, type ProjectEntry } from "@/lib/suite/project-types";

// Survey's home/sharedProjectWatch.js (#2458): someone taken off a project
// while its page is open is told, and the project goes. While Projects is in
// front this asks once a minute, and when the tab comes back into view, which
// of the shared projects the person can still open. One small read, asked only
// by someone who has a shared project. A project that is gone is asked about
// twice before it counts, and an answer that failed changes nothing.
export const SHARED_PROJECT_CHECK_MS = 60_000;
const QUIET_MS = 15_000;

export async function readOpenProjectIds(ids: string[]): Promise<Set<string> | null> {
  try {
    const client = createClient();
    const { data: { session } } = await client.auth.getSession();
    if (!session) return null;
    const { data, error } = await inIdChunks<{ id: string }>(ids, (some) =>
      client.schema("public").from("projects").select("id").in("id", some));
    return error || !data ? null : new Set(data.map(({ id }) => id));
  } catch {
    return null;
  }
}

export async function findEndedProjects(
  shared: ProjectEntry[],
  read: (ids: string[]) => Promise<Set<string> | null>,
): Promise<ProjectEntry[]> {
  let ended = shared;
  for (let ask = 0; ask < 2 && ended.length; ask += 1) {
    const mine = await read(ended.map(({ id }) => id));
    if (!mine) return [];
    ended = ended.filter(({ id }) => !mine.has(id));
  }
  return ended;
}

export function endedProjectMessage(ended: ProjectEntry[]): string {
  return ended.length === 1
    ? `You no longer have access to ${ended[0].name || "that project"}.`
    : `You no longer have access to ${ended.length} projects.`;
}

export function useSharedProjectWatch({ projects, enabled, onScreen, onEnded, read = readOpenProjectIds }: {
  projects: ProjectEntry[];
  enabled: boolean;
  /** Home stays mounted, inert, under an open walk: nothing is asked then. */
  onScreen: () => boolean;
  onEnded: (ended: ProjectEntry[]) => void;
  read?: (ids: string[]) => Promise<Set<string> | null>;
}): void {
  const shared = projects.filter(({ id, creator }) => !creator && !isLooseSurveyDocuments(id));
  const latest = useRef({ shared, onScreen, onEnded, read });
  useEffect(() => {
    latest.current = { shared, onScreen, onEnded, read };
  });
  const watching = enabled && shared.length > 0;
  useEffect(() => {
    if (!watching) return;
    let stopped = false;
    let running = false;
    let last = Date.now();
    const check = async () => {
      if (running || document.visibilityState !== "visible" || navigator.onLine === false || !latest.current.onScreen()) return;
      running = true;
      last = Date.now();
      const ended = await findEndedProjects(latest.current.shared.slice(0, 100), latest.current.read);
      running = false;
      if (!stopped && ended.length) latest.current.onEnded(ended);
    };
    const onVisible = () => { if (Date.now() - last >= QUIET_MS) void check(); };
    const timer = setInterval(() => void check(), SHARED_PROJECT_CHECK_MS);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stopped = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [watching]);
}
