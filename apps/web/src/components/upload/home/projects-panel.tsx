"use client";

import { useEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useBackLayer } from "@/lib/back-layer";
import { webReleaseChannel } from "@/lib/release-channel";
import { surveyAppUrl } from "@/lib/suite-apps";
import { newProjectWalk } from "@/lib/suite/project-client";
import { LOOSE_SURVEY_DOCUMENTS, isLooseSurveyDocuments, type ProjectAsset, type ProjectAssets, type ProjectEntry, type ProjectList } from "@/lib/suite/project-types";
import { listSuiteTransfers } from "@/lib/suite/suite-transfer";
import { createClient } from "@/utils/supabase/client";
import { BUTTON, BUTTON_PRIMARY, DETAIL_HEAD, DETAIL_TITLE, ICON_BUTTON, PAGE_CARD, PAGE_COUNT, PAGE_HEAD, PAGE_HEAD_ACTIONS, PAGE_HEAD_TITLE, PAGE_HEAD_COUNT, PAGE_TITLE, PHONE_CONTROL, PHONE_HEAD, PHONE_HEAD_ACTIONS } from "./home-control-classes";
import { HomeEmptyState } from "./home-empty-state";
import { HomeSearchField } from "./home-search-field";
import { useHomePhone, useHomeTwoPane } from "./home-pointer";
import { HomeToastProvider, useHomeToast } from "./home-toast";
import { HomeRowMenu, useRowMenu } from "./home-row-menu";
import { allPicked, nextSelection, pruneSelection, selectionModeFromEvent, toggleAll } from "./document-selection";
import { SELECT_ICONS, SelectModeBar, SelectToggle } from "./select-mode-bar";
import type { SwipeAction } from "./swipe-actions-row";
import { projectActionReason, useProjectListActions } from "./use-project-list-actions";
import { downloadSurveyPdf, NewDocumentPicker } from "./new-document-picker";
import { DetailHeadPlaceholder, DetailPlaceholder, NewProjectButton, NewProjectDialog, ProjectListPane } from "./projects-panel-parts";
import { HomeIcon } from "./home-icons";
import { CountWords } from "./count-words";
import { PhoneHeaderRow } from "./phone-header";
import { countLabel } from "@/vendor/survey-home/countLabel.js";
import { ProjectDetailBody } from "./projects-detail";
import { useEdgeSwipeBack } from "../templates/use-edge-swipe-back";
import type { Walkthrough } from "./home-types";
import { matchesSearch } from "@/lib/search-match";

type Transfers = Awaited<ReturnType<typeof listSuiteTransfers>>["transfers"];
type Loaded<T> = { path: string; data: T } | { path: string; error: true; status?: number };

/**
 * Home's Projects, built as Survey's (ProjectsFolderTree): on a desktop the
 * list of projects sits in a card on the left and the picked project fills a
 * card on the right, the first one picked to start. On a phone the list
 * drills in to one project, as Survey's phone does.
 */
export function ProjectsPanel(props: ProjectsPanelProps) {
  // One toast stack for the list and the picked project's files.
  return (
    <HomeToastProvider>
      <ProjectsPanelBody {...props} />
    </HomeToastProvider>
  );
}

type ProjectsPanelProps = Parameters<typeof ProjectsPanelBody>[0];

function ProjectsPanelBody({
  editableWalkIds = [],
  documents,
  initialProjectId = null,
  initialDocumentId = null,
  onFile,
  uploadError,
  onRetry,
  userId = null,
  onChanged,
  phoneHeaderSlot = null,
}: {
  /** A phone's header row (the rail's), where the count goes beside the
   * title, as Documents puts its own (Survey's phone header). */
  phoneHeaderSlot?: HTMLElement | null;
  /** The server changed a document (moved, removed, archived): Home reads
   * its list again. */
  onChanged?: () => void;
  /** Whose kept copies to draw first; none kept without it. */
  userId?: string | null;
  editableWalkIds?: string[];
  /** Home's own documents, for the project's rows' picture, date and size. */
  documents?: readonly Walkthrough[];
  /** A link's ?project=: that project opens at once, even on a phone. */
  initialProjectId?: string | null;
  /** A link's ?doc=: that Survey document is marked in it. */
  initialDocumentId?: string | null;
  onFile?: (file: File, projectId?: string) => void;
  uploadError?: string | null;
  onRetry?: () => void;
}) {
  const router = useRouter();
  const documentsById = useMemo(
    () => new Map((documents ?? []).map((doc) => [doc.id, doc] as const)),
    [documents],
  );
  const [linkedProjectId, setLinkedProjectId] = useState(initialProjectId);
  // Two panes on a desktop wide enough; else one, drilling in as the phone does.
  const twoPane = useHomeTwoPane();
  const [offset, setOffset] = useState(0);
  const [listAttempt, setListAttempt] = useState(0);
  const [detailAttempt, setDetailAttempt] = useState(0);
  const [picked, setPicked] = useState<ProjectEntry | null>(null);
  const [drilled, setDrilled] = useState(false);
  const [query, setQuery] = useState("");
  const [documentQuery, setDocumentQuery] = useState("");
  const [listResult, setListResult] = useState<Loaded<ProjectList> | null>(null);
  const [detailResult, setDetailResult] = useState<Loaded<ProjectAssets> | null>(null);
  const [transfers, setTransfers] = useState<{ projectId: string; list: Transfers } | null>(null);
  const [creating, setCreating] = useState(false);
  // Says at once that one is being made; `creating` waits for a render (#1067).
  const makingWalk = useRef(false);
  const [createError, setCreateError] = useState("");
  const [namingProject, setNamingProject] = useState(false);
  const [picker, setPicker] = useState<{ project: ProjectEntry | null } | null>(null);
  const [sharedProjectId, setSharedProjectId] = useState<string | null>(null);
  const [copyStatus, setCopyStatus] = useState("");
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState("");
  const toast = useHomeToast();
  const phone = useHomePhone();
  const projectActions = useProjectListActions({
    showToast: toast.show,
    onChanged: () => setListAttempt((value) => value + 1),
    userId,
  });
  const rowMenu = useRowMenu<ProjectEntry>();
  const [listSelectMode, setListSelectMode] = useState(false);
  const [listSelected, setListSelected] = useState<ReadonlySet<string>>(() => new Set());
  const listAnchor = useRef<string | null>(null);

  const needle = query.trim().toLowerCase();
  const complete = listResult?.path === "/api/suite/projects?offset=0&survey=1" &&
    "data" in listResult && listResult.data.nextOffset === null;
  const remoteQuery = complete ? "" : needle;
  const listPath = `/api/suite/projects?offset=${offset}&survey=1` +
    (remoteQuery ? `&q=${encodeURIComponent(remoteQuery)}` : "");
  const list = listResult?.path === listPath && "data" in listResult ? listResult.data : null;
  const listFailed = listResult?.path === listPath && "error" in listResult;
  const matches = list?.projects
    .filter(({ id }) => !projectActions.hiddenIds.has(id))
    .map(projectActions.shownEntry)
    .filter((entry) => !needle || matchesSearch(entry.name, needle));
  const linkedPath = !picked && linkedProjectId ? `/api/suite/projects?project=${encodeURIComponent(linkedProjectId)}` : null;
  const linkedDetail = linkedPath && detailResult?.path === linkedPath && "data" in detailResult ? detailResult.data : null;
  // A link opens its project; else the desktop opens on the first project and the phone waits for a tap.
  const linkedEntry = linkedDetail && linkedProjectId ? linkedDetail.project ?? { id: linkedProjectId, name: "Project" } : null;
  const firstProject = matches?.[0] ?? null;
  const pickedShown = picked && !projectActions.hiddenIds.has(picked.id) ? projectActions.shownEntry(picked) : null;
  const project = pickedShown ?? linkedEntry ?? (linkedProjectId ? null : twoPane ? firstProject : null);
  const detailPath = linkedPath ?? (project ? `/api/suite/projects?project=${encodeURIComponent(project.id)}` : null);

  useEffect(() => {
    if (!remoteQuery) return load(listPath, setListResult, userId);
    // Avoid persisting a copy of the list for every fragment typed.
    let cancel: (() => void) | undefined;
    const timer = setTimeout(() => { cancel = load(listPath, setListResult); }, 180);
    return () => { clearTimeout(timer); cancel?.(); };
  }, [listPath, listAttempt, userId, remoteQuery]);
  useEffect(() => (detailPath ? load(detailPath, setDetailResult, userId) : undefined), [detailPath, detailAttempt, userId]);
  useEffect(() => {
    if (!project || project.role === "viewer" || isLooseSurveyDocuments(project.id)) return;
    let live = true;
    listSuiteTransfers(project.id)
      .then(({ transfers: found }) => { if (live) setTransfers({ projectId: project.id, list: found }); })
      .catch(() => {});
    return () => { live = false; };
  }, [project]);

  const detail = detailResult?.path === detailPath && "data" in detailResult ? detailResult.data : null;
  const detailFailed = detailResult?.path === detailPath && "error" in detailResult;
  // The server answers 403 or 404 for a project this account can't open:
  // trying again can't help, so say so and offer Home (#965).
  const detailDenied = detailFailed && "status" in detailResult! && (detailResult.status === 403 || detailResult.status === 404);
  const activeDocument = linkedProjectId && !picked && detail?.documents.some(({ id }) => id === initialDocumentId)
    ? initialDocumentId : null;
  useEffect(() => {
    if (!activeDocument) return;
    document.getElementById(`project-doc-${activeDocument}`)?.scrollIntoView?.({ block: "nearest" });
  }, [activeDocument]);
  const shownTransfers = project && transfers?.projectId === project.id ? transfers.list : [];
  // "Survey documents" (yours, in no project) leads the first page's list.
  const showLoose = Boolean(list?.looseSurveyCount) &&
    (!needle || matchesSearch(`${LOOSE_SURVEY_DOCUMENTS.name} not in a project`, needle));
  const shownProjects = list
    ? [
      ...(showLoose ? [LOOSE_SURVEY_DOCUMENTS] : []),
      ...(matches ?? []),
    ]
    : null;
  const loose = isLooseSurveyDocuments(project?.id);
  const total = matches?.length ?? 0;
  const count = list
    ? `${total}${list.nextOffset !== null ? "+" : ""} project${total === 1 ? "" : "s"}`
    : " ";
  // A phone: the header row says Projects, with the count and Select beside
  // it; the row under it holds the search and New project, or, inside a
  // project, the way back, its search and New / Import (Survey's phone).
  const countInHeader = phone && phoneHeaderSlot !== null;
  const noProjects = Boolean(list) && !needle && total === 0 && !list?.looseSurveyCount;
  const noMatch = Boolean(list) && !noProjects && shownProjects?.length === 0;
  // Survey's words. Two panes show it on the right with the list left quiet;
  // one pane (a phone, a narrow window) shows it in the list.
  const emptyLook = noProjects ? (
    <HomeEmptyState
      top={96}
      icon="folder"
      line="No projects yet"
      description="Create a project to group related documents."
      actionLabel="New project"
      onAction={() => setNamingProject(true)}
    />
  ) : noMatch ? (
    <HomeEmptyState top={48} icon="search" line="No projects match your search" />
  ) : null;
  const emptyText = noMatch ? "No projects match your search." : null;

  async function createWalk(projectId: string) {
    if (makingWalk.current) return;
    makingWalk.current = true;
    setCreating(true);
    setCreateError("");
    try {
      const { id } = await newProjectWalk(projectId);
      router.push(`/walkthroughs/${id}`);
    } catch (failure) {
      setCreateError(failure instanceof Error ? failure.message : "Could not create the document.");
    } finally {
      makingWalk.current = false;
      setCreating(false);
    }
  }

  function pick(entry: ProjectEntry) {
    setPicked(entry);
    setDrilled(true);
    setDocumentQuery("");
    setSharedProjectId(null);
    setCreateError("");
    setImportError("");
  }

  async function importSurveyDocument(entry: ProjectAsset, projectId: string) {
    if (!onFile || importing) return;
    setImporting(true);
    setImportError("");
    try {
      const inProject = !isLooseSurveyDocuments(projectId);
      const query = createClient().schema("public").from("documents").select("file_path")
        .eq("id", entry.id).is("user_archived_at", null).eq("archived", false).is("superseded_by", null);
      const { data, error } = await (inProject ? query.eq("project_id", projectId) : query.is("project_id", null)).maybeSingle();
      if (error || !data?.file_path) throw new Error("Could not find the Survey PDF.");
      onFile(await downloadSurveyPdf(entry.name, data.file_path), inProject ? projectId : undefined);
    } catch (error) {
      setImportError(error instanceof Error ? error.message : "Could not import the Survey document.");
    } finally {
      setImporting(false);
    }
  }

  /** A link back to Projects clears the project and document from the address. */
  function showAllProjects() {
    setDrilled(false);
    setPicked(null);
    setDocumentQuery("");
    setSharedProjectId(null);
    if (!linkedProjectId) return;
    setLinkedProjectId(null);
    const url = new URL(window.location.href);
    if (url.pathname.startsWith("/survey-projects/") || url.searchParams.has("project") || url.searchParams.has("doc")) {
      url.searchParams.delete("project");
      url.searchParams.delete("doc");
      url.searchParams.set("section", "projects");
      router.replace(`/${url.search}${url.hash}`);
    }
  }

  // Projects' Select mode and row menus (KAL-932): Share one project's
  // members, Rename, and Delete (Survey's project Archive, owner only).
  const selectableIds = (shownProjects ?? []).filter(({ id }) => !isLooseSurveyDocuments(id)).map(({ id }) => id);
  const pickedProjects = (shownProjects ?? []).filter(({ id }) => listSelected.has(id));
  useEffect(() => {
    setListSelected((prev) => pruneSelection(prev, selectableIds));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the ids' text is the dependency
  }, [selectableIds.join(",")]);
  const exitListSelect = () => {
    setListSelectMode(false);
    setListSelected(new Set());
  };
  // On a phone, Back leaves Select mode before it leaves the page (KAL-931 P4).
  useBackLayer(phone && listSelectMode, exitListSelect);
  const shareProject = (entry: ProjectEntry) => {
    pick(entry);
    setCopyStatus("");
    setSharedProjectId(entry.id);
  };
  const runProjectAction = (key: string, entries: ProjectEntry[]) => {
    if (key === "share" && entries[0]) shareProject(entries[0]);
    else if (key === "rename" && entries[0]) projectActions.rename(entries[0]);
    else if (key === "delete") void projectActions.archive(entries);
  };
  const deleteReason = (entries: ProjectEntry[]) =>
    entries.map((entry) => projectActionReason(entry, "delete")).find(Boolean) ?? null;
  const rowActions = (entry: ProjectEntry): SwipeAction[] => isLooseSurveyDocuments(entry.id) ? [] : [
    { key: "share", label: "Share", title: "Share…", icon: SELECT_ICONS.share, run: () => runProjectAction("share", [entry]) },
    { key: "rename", label: "Rename", icon: SELECT_ICONS.rename, reason: projectActionReason(entry, "rename"), run: () => runProjectAction("rename", [entry]) },
    { key: "delete", label: "Delete", icon: SELECT_ICONS.delete, danger: true, reason: projectActionReason(entry, "delete"), run: () => runProjectAction("delete", [entry]) },
  ];
  const onProjectRowClick = (entry: ProjectEntry, event: MouseEvent<HTMLButtonElement>) => {
    if (!listSelectMode) {
      pick(entry);
      return;
    }
    if (isLooseSurveyDocuments(entry.id)) return;
    const next = nextSelection({
      order: selectableIds,
      selected: listSelected,
      anchor: listAnchor.current,
      id: entry.id,
      mode: selectionModeFromEvent(event, true),
    });
    listAnchor.current = next.anchor;
    setListSelected(next.selected);
  };
  const listSelectToggle = selectableIds.length || listSelectMode ? (
    <SelectToggle
      look={countInHeader ? "count" : "icon"}
      testId="projects-select"
      active={listSelectMode}
      onChange={(on) => (on ? setListSelectMode(true) : exitListSelect())}
    />
  ) : null;
  const listSelectHead = (
    <>
      <SelectModeBar
        label="Project actions"
        phone={phone}
        rowBar={phone}
        count={pickedProjects.length}
        total={selectableIds.length}
        allSelected={allPicked(listSelected, selectableIds)}
        onToggleAll={() => setListSelected(toggleAll(listSelected, selectableIds))}
        onExplain={(reason) => toast.show({ text: reason })}
        actions={[
          {
            key: "share", label: "Share", verb: "share", icon: SELECT_ICONS.share,
            can: pickedProjects.length > 1 ? "Share one project at a time" : true,
            run: () => { runProjectAction("share", pickedProjects); exitListSelect(); },
          },
          {
            key: "delete", label: "Delete…", verb: "delete", icon: SELECT_ICONS.delete, danger: true,
            can: deleteReason(pickedProjects) ?? true,
            run: () => { runProjectAction("delete", pickedProjects); exitListSelect(); },
          },
        ]}
      />
      {countInHeader ? null : <span className="ml-auto">{listSelectToggle}</span>}
    </>
  );
  const menuEntry = rowMenu.menu?.row ?? null;
  // Rows show no menu in Select mode, so a menu is always one project's.
  const menuEntries = menuEntry ? [menuEntry] : [];

  const paging = list && (list.previousOffset !== null || list.nextOffset !== null) ? (
    <nav aria-label="Project pages" className="mt-2 flex shrink-0 gap-[5px] border-t pt-2" style={{ borderColor: "var(--rule)" }}>
      <button type="button" className={BUTTON} disabled={list.previousOffset === null}
        onClick={() => { showAllProjects(); setOffset(list.previousOffset ?? offset); }}>Previous</button>
      <button type="button" className={BUTTON} disabled={list.nextOffset === null}
        onClick={() => { showAllProjects(); setOffset(list.nextOffset ?? offset); }}>Next</button>
    </nav>
  ) : null;

  const showDetailOnPhone = drilled || Boolean(linkedProjectId);
  // One pane with a project open: the back gesture, Android's Back and a
  // swipe in from the left edge return to the project list, as Templates'
  // open template does and Survey's projects list does (KAL-931 P4).
  const detailRef = useRef<HTMLElement>(null);
  // A project opened from a link already has its own browser history entry,
  // and its way back rewrites the address, so only a tap-opened project adds
  // a back layer.
  const detailOverPane = !twoPane && drilled && !linkedProjectId;
  useBackLayer(detailOverPane, showAllProjects);
  useEdgeSwipeBack({ enabled: detailOverPane, onBack: showAllProjects, surfaceRef: detailRef });
  // One pane (phone, or a desktop window too narrow for two) hides the pane
  // not in use; `phone:hidden` keeps the phone's first paint right too.
  const onePaneHidden = twoPane ? "phone:hidden" : "hidden";
  // Beside the name on a desktop; in the phone's second header row.
  const backToProjects = countInHeader ? (
    <button type="button" className={`${BUTTON} ${PHONE_CONTROL}`} aria-label="All projects" onClick={showAllProjects}>
      <HomeIcon name="chevronLeft" />
      Projects
    </button>
  ) : (
    <button type="button" className={BUTTON} onClick={showAllProjects}>All projects</button>
  );
  const documentSearch = (
    <HomeSearchField label="Search documents" compact={countInHeader} value={documentQuery} onChange={setDocumentQuery} />
  );
  const newInProject = project && !loose && project.role !== "viewer" ? (onFile ? (
    <button type="button" className={`${BUTTON_PRIMARY} ${countInHeader ? PHONE_CONTROL : ""}`} aria-label="New / Import in project"
      onClick={() => setPicker({ project })}>
      <HomeIcon name="plus" />
      New / Import
    </button>
  ) : (
    <button type="button" className={`${BUTTON} ${countInHeader ? PHONE_CONTROL : ""}`} disabled={creating} onClick={() => void createWalk(project.id)}>
      {creating ? "Creating…" : "New document in project"}
    </button>
  )) : null;
  const shareOpen = project !== null && sharedProjectId === project.id;

  return (
    // Home's section crossfade (lib/surface-swap.ts) fades this surface too;
    // it only renders while Projects is the section on screen.
    <main
      className="flex min-h-0 w-full min-w-0 flex-1 flex-col"
      style={{ background: "var(--paper-deep)" }}
      data-surface="home"
      data-surface-current=""
    >
      {countInHeader && phoneHeaderSlot ? (
        <PhoneHeaderRow
          slot={phoneHeaderSlot}
          count={showDetailOnPhone
            ? detail ? countLabel(detail.walks.length + detail.documents.length + (detail.drawings?.length ?? 0), "file") : " "
            : listSelectMode ? `${pickedProjects.length} selected` : count}
          countTestId="projects-count"
        >
          {showDetailOnPhone ? null : listSelectToggle}
        </PhoneHeaderRow>
      ) : null}
      {/* Survey's page head: a 20px title and its count, search on the right. */}
      <header className={`${PAGE_HEAD} ${countInHeader ? PHONE_HEAD : "phone:flex-wrap phone:gap-3 phone:px-3"}`}>
        {countInHeader ? null : (
          <div className={`${PAGE_HEAD_TITLE} shrink-0`}>
            <h1 className={PAGE_TITLE}>Projects</h1>
            <p className={PAGE_HEAD_COUNT} data-testid="projects-count"><CountWords label={count} /></p>
          </div>
        )}
        {countInHeader && showDetailOnPhone ? (
          <div className={`${PAGE_HEAD_ACTIONS} ${PHONE_HEAD_ACTIONS}`}>
            {backToProjects}
            {project ? documentSearch : null}
            {project ? newInProject : null}
          </div>
        ) : countInHeader && listSelectMode ? (
          <div className={`${PAGE_HEAD_ACTIONS} ${PHONE_HEAD_ACTIONS}`}>{listSelectHead}</div>
        ) : (
          <div className={`${PAGE_HEAD_ACTIONS} ${countInHeader ? PHONE_HEAD_ACTIONS : "phone:w-full phone:justify-start"} ${showDetailOnPhone ? onePaneHidden : ""}`}>
            <HomeSearchField shortcut label="Search projects" value={query} onChange={(next) => {
              const term = next.trim().toLowerCase();
              if (term !== needle) {
                setOffset(0);
                if (!complete || !pickedShown || !matchesSearch(pickedShown.name, term)) showAllProjects();
              }
              setQuery(next);
            }} />
            {/* On a desktop + New project opens the list card, and New /
                Import sits on the picked project (KAL-917). */}
            {countInHeader ? <NewProjectButton onClick={() => setNamingProject(true)} /> : null}
          </div>
        )}
      </header>
      {namingProject ? (
        <NewProjectDialog
          onClose={() => setNamingProject(false)}
          onCreated={(entry) => {
            setNamingProject(false);
            router.push(`/survey-projects/${entry.id}`);
          }}
        />
      ) : null}
      {uploadError && <div role="alert" className="flex items-center gap-2 px-[18px] pb-3 text-sm text-[var(--danger-text)]">
        {uploadError}{onRetry && <button type="button" className={BUTTON} onClick={onRetry}>Retry</button>}
      </div>}
      {picker && onFile && <NewDocumentPicker project={picker.project} onFile={onFile} onClose={() => setPicker(null)}
        onProjectCreated={(entry) => router.push(`/survey-projects/${entry.id}`)}
        onNewDocument={async () => {
          const { id } = await newProjectWalk(picker.project?.id);
          router.push(`/walkthroughs/${id}`);
        }} />}
      <div className={`grid min-h-0 flex-1 gap-2 px-2 pb-2 ${twoPane ? "desk:grid-cols-[260px_minmax(0,1fr)]" : ""} phone:pt-2`}>
        <ProjectListPane
          projects={shownProjects}
          loading={!list && !listFailed}
          failed={listFailed}
          hiddenClass={showDetailOnPhone ? onePaneHidden : ""}
          pickedId={project?.id ?? null}
          emptyText={emptyText}
          empty={twoPane ? null : emptyLook}
          onPick={pick}
          onRetry={() => {
            setListResult(null);
            setListAttempt((value) => value + 1);
          }}
          footer={paging}
          onNewProject={() => setNamingProject(true)}
          headless={countInHeader}
          selectMode={listSelectMode}
          selectedIds={listSelected}
          onRowClick={onProjectRowClick}
          onOpenMenu={rowMenu.open}
          swipeActions={rowActions}
          swipe={phone}
          onExplain={(reason) => toast.show({ text: reason })}
          headEnd={listSelectToggle}
          selectHead={listSelectHead}
        />
        <section
          ref={detailRef}
          aria-label={project ? project.name : "Project"}
          data-testid="project-detail"
          className={`flex min-h-0 min-w-0 flex-col overflow-hidden ${PAGE_CARD} ${
            showDetailOnPhone ? "" : onePaneHidden
          }`}
        >
          {project ? (
            <>
              {/* Survey's open-project head (.projects-open-head, KAL-907): one
                  64px line, the name and its 28px buttons. The way back to
                  all projects leads the line, and Project details is an icon
                  in the buttons, as Survey's settings gear, so neither adds
                  a line above the name. The way back shows whenever one pane
                  shows (a phone, or a desktop window too narrow for two) or
                  a link opened this project; beside the list it hides. */}
              <div className={DETAIL_HEAD} data-testid="project-detail-head">
                {countInHeader ? null : (
                  <nav aria-label="Breadcrumb" className={`flex shrink-0 items-center gap-2 ${linkedProjectId || !twoPane ? "" : "desk:hidden"}`}>
                    {backToProjects}
                    {linkedProjectId === project.id ? <span aria-current="page" className="sr-only">{project.name}</span> : null}
                  </nav>
                )}
                <div className="flex min-w-[160px] flex-1 items-center gap-2.5">
                  <h2 className={DETAIL_TITLE}>
                    {project.name}
                  </h2>
                  {loose ? <span className={`shrink-0 ${PAGE_COUNT}`}>Not in a project</span> : null}
                </div>
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                  {!loose && linkedProjectId !== project.id ? (
                    <Link href={`/survey-projects/${project.id}`} aria-label="Project details" className={ICON_BUTTON}>
                      <HomeIcon name="settings" size={14} />
                    </Link>
                  ) : null}
                  {countInHeader ? null : documentSearch}
                  {!loose && <button type="button" className={BUTTON} aria-expanded={shareOpen} onClick={() => {
                    setCopyStatus("");
                    setSharedProjectId(shareOpen ? null : project.id);
                  }}>Share / Members</button>}
                  {countInHeader ? null : newInProject}
                </div>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto px-3.5 py-2.5">
                {shareOpen && <section aria-label="Share project" className={`${PAGE_CARD} mb-4 space-y-2 p-3`}>
                  <div className="flex flex-wrap items-center gap-2">
                    <button type="button" className={BUTTON} onClick={() => {
                      const url = new URL(`/survey-projects/${project.id}`, window.location.origin);
                      void navigator.clipboard.writeText(url.href).then(() => setCopyStatus("Link copied"), () => setCopyStatus("Could not copy link"));
                    }}>Copy project link</button>
                    <a className={BUTTON} href={`${surveyAppUrl(webReleaseChannel())}/?project=${encodeURIComponent(project.id)}`}>Manage members in Survey</a>
                    <span role="status" className={PAGE_COUNT}>{copyStatus}</span>
                  </div>
                  <ProjectMembers key={project.id} projectId={project.id} />
                </section>}
                {(createError || importError) && (
                  <p role="alert" className="mb-3 text-sm text-[var(--danger-text)]">{createError || importError}</p>
                )}
                <ProjectDetailBody
                  project={project}
                  detail={detail}
                  failed={detailFailed}
                  transfers={shownTransfers}
                  editableWalkIds={editableWalkIds}
                  documentsById={documentsById}
                  selectedDocumentId={activeDocument}
                  query={documentQuery}
                  importing={importing}
                  userId={userId}
                  onChanged={() => {
                    setDetailAttempt((value) => value + 1);
                    onChanged?.();
                  }}
                  onImportPdf={onFile ? (entry) => void importSurveyDocument(entry, project.id) : undefined}
                  onRetry={() => {
                    setDetailResult(null);
                    setDetailAttempt((value) => value + 1);
                  }}
                />
              </div>
            </>
          ) : linkedProjectId && detailFailed ? (
            <div className="space-y-2 px-[18px] py-3">
              <button type="button" className={BUTTON} onClick={showAllProjects}>All projects</button>
              {detailDenied ? (
                <div role="alert" className="space-y-2">
                  <p className="text-[13px] font-semibold text-[var(--ink)]">Project not found</p>
                  <p className={PAGE_COUNT}>It may have been deleted, or you may not have access.</p>
                  <Link href="/" className={BUTTON} data-state-control>Go to Home</Link>
                </div>
              ) : (
                <div role="alert" className="flex items-center gap-3">
                  <p className={PAGE_COUNT}>Could not load this project.</p>
                  <button type="button" className={BUTTON} onClick={() => {
                    setDetailResult(null);
                    setDetailAttempt((value) => value + 1);
                  }}>Try again</button>
                </div>
              )}
            </div>
          ) : !linkedProjectId && noProjects ? (
            emptyLook
          ) : !linkedProjectId && list && total === 0 ? (
            <p className={`px-4 py-10 text-center ${PAGE_COUNT}`}>
              {showLoose ? "Select Survey documents to view your files." : "Try a different project name."}
            </p>
          ) : (!list && !listFailed) || linkedProjectId ? (
            <>
              <DetailHeadPlaceholder />
              <div className="px-3.5 py-2.5"><DetailPlaceholder /></div>
            </>
          ) : null}
        </section>
      </div>
      <HomeRowMenu
        at={rowMenu.menu && menuEntries.length ? rowMenu.menu.at : null}
        label={`Actions for ${menuEntries[0]?.name ?? "project"}`}
        items={menuEntries[0] ? [
          { key: "rename", label: "Rename", icon: SELECT_ICONS.rename, reason: projectActionReason(menuEntries[0], "rename") },
          { key: "share", label: "Share", icon: SELECT_ICONS.share },
          { key: "delete", label: "Delete…", icon: SELECT_ICONS.delete, danger: true, reason: deleteReason(menuEntries) },
        ] : []}
        onClose={rowMenu.close}
        onExplain={(reason) => toast.show({ text: reason })}
        onPick={(key) => runProjectAction(key, menuEntries)}
      />
      {projectActions.dialog}
      {toast.node}
    </main>
  );
}

// Projects show at once, as Survey's do (KAL-917): the last answer for each
// list or project is kept for this account (in memory and on this device)
// and drawn first; the fresh answer replaces it when it comes. Offline, the
// kept copy stays up instead of an error.
const kept = new Map<string, unknown>();
const KEEP_PREFIX = "walkthru.home.projects.v1:";

function keptCopy<T>(key: string): T | undefined {
  if (kept.has(key)) return kept.get(key) as T;
  try {
    const raw = globalThis.localStorage?.getItem(KEEP_PREFIX + key);
    if (raw) {
      const value = JSON.parse(raw) as T;
      kept.set(key, value);
      return value;
    }
  } catch {
    // Storage blocked or bad JSON: no kept copy.
  }
  return undefined;
}

function keep(key: string, value: unknown) {
  kept.set(key, value);
  try {
    globalThis.localStorage?.setItem(KEEP_PREFIX + key, JSON.stringify(value));
  } catch {
    // Storage full or blocked: the copy in memory still works this session.
  }
}

function load<T>(path: string, set: (result: Loaded<T>) => void, scope: string | null = null): () => void {
  const controller = new AbortController();
  const key = scope ? `${scope}:${path}` : null;
  const copy = key ? keptCopy<T>(key) : undefined;
  if (copy !== undefined) set({ path, data: copy });
  fetch(path, { signal: controller.signal })
    .then(async (response) => {
      if (!response.ok) {
        if (!controller.signal.aborted && copy === undefined) set({ path, error: true, status: response.status });
        return;
      }
      const data = (await response.json()) as T;
      if (key) keep(key, data);
      if (!controller.signal.aborted) set({ path, data });
    })
    .catch(() => {
      if (!controller.signal.aborted && copy === undefined) set({ path, error: true });
    });
  return () => controller.abort();
}
type ProjectMember = { id: string; user_id: string | null; email: string | null; role: string; name?: string | null };
type ProjectPerson = { user_id: string; name: string | null; email: string | null };

/** Members with the names Survey shows, in name order (#1083). */
function namedMembers(rows: ProjectMember[], people: ProjectPerson[]): ProjectMember[] {
  const byUser = new Map(people.map((person) => [person.user_id, person]));
  const shown = (member: ProjectMember) => member.name || member.email || "";
  return rows.map((row) => {
    const person = row.user_id ? byUser.get(row.user_id) : undefined;
    const email = row.email || person?.email || null;
    const name = person?.name?.trim() || null;
    return { ...row, email, name: name === email ? null : name };
  }).sort((a, b) => shown(a).localeCompare(shown(b)));
}

export function ProjectMembers({ projectId }: { projectId: string }) {
  const [result, setResult] = useState<{ rows: ProjectMember[] } | { error: true } | null>(null);
  useEffect(() => {
    const abort = new AbortController();
    async function load() {
      try {
        const db = createClient().schema("public");
        const [{ data, error }, names] = await Promise.all([
          db.from("project_collaborators")
            .select("id,user_id,email,role").eq("project_id", projectId).eq("status", "active").order("email").abortSignal(abort.signal),
          // Survey's own lookup of who is who. Without it the emails still show.
          Promise.resolve(db.rpc("project_people_names", { p_project_ids: [projectId] }).abortSignal(abort.signal))
            .then(({ data: people }) => (Array.isArray(people) ? people as ProjectPerson[] : []), () => []),
        ]);
        if (error) throw error;
        if (!abort.signal.aborted) setResult({ rows: namedMembers(data ?? [], names) });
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
      <span className="min-w-0">
        <span className="block">{member.name || member.email || "Project member"}</span>
        {member.name && member.email ? <span className="block text-[var(--ink-muted)]">{member.email}</span> : null}
      </span>
      <span className="capitalize text-[var(--ink-muted)]">{member.role}</span>
    </li>)}
  </ul>;
}
