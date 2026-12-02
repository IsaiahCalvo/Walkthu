"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { plotProjectUrl } from "@walkthrough/shared";
import { newProjectWalk } from "@/lib/suite/project-client";
import type { ProjectAsset, ProjectAssets, ProjectEntry, ProjectList } from "@/lib/suite/project-types";
import { listSuiteTransfers } from "@/lib/suite/suite-transfer";
import { BUTTON, PAGE_CARD, PAGE_COUNT, PAGE_TITLE } from "./home-control-classes";

type ProjectData = ProjectList | ProjectAssets;
type Transfers = Awaited<ReturnType<typeof listSuiteTransfers>>["transfers"];
type Result = { path: string; data: ProjectData; transfers: Transfers } | { path: string; error: true };

const ITEM = "flex min-h-11 items-center break-words px-3 py-2 text-left text-[13px] text-[var(--ink)]";

export function ProjectsPanel({
  editableWalkIds = [],
  initialProjectId = null,
  initialDocumentId = null,
}: {
  editableWalkIds?: string[];
  initialProjectId?: string | null;
  initialDocumentId?: string | null;
}) {
  const router = useRouter();
  const [offset, setOffset] = useState(0);
  const [project, setProject] = useState<ProjectEntry | null>(null);
  const [linkedProjectId, setLinkedProjectId] = useState(initialProjectId);
  const [result, setResult] = useState<Result | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState("");
  const projectId = project?.id ?? linkedProjectId;
  const path = projectId
    ? `/api/suite/projects?project=${encodeURIComponent(projectId)}`
    : `/api/suite/projects?offset=${offset}`;

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch(path, { signal: controller.signal });
        if (!response.ok) throw new Error("Project request failed");
        const data = await response.json() as ProjectData;
        if (!controller.signal.aborted) setResult({ path, data, transfers: [] });
        const loadedProject = project ?? ("walks" in data ? data.project : null);
        if (loadedProject && loadedProject.role !== "viewer") {
          void listSuiteTransfers(loadedProject.id).then(({ transfers }) => {
            if (!controller.signal.aborted) setResult({ path, data, transfers });
          }).catch(() => {});
        }
      } catch {
        if (!controller.signal.aborted) setResult({ path, error: true });
      }
    }
    void load();
    return () => controller.abort();
  }, [path, attempt, project]);

  const current = result?.path === path ? result : null;
  const data = current && "data" in current ? current.data : null;
  const list = data && "projects" in data ? data : null;
  const detail = data && "walks" in data ? data : null;

  const activeProject = project ?? detail?.project ?? null;
  const activeDocument = linkedProjectId && detail?.documents.some(({ id }) => id === initialDocumentId)
    ? initialDocumentId : null;

  useEffect(() => {
    if (!activeDocument) return;
    document.getElementById(`project-doc-${activeDocument}`)?.scrollIntoView?.({ block: "nearest" });
  }, [activeDocument]);

  const transfers = current && "transfers" in current ? current.transfers : [];
  const matchingTransfer = (entry: ProjectAsset, app: "survey" | "plot") =>
    entry.transferId ?? transfers.find((transfer) =>
      transfer.sourceApp === app && transfer.metadata?.sourceId === entry.id)?.transferId;
  const available = transfers.filter(({ transferId }) =>
    !detail?.documents.some((entry) => matchingTransfer(entry, "survey") === transferId) &&
    !detail?.drawings.some((entry) => matchingTransfer(entry, "plot") === transferId));

  async function createWalk(projectId: string) {
    setCreating(true);
    setCreateError("");
    try {
      const { id } = await newProjectWalk(projectId);
      router.push(`/walkthroughs/${id}`);
    } catch (failure) {
      setCreateError(failure instanceof Error ? failure.message : "Could not create the walkthrough.");
    } finally {
      setCreating(false);
    }
  }

  return (
    // Home's section crossfade (lib/surface-swap.ts) fades this surface too;
    // it only renders while Projects is the section on screen.
    <main
      className="min-h-0 min-w-0 flex-1 overflow-y-auto px-4 py-5 sm:px-6"
      data-surface="home"
      data-surface-current=""
    >
      <header className="mb-4 flex min-w-0 flex-wrap items-center gap-3">
        {projectId ? (
          <button type="button" className={BUTTON} onClick={() => {
            setProject(null);
            setLinkedProjectId(null);
            setCreateError("");
            const url = new URL(window.location.href);
            if (url.searchParams.has("project") || url.searchParams.has("doc")) {
              url.searchParams.delete("project");
              url.searchParams.delete("doc");
              url.searchParams.set("section", "projects");
              router.replace(`${url.pathname}${url.search}${url.hash}`);
            }
          }}>All projects</button>
        ) : null}
        <h1 className={`${PAGE_TITLE} break-words`}>{activeProject?.name ?? "Projects"}</h1>
        {activeProject && activeProject.role !== "viewer" ? (
          <button type="button" className={`${BUTTON} ml-auto`} disabled={creating}
            onClick={() => void createWalk(activeProject.id)}>{creating ? "Creating…" : "New Walkthrough in Project"}</button>
        ) : null}
      </header>
      {createError ? <p role="alert" className="text-sm text-[var(--danger-text)]">{createError}</p> : null}
      {!current ? <p role="status" className={PAGE_COUNT}>Loading…</p> : null}
      {current && "error" in current ? (
        <div role="alert" className="flex items-center gap-3">
          <p className={PAGE_COUNT}>{projectId ? "Could not load this project." : "Could not load projects."}</p>
          <button type="button" className={BUTTON} onClick={() => {
            setResult(null);
            setAttempt((value) => value + 1);
          }}>Try again</button>
        </div>
      ) : null}
      {list && !list.projects.length ? <p className={PAGE_COUNT}>No projects yet.</p> : null}
      {list && list.projects.length > 0 ? (
        <ul className={`${PAGE_CARD} divide-y divide-[var(--rule)]`}>
          {list.projects.map((entry) => (
            <li key={entry.id}>
              <button type="button" className={`${ITEM} w-full`} onClick={() => setProject(entry)}>{entry.name}</button>
            </li>
          ))}
        </ul>
      ) : null}
      {detail && activeProject ? (
        <div className="space-y-5">
          <AssetGroup title="Walkthroughs" entries={detail.walks} render={(entry) => (
            <Link className={ITEM} href={editableWalkIds.includes(entry.id)
              ? `/walkthroughs/${entry.id}` : `/survey-projects/${activeProject.id}/walks/${entry.id}`}>{entry.name}</Link>
          )} />
          <AssetGroup title="Survey documents" entries={detail.documents} selectedId={activeDocument} render={(entry) => (
            <CrossAppRow entry={entry} app="Survey" project={activeProject}
              transferId={matchingTransfer(entry, "survey")} />
          )} />
          <AssetGroup title="Plot drawings" entries={detail.drawings} render={(entry) => (
            <CrossAppRow entry={entry} app="Plot" project={activeProject}
              transferId={matchingTransfer(entry, "plot")} />
          )} />
          {available.length ? (
            <AssetGroup title="Ready to import" entries={available.map(({ transferId, title }) => ({
              id: transferId, name: title || "Job package",
            }))} render={(entry) => (
              <div className="flex items-center gap-2 pr-2">
                <span className={`${ITEM} min-w-0 flex-1`}>{entry.name}</span>
                <Link className={BUTTON} href={importHref(activeProject.id, entry.id)}>Import to Walkthru</Link>
              </div>
            )} />
          ) : null}
        </div>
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

function AssetGroup({ title, entries, render, selectedId }: {
  title: string;
  entries: ProjectAsset[];
  selectedId?: string | null;
  render: (entry: ProjectAsset) => React.ReactNode;
}) {
  return (
    <section aria-label={title}>
      <h2 className="mb-2 text-sm font-medium">{title}</h2>
      {entries.length ? (
        <ul className={`${PAGE_CARD} divide-y divide-[var(--rule)]`}>
          {entries.map((entry) => <li key={entry.id} id={entry.id === selectedId ? `project-doc-${entry.id}` : undefined}
            aria-current={entry.id === selectedId ? "true" : undefined}
            className={entry.id === selectedId ? "bg-[var(--bg-elev-2)]" : undefined}>
            {render(entry)}
          </li>)}
        </ul>
      ) : <p className={PAGE_COUNT}>None linked yet.</p>}
    </section>
  );
}

function importHref(project: string, transfer: string) {
  return `/import?${new URLSearchParams({ project, transfer })}`;
}

function CrossAppRow({ entry, app, project, transferId }: {
  entry: ProjectAsset;
  app: "Survey" | "Plot";
  project: ProjectEntry;
  transferId?: string;
}) {
  const open = app === "Survey"
    ? `https://survey.kalvoe.com/?${new URLSearchParams({ project: project.id, doc: entry.id })}`
    : `${plotProjectUrl(project.id)}&job=${encodeURIComponent(entry.id)}`;
  const transfer = entry.transferId ?? transferId;
  return (
    <div className="flex flex-wrap items-center gap-2 pr-2">
      <span className={`${ITEM} min-w-0 flex-1`}>{entry.name}</span>
      <a className={BUTTON} href={open}>Open in {app}</a>
      {project.role !== "viewer" && (transfer ? (
        <Link className={BUTTON} href={importHref(project.id, transfer)}>Import to Walkthru</Link>
      ) : (
        <span className={PAGE_COUNT}>Send from {app} to import</span>
      ))}
    </div>
  );
}
