"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/utils/supabase/client";

export type ProjectPerson = { user_id: string; name: string | null; email: string | null };

/** Survey's own lookup of who is who in a project. None when it can't be
 * read: the lists then show an email, or a dash. */
export function readProjectPeople(projectId: string, signal: AbortSignal): Promise<ProjectPerson[]> {
  return Promise.resolve(
    createClient().schema("public").rpc("project_people_names", { p_project_ids: [projectId] }).abortSignal(signal),
  ).then(({ data }) => (Array.isArray(data) ? data as ProjectPerson[] : []), () => []);
}

const kept = new Map<string, ReadonlyMap<string, ProjectPerson>>();
const NOBODY: ReadonlyMap<string, ProjectPerson> = new Map();

/** The people in a project by their user id. The last answer shows at once. */
export function useProjectPeople(projectId: string, wanted = true): ReadonlyMap<string, ProjectPerson> {
  const [read, setRead] = useState<{ id: string; people: ReadonlyMap<string, ProjectPerson> } | null>(null);
  useEffect(() => {
    if (!wanted) return;
    const abort = new AbortController();
    let work: Promise<ProjectPerson[]>;
    try {
      work = readProjectPeople(projectId, abort.signal);
    } catch {
      return;
    }
    void work.then((rows) => {
      if (abort.signal.aborted || !rows.length) return;
      const people = new Map(rows.map((person) => [person.user_id, person] as const));
      kept.set(projectId, people);
      setRead({ id: projectId, people });
    });
    return () => abort.abort();
  }, [projectId, wanted]);
  return (read?.id === projectId ? read.people : kept.get(projectId)) ?? NOBODY;
}
