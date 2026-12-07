"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { newProjectWalk } from "@/lib/suite/project-client";
import type { ProjectAssets, ProjectEntry, ProjectList } from "@/lib/suite/project-types";
import { listSuiteTransfers } from "@/lib/suite/suite-transfer";
import { BUTTON, PAGE_CARD, PAGE_COUNT, PAGE_TITLE } from "./home-control-classes";
import { HomeSearchField } from "./home-search-field";
import { useHomeWide } from "./home-pointer";
import { DetailPlaceholder, ProjectListPane } from "./projects-panel-parts";
import { ProjectDetailBody } from "./projects-detail";

type Transfers = Awaited<ReturnType<typeof listSuiteTransfers>>["transfers"];
type Loaded<T> = { path: string; data: T } | { path: string; error: true };

/**
 * Home's Projects, built as Survey's (ProjectsFolderTree): on a desktop the
 * list of projects sits in a card on the left and the picked project fills a
 * card on the right, the first one picked to start. On a phone the list
 * drills in to one project, as Survey's phone does.
 */
export function ProjectsPanel({
  editableWalkIds = [],
  initialProjectId = null,
  initialDocumentId = null,
}: {
  editableWalkIds?: string[];
  /** A link's ?project=: that project opens at once, even on a phone. */
  initialProjectId?: string | null;
  /** A link's ?doc=: that Survey document is marked in it. */
  initialDocumentId?: string | null;
}) {
  const router = useRouter();
  const [linkedProjectId, setLinkedProjectId] = useState(initialProjectId);
  const wide = useHomeWide();
  const [offset, setOffset] = useState(0);
  const [listAttempt, setListAttempt] = useState(0);
  const [detailAttempt, setDetailAttempt] = useState(0);
  const [picked, setPicked] = useState<ProjectEntry | null>(null);
  const [drilled, setDrilled] = useState(false);
  const [query, setQuery] = useState("");
  const [listResult, setListResult] = useState<Loaded<ProjectList> | null>(null);
  const [detailResult, setDetailResult] = useState<Loaded<ProjectAssets> | null>(null);
  const [transfers, setTransfers] = useState<{ projectId: string; list: Transfers } | null>(null);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState("");

  const listPath = `/api/suite/projects?offset=${offset}`;
  const list = listResult?.path === listPath && "data" in listResult ? listResult.data : null;
  const listFailed = listResult?.path === listPath && "error" in listResult;
  const linkedPath = !picked && linkedProjectId ? `/api/suite/projects?project=${encodeURIComponent(linkedProjectId)}` : null;
  const linkedDetail = linkedPath && detailResult?.path === linkedPath && "data" in detailResult ? detailResult.data : null;
  // A link opens its project; else the desktop opens on the first project and the phone waits for a tap.
  const linkedEntry = linkedDetail && linkedProjectId ? linkedDetail.project ?? { id: linkedProjectId, name: "Project" } : null;
  const project = picked ?? linkedEntry ?? (linkedProjectId ? null : wide ? list?.projects[0] ?? null : null);
  const detailPath = linkedPath ?? (project ? `/api/suite/projects?project=${encodeURIComponent(project.id)}` : null);

  useEffect(() => load(listPath, setListResult), [listPath, listAttempt]);
  useEffect(() => (detailPath ? load(detailPath, setDetailResult) : undefined), [detailPath, detailAttempt]);
  useEffect(() => {
    if (!project || project.role === "viewer") return;
    let live = true;
    listSuiteTransfers(project.id)
      .then(({ transfers: found }) => { if (live) setTransfers({ projectId: project.id, list: found }); })
      .catch(() => {});
    return () => { live = false; };
  }, [project]);

  const detail = detailResult?.path === detailPath && "data" in detailResult ? detailResult.data : null;
  const detailFailed = detailResult?.path === detailPath && "error" in detailResult;
  const activeDocument = linkedProjectId && !picked && detail?.documents.some(({ id }) => id === initialDocumentId)
    ? initialDocumentId : null;
  useEffect(() => {
    if (!activeDocument) return;
    document.getElementById(`project-doc-${activeDocument}`)?.scrollIntoView?.({ block: "nearest" });
  }, [activeDocument]);
  const shownTransfers = project && transfers?.projectId === project.id ? transfers.list : [];
  const needle = query.trim().toLowerCase();
  const shownProjects = list
    ? list.projects.filter((entry) => !needle || entry.name.toLowerCase().includes(needle))
    : null;
  const total = list?.projects.length ?? 0;
  const count = list
    ? `${total}${list.nextOffset !== null ? "+" : ""} project${total === 1 ? "" : "s"}`
    : " ";
  const emptyText = !list
    ? null
    : total === 0
      ? "No projects yet."
      : shownProjects?.length === 0
        ? "No projects match your search."
        : null;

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

  function pick(entry: ProjectEntry) {
    setPicked(entry);
    setDrilled(true);
    setCreateError("");
  }

  /** Back to the list: the link's ?project= and ?doc= leave the address, so a reload shows the list. */
  function showAllProjects() {
    setDrilled(false);
    if (!linkedProjectId) return;
    setLinkedProjectId(null);
    setPicked(null);
    const url = new URL(window.location.href);
    if (url.searchParams.has("project") || url.searchParams.has("doc")) {
      url.searchParams.delete("project");
      url.searchParams.delete("doc");
      url.searchParams.set("section", "projects");
      router.replace(`${url.pathname}${url.search}${url.hash}`);
    }
  }

  const paging = list && (list.previousOffset !== null || list.nextOffset !== null) ? (
    <nav aria-label="Project pages" className="mt-2 flex shrink-0 gap-[5px] border-t pt-2" style={{ borderColor: "var(--rule)" }}>
      <button type="button" className={BUTTON} disabled={list.previousOffset === null}
        onClick={() => setOffset(list.previousOffset ?? offset)}>Previous</button>
      <button type="button" className={BUTTON} disabled={list.nextOffset === null}
        onClick={() => setOffset(list.nextOffset ?? offset)}>Next</button>
    </nav>
  ) : null;

  const showDetailOnPhone = (drilled && picked !== null) || (!picked && Boolean(linkedProjectId));

  return (
    // Home's section crossfade (lib/surface-swap.ts) fades this surface too;
    // it only renders while Projects is the section on screen.
    <main
      className="flex min-h-0 w-full min-w-0 flex-1 flex-col"
      style={{ background: "var(--paper-deep)" }}
      data-surface="home"
      data-surface-current=""
    >
      {/* Survey's page head: a 20px title and its count, search on the right. */}
      <header className="flex shrink-0 items-start justify-between gap-4 px-[18px] pb-3 pt-4 max-sm:flex-wrap max-sm:gap-3 max-sm:px-3">
        <div className="min-w-0">
          <h1 className={PAGE_TITLE}>Projects</h1>
          <p className={`mt-2 ${PAGE_COUNT}`} data-testid="projects-count">{count}</p>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-[5px] max-sm:w-full max-sm:justify-start">
          <HomeSearchField label="Search projects" value={query} onChange={setQuery} />
        </div>
      </header>
      <div className="grid min-h-0 flex-1 gap-2 px-2 pb-2 md:grid-cols-[260px_minmax(0,1fr)] max-md:px-0 max-md:pb-0">
        <ProjectListPane
          projects={shownProjects}
          loading={!list && !listFailed}
          failed={listFailed}
          hiddenOnPhone={showDetailOnPhone}
          pickedId={project?.id ?? null}
          emptyText={emptyText}
          onPick={pick}
          onRetry={() => {
            setListResult(null);
            setListAttempt((value) => value + 1);
          }}
          footer={paging}
        />
        <section
          aria-label={project ? project.name : "Project"}
          data-testid="project-detail"
          className={`flex min-h-0 min-w-0 flex-col overflow-hidden ${PAGE_CARD} max-md:rounded-none max-md:border-x-0 ${
            showDetailOnPhone ? "" : "max-md:hidden"
          }`}
        >
          {project ? (
            <>
              <div className="flex shrink-0 flex-wrap items-center gap-3.5 border-b px-[18px] py-3.5" style={{ borderColor: "var(--rule)" }}>
                <button type="button" className={`${BUTTON} ${linkedProjectId && !picked ? "" : "md:hidden"}`} onClick={showAllProjects}>
                  All projects
                </button>
                <h2 className="min-w-[160px] flex-1 truncate text-[22px] font-bold leading-[1.2] tracking-[-0.015em] text-[var(--ink)]">
                  {project.name}
                </h2>
                {project.role !== "viewer" ? (
                  <button type="button" className={BUTTON} disabled={creating} onClick={() => void createWalk(project.id)}>
                    {creating ? "Creating…" : "New Walkthrough in Project"}
                  </button>
                ) : null}
              </div>
              {createError ? (
                <p role="alert" className="px-[18px] pt-2 text-[12px] text-[var(--danger-text)]">{createError}</p>
              ) : null}
              <div className="min-h-0 flex-1 overflow-y-auto px-3.5 py-2.5">
                <ProjectDetailBody
                  project={project}
                  detail={detail}
                  failed={detailFailed}
                  transfers={shownTransfers}
                  editableWalkIds={editableWalkIds}
                  selectedDocumentId={activeDocument}
                  onRetry={() => {
                    setDetailResult(null);
                    setDetailAttempt((value) => value + 1);
                  }}
                />
              </div>
            </>
          ) : list && total === 0 ? (
            <p className={`px-4 py-10 text-center ${PAGE_COUNT}`}>No projects yet.</p>
          ) : (!list && !listFailed) || (linkedProjectId && !detailFailed) ? (
            <div className="px-3.5 py-2.5"><DetailPlaceholder /></div>
          ) : linkedProjectId && detailFailed ? (
            <div role="alert" className="flex items-center gap-3 px-[18px] py-3">
              <p className={PAGE_COUNT}>Could not load this project.</p>
              <button type="button" className={BUTTON} onClick={() => {
                setDetailResult(null);
                setDetailAttempt((value) => value + 1);
              }}>Try again</button>
            </div>
          ) : null}
        </section>
      </div>
    </main>
  );
}

function load<T>(path: string, set: (result: Loaded<T>) => void): () => void {
  const controller = new AbortController();
  fetch(path, { signal: controller.signal })
    .then(async (response) => {
      if (!response.ok) throw new Error("Project request failed");
      const data = (await response.json()) as T;
      if (!controller.signal.aborted) set({ path, data });
    })
    .catch(() => {
      if (!controller.signal.aborted) set({ path, error: true });
    });
  return () => controller.abort();
}
