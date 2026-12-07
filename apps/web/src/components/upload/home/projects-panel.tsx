"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { plotProjectUrl } from "@walkthrough/shared";
import { createClient } from "@/utils/supabase/client";
import { importHref } from "@/lib/suite/import-link";
import { LOCAL_PLOT_JOB } from "@/lib/suite/plot-job";
import { newProjectWalk } from "@/lib/suite/project-client";
import type { ProjectAsset, ProjectAssets, ProjectEntry, ProjectList } from "@/lib/suite/project-types";
import { listSuiteTransfers } from "@/lib/suite/suite-transfer";
import { downloadSurveyPdf, NewDocumentPicker } from "./new-document-picker";
import { BUTTON, BUTTON_PRIMARY, FIELD, PAGE_CARD, PAGE_COUNT, PAGE_TITLE } from "./home-control-classes";

type ProjectData = ProjectList | ProjectAssets;
type Transfers = Awaited<ReturnType<typeof listSuiteTransfers>>["transfers"];
type Result = { path: string; data: ProjectData; transfers: Transfers } | { path: string; error: true };

const ITEM = "flex min-h-11 min-w-0 items-center px-3 py-2 text-left text-[13px] text-[var(--ink)] [overflow-wrap:anywhere]";

export function ProjectsPanel({
  editableWalkIds = [],
  initialProjectId = null,
  initialDocumentId = null,
  onFile,
  uploadError,
  onRetry,
}: {
  editableWalkIds?: string[];
  initialProjectId?: string | null;
  initialDocumentId?: string | null;
  onFile?: (file: File, projectId?: string) => void;
  uploadError?: string | null;
  onRetry?: () => void;
}) {
  const router = useRouter();
  const [offset, setOffset] = useState(0);
  const [project, setProject] = useState<ProjectEntry | null>(null);
  const [linkedProjectId, setLinkedProjectId] = useState(initialProjectId);
  const [result, setResult] = useState<Result | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [picker, setPicker] = useState(false);
  const [query, setQuery] = useState("");
  const [showShare, setShowShare] = useState(false);
  const [copyStatus, setCopyStatus] = useState("");
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState("");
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
        const loadedProject = project ?? ("walks" in data ? data.project : null);
        const { transfers } = loadedProject && loadedProject.role !== "viewer" && !controller.signal.aborted
          ? await listSuiteTransfers(loadedProject.id).catch(() => ({ transfers: [] }))
          : { transfers: [] };
        if (!controller.signal.aborted) setResult({ path, data, transfers });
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

  const search = query.trim().toLowerCase();
  const matches = ({ name }: ProjectAsset) => name.toLowerCase().includes(search);
  const surveyDocs = detail?.documents.filter((entry) => entry.id === activeDocument || matches(entry)) ?? [];
  const plotDrawings = detail?.drawings.filter(matches) ?? [];
  const ready = available.map(({ transferId, title }) => ({ id: transferId, name: title || "Job package" })).filter(matches);


  async function importSurveyDocument(entry: ProjectAsset, id: string) {
    if (!onFile || importing) return;
    setImporting(true);
    setImportError("");
    try {
      const db = createClient();
      const { data, error } = await db.schema("public").from("documents").select("file_path")
        .eq("id", entry.id).eq("project_id", id).is("user_archived_at", null).maybeSingle();
      if (error || !data?.file_path) throw new Error("Could not find the Survey PDF.");
      onFile(await downloadSurveyPdf(entry.name, data.file_path), id);
    } catch (error) {
      setImportError(error instanceof Error ? error.message : "Could not import the Survey document.");
    } finally {
      setImporting(false);
    }
  }

  function backToProjects() {
    setProject(null);
    setLinkedProjectId(null);
    setQuery("");
    setShowShare(false);
    const url = new URL(window.location.href);
    if (url.pathname.startsWith("/survey-projects/") || url.searchParams.has("project") || url.searchParams.has("doc")) {
      url.searchParams.delete("project");
      url.searchParams.delete("doc");
      url.searchParams.set("section", "projects");
      router.replace(`/${url.search}${url.hash}`);
    }
  }

  return (
    <main className="min-h-0 min-w-0 flex-1 overflow-y-auto bg-[var(--paper-deep)] px-[18px] py-4">
      {projectId && <nav aria-label="Breadcrumb" className="mb-3 flex items-center gap-2 text-xs text-[var(--ink-muted)]">
        <button type="button" aria-label="All projects" className="cursor-pointer hover:underline" onClick={backToProjects}>Projects</button>
        {activeProject && <><span aria-hidden="true">/</span><span aria-current="page">{activeProject.name}</span></>}
      </nav>}
      <header className="mb-4 flex min-w-0 flex-wrap items-center justify-between gap-3">
        <h1 className={`${PAGE_TITLE} min-w-0 break-words`}>{activeProject?.name ?? "Projects"}</h1>
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <input type="search" aria-label={projectId ? "Search documents" : "Search projects"}
            placeholder={projectId ? "Search documents…" : "Search projects…"} value={query}
            onChange={(event) => setQuery(event.target.value)}
            className={`${FIELD} h-7 min-w-0 rounded-md bg-[var(--paper)] px-2 text-xs max-sm:h-11`} />
          {activeProject && <button type="button" className={BUTTON} aria-expanded={showShare} onClick={() => setShowShare(!showShare)}>Share / Members</button>}
          {onFile && (!projectId || (activeProject && activeProject.role !== "viewer")) && (
            <button type="button" className={BUTTON_PRIMARY} onClick={() => setPicker(true)}>New / Import</button>
          )}
        </div>
      </header>
      {showShare && activeProject && <section aria-label="Share project" className={`${PAGE_CARD} mb-4 space-y-2 p-3`}>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className={BUTTON} onClick={() => {
            const url = new URL(`/survey-projects/${activeProject.id}`, window.location.origin);
            void navigator.clipboard.writeText(url.href).then(() => setCopyStatus("Link copied"), () => setCopyStatus("Could not copy link"));
          }}>Copy project link</button>
          <a className={BUTTON} href={`https://survey.kalvoe.com/?project=${encodeURIComponent(activeProject.id)}`}>Manage members in Survey</a>
          <span role="status" className={PAGE_COUNT}>{copyStatus}</span>
        </div>
        <ProjectMembers key={activeProject.id} projectId={activeProject.id} />
      </section>}
      {importError && <p className="mb-3 text-sm text-[var(--danger-text)]" role="alert">{importError}</p>}
      {uploadError && <div role="alert" className="mb-3 flex items-center gap-2 text-sm text-[var(--danger-text)]">
        {uploadError}{onRetry && <button type="button" className={BUTTON} onClick={onRetry}>Retry</button>}
      </div>}
      {picker && onFile && <NewDocumentPicker project={activeProject} onFile={onFile} onClose={() => setPicker(false)}
        onProjectCreated={(entry) => router.push(`/survey-projects/${entry.id}`)}
        onNewDocument={async () => {
          const { id } = await newProjectWalk(activeProject?.id);
          router.push(`/walkthroughs/${id}`);
        }} />}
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
          {list.projects.filter(matches).map((entry) => (
            <li key={entry.id}>
              <button type="button" className={`${ITEM} w-full`} onClick={() => { setQuery(""); router.push(`/survey-projects/${entry.id}`); setProject(entry); }}>{entry.name}</button>
            </li>
          ))}
        </ul>
      ) : null}
      {detail && activeProject ? (
        <div className="space-y-4">
          <AssetGroup title="Walkthru documents" empty={search ? "No Walkthru documents match." : "No documents yet."}
            entries={detail.walks.filter(matches)} render={(entry) => (
              <Link className={ITEM} href={editableWalkIds.includes(entry.id)
                ? `/walkthroughs/${entry.id}` : `/survey-projects/${activeProject.id}/walks/${entry.id}`}>{entry.name}</Link>
            )} />
          {surveyDocs.length + plotDrawings.length + ready.length > 0 && <section aria-label="From your Kal Voe account">
            <h2 className="mb-2 text-xs font-semibold text-[var(--ink-muted)]">From your Kal Voe account</h2>
            <div className={PAGE_CARD}>
              <AssetGroup inset title="Survey documents" entries={surveyDocs} selectedId={activeDocument} render={(entry) => (
                <CrossAppRow entry={entry} app="Survey" project={activeProject}
                  transferId={matchingTransfer(entry, "survey")} importing={importing}
                  onImportPdf={onFile ? () => void importSurveyDocument(entry, activeProject.id) : undefined} />
              )} />
              <AssetGroup inset title="Plot drawings" entries={plotDrawings} render={(entry) => (
                <CrossAppRow entry={entry} app="Plot" project={activeProject} transferId={matchingTransfer(entry, "plot")} />
              )} />
              <AssetGroup inset title="Ready to import" entries={ready} render={(entry) => (
                <div className="flex items-center gap-2 pr-3">
                  <span className={`${ITEM} flex-1`}>{entry.name}</span>
                  <Link className={BUTTON} href={importHref(activeProject.id, { transfer: entry.id })}>Import into Walkthru</Link>
                </div>
              )} />
            </div>
          </section>}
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

function AssetGroup({ title, entries, render, selectedId, empty, inset }: {
  title: string;
  entries: ProjectAsset[];
  selectedId?: string | null;
  empty?: string;
  inset?: boolean;
  render: (entry: ProjectAsset) => React.ReactNode;
}) {
  if (!empty && !entries.length) return null;
  const Heading = inset ? "h3" : "h2";
  return (
    <section aria-label={title} className={inset ? "border-[var(--rule)] [&+section]:border-t" : undefined}>
      <Heading className={inset ? "px-3 pt-2 text-xs font-medium text-[var(--ink-muted)]" : "mb-2 text-xs font-semibold text-[var(--ink-muted)]"}>{title}</Heading>
      {entries.length ? (
        <ul className={`${inset ? "" : PAGE_CARD} divide-y divide-[var(--rule)]`}>
          {entries.map((entry) => <li key={entry.id} id={entry.id === selectedId ? `project-doc-${entry.id}` : undefined}
            aria-current={entry.id === selectedId ? "true" : undefined}
            className={entry.id === selectedId ? "bg-[var(--bg-elev-2)]" : undefined}>
            {render(entry)}
          </li>)}
        </ul>
      ) : <p className={PAGE_COUNT}>{empty}</p>}
    </section>
  );
}

function CrossAppRow({ entry, app, project, transferId, onImportPdf, importing }: {
  entry: ProjectAsset;
  app: "Survey" | "Plot";
  project: ProjectEntry;
  transferId?: string;
  onImportPdf?: () => void;
  importing?: boolean;
}) {
  const open = app === "Survey"
    ? `https://survey.kalvoe.com/?${new URLSearchParams({ project: project.id, doc: entry.id })}`
    : `${plotProjectUrl(project.id)}&job=${encodeURIComponent(entry.id)}`;
  const transfer = entry.transferId ?? transferId;
  const canImport = project.role !== "viewer";
  const localPlot = app === "Plot" && !transfer && entry.hasCloudFile === false;
  const href = canImport && (transfer ? importHref(project.id, { transfer })
    : app === "Plot" && !localPlot ? importHref(project.id, { plotJob: entry.id }) : null);
  return (
    <div className="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2">
      <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
        <p className="text-[13px]">{entry.name}</p>
        {localPlot && <p className={PAGE_COUNT}>{LOCAL_PLOT_JOB}</p>}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <a className={BUTTON} href={open}>Open in {app}</a>
        {href && <Link className={BUTTON} href={href}>Import into Walkthru</Link>}
        {!href && canImport && onImportPdf && (
          <button type="button" className={BUTTON} disabled={importing} onClick={onImportPdf}>Import PDF into Walkthru</button>
        )}
      </div>
    </div>
  );
}

function ProjectMembers({ projectId }: { projectId: string }) {
  const [result, setResult] = useState<{ rows: { id: string; email: string | null; role: string }[] } | { error: true } | null>(null);
  useEffect(() => {
    const abort = new AbortController();
    async function load() {
      try {
        const { data, error } = await createClient().schema("public").from("project_collaborators")
          .select("id,email,role").eq("project_id", projectId).eq("status", "active").order("email").abortSignal(abort.signal);
        if (error) throw error;
        if (!abort.signal.aborted) setResult({ rows: data ?? [] });
      } catch {
        if (!abort.signal.aborted) setResult({ error: true });
      }
    }
    void load();
    return () => abort.abort();
  }, [projectId]);

  if (!result) return <p className={PAGE_COUNT}>Loading members…</p>;
  if ("error" in result) return <p className={PAGE_COUNT} role="alert">Could not load project members.</p>;
  if (!result.rows.length) return <p className={PAGE_COUNT}>No members listed.</p>;
  return <ul className="divide-y divide-[var(--rule)]" aria-label="Project members">
    {result.rows.map((member) => <li key={member.id} className="flex justify-between gap-2 break-all py-2 text-xs">
      <span>{member.email || "Project member"}</span>
      <span className="capitalize text-[var(--ink-muted)]">{member.role}</span>
    </li>)}
  </ul>;
}
