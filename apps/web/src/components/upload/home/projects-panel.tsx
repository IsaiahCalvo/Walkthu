"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { plotProjectUrl, plotWalkUrl } from "@walkthrough/shared";
import { BUTTON, PAGE_CARD, PAGE_COUNT, PAGE_TITLE } from "./home-control-classes";

type Entry = { id: string; name: string };
type ProjectData = {
  projects: Entry[];
  previousOffset: number | null;
  nextOffset: number | null;
} | { walks: Entry[] };
type Result = { path: string; data: ProjectData } | { path: string; error: true };

const ITEM =
  "flex w-full min-h-11 items-center break-words px-3 py-2 text-left text-[13px] text-[var(--ink)]";

export function ProjectsPanel() {
  const [offset, setOffset] = useState(0);
  const [project, setProject] = useState<Entry | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [attempt, setAttempt] = useState(0);
  const path = project
    ? `/api/suite/projects?project=${encodeURIComponent(project.id)}`
    : `/api/suite/projects?offset=${offset}`;

  useEffect(() => {
    const controller = new AbortController();
    fetch(path, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error("Project request failed");
        const data = await response.json() as ProjectData;
        if (!controller.signal.aborted) setResult({ path, data });
      })
      .catch(() => {
        if (!controller.signal.aborted) setResult({ path, error: true });
      });
    return () => controller.abort();
  }, [path, attempt]);

  const current = result?.path === path ? result : null;
  const data = current && "data" in current ? current.data : null;
  const entries = data ? ("walks" in data ? data.walks : data.projects) : [];
  const list = data && "projects" in data ? data : null;

  return (
    <main className="min-h-0 min-w-0 flex-1 overflow-y-auto px-4 py-5 sm:px-6">
      <header className="mb-4 flex min-w-0 flex-wrap items-center gap-3">
        {project ? (
          <button type="button" className={BUTTON} onClick={() => setProject(null)}>
            All projects
          </button>
        ) : null}
        <h1 className={`${PAGE_TITLE} break-words`}>{project?.name ?? "Projects"}</h1>
        {project ? <a className={`${BUTTON} ml-auto`} href={plotProjectUrl(project.id)}>Open in Plot</a> : null}
      </header>
      {!current ? <p role="status" className={PAGE_COUNT}>Loading…</p> : null}
      {current && "error" in current ? (
        <div role="alert" className="flex items-center gap-3">
          <p className={PAGE_COUNT}>{project ? "Could not load this project." : "Could not load projects."}</p>
          <button type="button" className={BUTTON} onClick={() => {
            setResult(null);
            setAttempt((value) => value + 1);
          }}>Try again</button>
        </div>
      ) : null}
      {data && entries.length === 0 ? (
        <p className={PAGE_COUNT}>{project ? "No walkthroughs are linked to this project yet." : "No projects yet."}</p>
      ) : null}
      {entries.length > 0 ? (
        <ul className={`${PAGE_CARD} divide-y divide-[var(--rule)]`}>
          {entries.map((entry) => (
            <li key={entry.id} className={project ? "flex items-center" : ""}>
              {project ? (
                <Link
                  className={`${ITEM} min-w-0 flex-1`}
                  href={`/survey-projects/${encodeURIComponent(project.id)}/walks/${encodeURIComponent(entry.id)}`}
                >{entry.name}</Link>
              ) : (
                <button type="button" className={ITEM} onClick={() => setProject(entry)}>
                  {entry.name}
                </button>
              )}
              {project ? <a href={plotWalkUrl(project.id, entry.id)} className={`${BUTTON} mr-2 shrink-0`}
                aria-label={`Send ${entry.name} to Plot`}>Send to Plot</a> : null}
            </li>
          ))}
        </ul>
      ) : null}
      {list && (list.previousOffset !== null || list.nextOffset !== null) ? (
        <nav aria-label="Project pages" className="mt-3 flex gap-2">
          <button type="button" className={BUTTON} disabled={list.previousOffset === null}
            onClick={() => setOffset(list.previousOffset ?? offset)}>Previous</button>
          <button type="button" className={BUTTON} disabled={list.nextOffset === null}
            onClick={() => setOffset(list.nextOffset ?? offset)}>Next</button>
        </nav>
      ) : null}
    </main>
  );
}
