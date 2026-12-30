"use client";

import { useCallback, useEffect, useState } from "react";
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

/** One person on a project: its maker first, then the people added to it. */
export type TeamMember = {
  userId: string;
  name: string | null;
  email: string | null;
  role: string;
  /** Made the project: always its owner, and never changed or removed. */
  creator: boolean;
  /** "company" when the project is open to the whole company. */
  source: string | null;
  addedAt: string | null;
};
export type ProjectTeam = { members: TeamMember[]; walks: string[] };

type CollaboratorRow = {
  project_id: string; user_id: string | null; email?: string | null; role?: string | null;
  access_source?: string | null; created_at?: string | null;
};

/** Survey's names for someone whose account name can't be read. */
export function teamMemberName(member: Pick<TeamMember, "name" | "email" | "creator">): string {
  return member.name?.trim() || member.email?.split("@")[0] || (member.creator ? "Project owner" : "Teammate");
}

/**
 * The people of up to a page of projects, and the ids of each one's Walkthru
 * documents that are not in Archive, in Survey's own way
 * (listProjectCollaboratorsForProjects).
 */
export async function readProjectTeams(projectIds: readonly string[], signal: AbortSignal): Promise<Map<string, ProjectTeam>> {
  const db = createClient().schema("public");
  const ids = [...projectIds];
  const [owners, people, names, links] = await Promise.all([
    db.from("projects").select("id,user_id,created_at").in("id", ids).abortSignal(signal),
    db.from("project_collaborators").select("*").in("project_id", ids).eq("status", "active").abortSignal(signal),
    Promise.resolve(db.rpc("project_people_names", { p_project_ids: ids }).abortSignal(signal)).then(({ data }) => data, () => null),
    db.from("project_walkthroughs").select("project_id,walkthrough_id").in("project_id", ids).abortSignal(signal),
  ]);
  if (owners.error || people.error) throw owners.error ?? people.error;
  const linked = (links.data ?? []) as { project_id: string; walkthrough_id: string }[];
  const walkIds = [...new Set(linked.map(({ walkthrough_id: id }) => id))];
  const away = new Set<string>();
  for (let at = 0; at < walkIds.length; at += 100) {
    const { data } = await createClient().from("walkthroughs").select("id")
      .in("id", walkIds.slice(at, at + 100)).or("archived_at.not.is.null,deleted_at.not.is.null").abortSignal(signal);
    for (const { id } of (data ?? []) as { id: string }[]) away.add(id);
  }
  const known = new Map((Array.isArray(names) ? names as ProjectPerson[] : []).map((person) => [person.user_id, person]));
  const member = (userId: string, row: Partial<CollaboratorRow>, creator: boolean): TeamMember => ({
    userId,
    name: known.get(userId)?.name?.trim() || null,
    email: row.email || known.get(userId)?.email || null,
    role: creator ? "owner" : (row.role ?? "viewer").toLowerCase(),
    creator,
    source: row.access_source ?? null,
    addedAt: row.created_at ?? null,
  });
  const teams = new Map<string, ProjectTeam>();
  for (const { id, user_id: owner, created_at: made } of (owners.data ?? []) as { id: string; user_id: string | null; created_at?: string | null }[]) {
    const rows = ((people.data ?? []) as CollaboratorRow[]).filter((row) => row.project_id === id);
    teams.set(id, {
      members: [
        ...(owner ? [member(owner, { created_at: made }, true)] : []),
        ...rows.flatMap((row) => row.user_id && row.user_id !== owner ? [member(row.user_id, row, false)] : []),
      ],
      walks: linked.flatMap((link) => link.project_id === id && !away.has(link.walkthrough_id) ? [link.walkthrough_id] : []),
    });
  }
  return teams;
}

const keptTeams = new Map<string, ProjectTeam>();

/** The teams of the projects on screen. What was read last shows at once. */
export function useProjectTeams(projectIds: readonly string[], attempt = 0) {
  const key = [...new Set(projectIds)].sort().join(",");
  const [, setVersion] = useState(0);
  const [failed, setFailed] = useState<string | null>(null);
  const [again, setAgain] = useState(0);
  useEffect(() => {
    if (!key) return;
    const abort = new AbortController();
    void (async () => {
      try {
        const found = await readProjectTeams(key.split(","), abort.signal);
        if (abort.signal.aborted) return;
        for (const [id, team] of found) keptTeams.set(id, team);
        setFailed(null);
        setVersion((value) => value + 1);
      } catch {
        if (!abort.signal.aborted) setFailed(key);
      }
    })();
    return () => abort.abort();
  }, [key, attempt, again]);
  return {
    teamOf: (projectId: string): ProjectTeam | null => keptTeams.get(projectId) ?? null,
    failed: failed === key,
    reload: useCallback(() => setAgain((value) => value + 1), []),
  };
}
