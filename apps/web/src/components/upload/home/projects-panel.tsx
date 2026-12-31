"use client";

import { useEffect, useEffectEvent, useMemo, useRef, useState, type MouseEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { DIALOG_EXIT_MS } from "@/components/dialog-look";
import { useBackLayer } from "@/lib/back-layer";
import { useReadAgainOnReturn } from "@/lib/read-again-on-return";
import { LOOSE_SURVEY_DOCUMENTS, isLooseSurveyDocuments, type ProjectAsset, type ProjectAssets, type ProjectEntry, type ProjectList } from "@/lib/suite/project-types";
import { listSuiteTransfers } from "@/lib/suite/suite-transfer";
import { createClient } from "@/utils/supabase/client";
import { BUTTON, BUTTON_PRIMARY, CARD_BUTTON, DETAIL_HEAD, DETAIL_TITLE, ICON_BUTTON, PAGE_CARD, PAGE_COUNT, PAGE_HEAD, PAGE_HEAD_ACTIONS, PAGE_HEAD_TITLE, PAGE_HEAD_COUNT, PAGE_TITLE, PHONE_CONTROL, PHONE_HEAD, PHONE_HEAD_ACTIONS } from "./home-control-classes";
import { HomeEmptyState } from "./home-empty-state";
import { HomeSearchField } from "./home-search-field";
import { NewImportWords } from "./new-import-words";
import { useHomePhone, useHomeTwoPane } from "./home-pointer";
import { HomeToastProvider, useHomeToast } from "./home-toast";
import { FileDropOverlay } from "./file-drop-overlay";
import useFileDropZone from "@/vendor/survey-viewer/src/hooks/useFileDropZone.js";
import { resolveProjectDropTarget } from "@/vendor/survey-viewer/src/utils/fileDrop.js";
import { useKeptWhileLeaving } from "./home-popover";
import { HomeRowMenu, RowMoreButton, useRowMenu, type RowMenuItem } from "./home-row-menu";
import { allPicked, nextSelection, pruneSelection, selectionModeFromEvent, toggleAll } from "./document-selection";
import { SELECT_ICONS, SelectModeBar, SelectToggle } from "./select-mode-bar";
import type { SwipeAction } from "./swipe-actions-row";
import { PROJECT_EDIT_ONLY, PROJECT_OWNER_ONLY, projectActionReason, useProjectListActions } from "./use-project-list-actions";
import { downloadSurveyPdf, NewDocumentPicker, type Refused } from "./new-document-picker";
import { DetailHeadPlaceholder, DetailPlaceholder, NewProjectButton, ProjectListPane } from "./projects-panel-parts";
import { NewProjectDialog } from "./new-project-dialog";
import { inStoredOrder } from "./home-sortable";
import { HomeIcon } from "./home-icons";
import { ManageTeamDialog, type HomeAccount } from "./manage-team-dialog";
import { ProjectSettingsDialog } from "./project-settings-dialog";
import { APP_NAMES, SEND_TOAST, SendProjectDialog, sendWalkTo, type SendApp } from "./project-send";
import { PLAN_LIMIT_MS, projectLimitFor, readProjectWalks } from "./project-data";
import { useProjectTeams } from "./project-people";
import { ProjectTeamColumn } from "./project-team";
import { ProjectTabs, type ProjectTab } from "./project-tabs";
import { ProjectPhotos } from "./project-photos";
import { ProjectActivity } from "./project-activity";
import { ProjectViewSwitch, useProjectView } from "./project-view-switch";
import { exportProjectZip } from "./home-download";
import type { AccountPlan } from "@/lib/account-plan";
import { purchaseUiHidden } from "@/lib/purchase-ui";
import { ProjectCover } from "./project-cover";
import { ProjectNameField, ProjectNameSaveRow, useProjectNameDraft } from "./project-name-field";
import { CountWords } from "./count-words";
import { PhoneHeaderRow } from "./phone-header";
import { countLabel } from "@/vendor/survey-home/countLabel.js";
import { ProjectDetailBody } from "./projects-detail";
import { endedProjectMessage, useSharedProjectWatch } from "./shared-project-watch";
import { useEdgeSwipeBack } from "../templates/use-edge-swipe-back";
import type { Walkthrough } from "./home-types";
import { matchesSearch } from "@/lib/search-match";
import { forgetProjectUnderDocument, keepProjectUnderDocument, projectUnderDocument } from "./project-under-document";
import { TryAgainButton } from "@/components/try-again-button";
import { failureWords } from "@/vendor/survey-home/failureWords.js";
import { searchedFor } from "@/components/clear-search";

type Transfers = Awaited<ReturnType<typeof listSuiteTransfers>>["transfers"];
type Loaded<T> = { path: string; data: T } | { path: string; error: true; status?: number };

/** What did not load and why, or null. No status: nobody answered. */
function notLoaded<T>(what: string, failed: boolean, result: Loaded<T> | null): string | null {
  if (!failed) return null;
  const status = result && "status" in result ? result.status : undefined;
  return failureWords(what, status ? { status } : new TypeError("Failed to fetch"));
}

/** The open project rides on the page's own history entry, so Back from Survey ("Open in Survey") returns to it (Survey #2236). */
function keepProjectForBack(entry: ProjectEntry | null) {
  window.history.replaceState({ ...window.history.state, homeProject: entry }, "");
}

const ORDER_KEY = "walkthru.home.projects.order";
function readOrder(): string[] {
  try {
    const kept: unknown = JSON.parse(window.localStorage.getItem(ORDER_KEY) ?? "[]");
    return Array.isArray(kept) ? kept.filter((id): id is string => typeof id === "string") : [];
  } catch {
    return [];
  }
}


let askedForProject = false;
/** The project that was open when the person left this page; the history entry is asked once a page load. */
function projectBeforeLeaving(): ProjectEntry | null {
  const under = projectUnderDocument();
  if (under) return under;
  if (askedForProject || typeof window === "undefined") return null;
  askedForProject = true;
  return (window.history.state as { homeProject?: ProjectEntry } | null)?.homeProject ?? null;
}

/** Survey's 18px icons at the head of a phone's list, 44px under a finger. */
const PHONE_TOOL = `${ICON_BUTTON} -my-1.5 [&_svg]:h-[18px]! [&_svg]:w-[18px]!`;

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
  uploading = false,
  userId = null,
  account = null,
  accountPlan,
  onSeePlans,
  onChanged,
  phoneHeaderSlot = null,
  onPhoneTitle,
}: {
  /** The open project's name for a phone's header, or null for the list. */
  onPhoneTitle?: (name: string | null) => void;
  /** A phone's header row (the rail's), where the count goes beside the
   * title, as Documents puts its own (Survey's phone header). */
  phoneHeaderSlot?: HTMLElement | null;
  /** The server changed a document (moved, removed, archived): Home reads
   * its list again. */
  onChanged?: () => void;
  /** Whose kept copies to draw first; none kept without it. */
  userId?: string | null;
  /** Who is signed in, by the name an invite says it is from. */
  account?: HomeAccount | null;
  accountPlan?: AccountPlan;
  /** Opens the plans, from a plan-limit note. */
  onSeePlans?: () => void;
  editableWalkIds?: string[];
  /** Home's own documents, for the project's rows' picture, date and size. */
  documents?: readonly Walkthrough[];
  /** A link's ?project=: that project opens at once, even on a phone. */
  initialProjectId?: string | null;
  /** A link's ?doc=: that Survey document is marked in it. */
  initialDocumentId?: string | null;
  /** Resolves true once the document is made. `oneOfMany`: this page says how many went in. */
  onFile?: (file: File, projectId?: string, wanted?: () => boolean, oneOfMany?: boolean, refused?: Refused) => Promise<boolean>;
  /** A file is going up: New / Import says so and waits. */
  uploading?: boolean;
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
  const [picked, setPicked] = useState<ProjectEntry | null>(() => (initialProjectId ? null : projectBeforeLeaving()));
  const [drilled, setDrilled] = useState(picked !== null);
  const [query, setQuery] = useState("");
  const [documentQuery, setDocumentQuery] = useState("");
  const [listResult, setListResult] = useState<Loaded<ProjectList> | null>(null);
  const [detailResult, setDetailResult] = useState<Loaded<ProjectAssets> | null>(null);
  const [transfers, setTransfers] = useState<{ projectId: string; list: Transfers; failed?: boolean } | null>(null);
  const [transfersAttempt, setTransfersAttempt] = useState(0);
  const [namingProject, setNamingProject] = useState(false);
  const [picker, setPicker] = useState<{ project: ProjectEntry | null } | null>(null);
  const shownPicker = useKeptWhileLeaving(picker, DIALOG_EXIT_MS);
  /** The project New blank document is open for. */
  const [teamFor, setTeamFor] = useState<ProjectEntry | null>(null);
  const [linkFor, setLinkFor] = useState(false);
  const [settingsFor, setSettingsFor] = useState<ProjectEntry | null>(null);
  const [sending, setSending] = useState<{ project: ProjectEntry; app: SendApp } | null>(null);
  const [tab, setTab] = useState<ProjectTab>("files");
  const [view, setView] = useProjectView();
  const [order, setOrder] = useState<readonly string[]>(readOrder);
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
  const detailRef = useRef<HTMLElement>(null);

  const needle = query.trim().toLowerCase();
  const complete = listResult?.path === "/api/suite/projects?offset=0&survey=1" &&
    "data" in listResult && listResult.data.nextOffset === null;
  const remoteQuery = complete ? "" : needle;
  const listPath = `/api/suite/projects?offset=${offset}&survey=1` +
    (remoteQuery ? `&q=${encodeURIComponent(remoteQuery)}` : "");
  const list = listResult?.path === listPath && "data" in listResult ? listResult.data : null;
  const listFailed = listResult?.path === listPath && "error" in listResult;
  const matches = list && inStoredOrder(list.projects, order)
    .filter(({ id }) => !projectActions.hiddenIds.has(id))
    .map(projectActions.shownEntry)
    .filter((entry) => !needle || matchesSearch(entry.name, needle));
  const linkedPath = !picked && linkedProjectId ? `/api/suite/projects?project=${encodeURIComponent(linkedProjectId)}` : null;
  const linkedDetail = linkedPath && detailResult?.path === linkedPath && "data" in detailResult ? detailResult.data : null;
  // A link opens its project; else the desktop opens on the first project and the phone waits for a tap.
  const linkedEntry = linkedDetail && linkedProjectId ? linkedDetail.project ?? { id: linkedProjectId, name: "Project" } : null;
  const firstProject = matches?.[0] ?? null;
  // The list's own entry when it has one: a name changed in another app shows in the open project too.
  const pickedShown = picked && !projectActions.hiddenIds.has(picked.id)
    ? projectActions.shownEntry(list?.projects.find(({ id }) => id === picked.id) ?? picked)
    : null;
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
  useReadAgainOnReturn(() => {
    setListAttempt((value) => value + 1);
    setDetailAttempt((value) => value + 1);
  });
  useEffect(() => {
    if (!project || project.role === "viewer" || isLooseSurveyDocuments(project.id)) return;
    let live = true;
    listSuiteTransfers(project.id)
      .then(({ transfers: found }) => { if (live) setTransfers({ projectId: project.id, list: found }); })
      .catch(() => {
        // A refresh that fails keeps the list it had.
        if (live) setTransfers((now) => (now?.projectId === project.id && !now.failed ? now : { projectId: project.id, list: [], failed: true }));
      });
    return () => { live = false; };
  }, [project, transfersAttempt]);

  const detail = detailResult?.path === detailPath && "data" in detailResult ? detailResult.data : null;
  // The list already gives the project's look, so its page opens at its full
  // height; the opened project's own answer wins once it is in.
  const { description, coverPath } = detail?.project ?? project ?? {};
  const detailFailed = detailResult?.path === detailPath && "error" in detailResult;
  // The server answers 403 or 404 for a project this account can't open:
  // trying again can't help, so say so and offer Home (#965).
  const detailDenied = detailFailed && "status" in detailResult! && (detailResult.status === 403 || detailResult.status === 404);
  const projectsEnded = (ended: ProjectEntry[]) => {
    toast.show({ text: endedProjectMessage(ended) });
    if (ended.some(({ id }) => id === project?.id)) {
      if (linkedProjectId) showAllProjects();
      else {
        setPicked(null);
        setDrilled(false);
        keepProjectForBack(null);
      }
    }
    setListAttempt((value) => value + 1);
  };
  useSharedProjectWatch({
    projects: list?.projects ?? [],
    enabled: Boolean(userId),
    onScreen: () => Boolean(detailRef.current && !detailRef.current.closest("[inert]")),
    onEnded: projectsEnded,
  });
  // The open project's own answer can say it first (the window came back).
  const deniedProject = detailDenied && !linkedProjectId ? project : null;
  const endDenied = useEffectEvent(projectsEnded);
  const deniedId = deniedProject?.id;
  useEffect(() => {
    if (deniedProject) endDenied([deniedProject]);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once for each project
  }, [deniedId]);
  const activeDocument = linkedProjectId && !picked && detail?.documents.some(({ id }) => id === initialDocumentId)
    ? initialDocumentId : null;
  useEffect(() => {
    if (!activeDocument) return;
    document.getElementById(`project-doc-${activeDocument}`)?.scrollIntoView?.({ block: "nearest" });
  }, [activeDocument]);
  const ownTransfers = project && transfers?.projectId === project.id ? transfers : null;
  // Nobody can bring a file in as a viewer, so none is asked for.
  const sentFiles = ownTransfers?.failed ? "failed" : ownTransfers || !project || project.role === "viewer" || isLooseSurveyDocuments(project.id) ? "ready" : "loading";
  // "No project" (your Survey documents outside one) leads the first page's list.
  const showLoose = Boolean(list?.looseSurveyCount) &&
    (!needle || matchesSearch(`${LOOSE_SURVEY_DOCUMENTS.name} Survey documents not in a project`, needle));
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
      onAction={() => void newProject()}
    />
  ) : noMatch ? (
    <HomeEmptyState
      top={48}
      icon="search"
      line="No projects match your search"
      description={searchedFor(query)}
      secondaryLabel="Clear search"
      onSecondary={() => setQuery("")}
    />
  ) : null;
  const emptyText = noMatch ? "No projects match your search." : null;

  const openProject = useRef<ProjectEntry | null>(null);
  useEffect(() => {
    openProject.current = !linkedProjectId && (twoPane || drilled) ? picked : null;
  });
  useEffect(() => {
    forgetProjectUnderDocument();
    return () => keepProjectUnderDocument(openProject.current);
  }, []);

  function pick(entry: ProjectEntry) {
    keepProjectForBack(entry);
    setPicked(entry);
    setDrilled(true);
    setDocumentQuery("");
    setTab("files");
  }

  const limitToast = (text: string) => toast.show({
    kind: "error", text, duration: PLAN_LIMIT_MS,
    action: purchaseUiHidden() || !onSeePlans ? undefined : { label: "See plans", onClick: onSeePlans },
  });
  /** True when the plan has no room for one more project, and says so. */
  async function atProjectLimit(): Promise<boolean> {
    if (!userId) return false;
    const reason = await projectLimitFor(accountPlan, userId);
    if (reason) limitToast(reason);
    return Boolean(reason);
  }
  async function newProject() {
    if (!await atProjectLimit()) setNamingProject(true);
  }
  async function duplicateProjects(entries: ProjectEntry[]) {
    if (!await atProjectLimit()) await projectActions.duplicate(entries, (list?.projects ?? []).map(({ name }) => name));
  }

  /** Files go into a project one after another, and none of them opens. */
  async function addFiles(entry: Pick<ProjectEntry, "id" | "name">, files: File[]) {
    if (!onFile || !files.length) return;
    let added = 0;
    // Each upload says itself when it fails.
    for (const file of files) if (await onFile(file, entry.id, () => false, true)) added += 1;
    if (added) toast.show({ text: `Added ${countLabel(added, "file")} to ${entry.name}` });
    setDetailAttempt((value) => value + 1);
    setListAttempt((value) => value + 1);
  }

  /** Throws when it can't, and the row says why. */
  async function importSurveyDocument(entry: ProjectAsset, projectId: string) {
    if (!onFile) return;
    const inProject = !isLooseSurveyDocuments(projectId);
    const query = createClient().schema("public").from("documents").select("file_path")
      .eq("id", entry.id).is("user_archived_at", null).eq("archived", false).is("superseded_by", null);
    const { data, error } = await (inProject ? query.eq("project_id", projectId) : query.is("project_id", null)).maybeSingle();
    if (error || !data?.file_path) throw new Error("Could not find the Survey PDF.");
    await onFile(await downloadSurveyPdf(entry.name, data.file_path), inProject ? projectId : undefined);
  }

  /** A link back to Projects clears the project and document from the address. */
  function showAllProjects() {
    setDrilled(false);
    keepProjectForBack(null);
    setPicked(null);
    setDocumentQuery("");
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

  // Projects' Select mode and row menus (KAL-932, KAL-1001).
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
  const { teamOf, failed: teamFailed, reload: reloadTeams } = useProjectTeams(
    [...(list?.projects.map(({ id }) => id) ?? []), ...(project && !loose ? [project.id] : [])], listAttempt);
  const openTeam = (entry: ProjectEntry, link = false) => {
    setLinkFor(link);
    setTeamFor(entry);
  };
  const walksIn = (entry: ProjectEntry) => entry.id === project?.id && detail ? detail.walks : teamOf(entry.id)?.walks.map((id) => ({
    id, name: documentsById.get(id)?.name ?? "Walkthrough",
  })) ?? null;
  const ownerReason = (entry: ProjectEntry) => entry.role === "owner" ? null : PROJECT_OWNER_ONLY;
  const viewerReason = (entry: ProjectEntry) => entry.role === "viewer" ? PROJECT_EDIT_ONLY : null;
  const sendReason = (entry: ProjectEntry) =>
    viewerReason(entry) ?? (walksIn(entry)?.length === 0 ? "This project has no Walkthru documents to send" : null);
  const send = (entry: ProjectEntry, app: SendApp) => {
    const walks = walksIn(entry);
    if (walks?.length === 1) {
      toast.show({ text: `Sending to ${APP_NAMES[app]}…`, duration: 60_000, replaces: SEND_TOAST });
      void sendWalkTo(app, entry.id, walks[0], toast.show);
    } else setSending({ project: entry, app });
  };
  const exportProject = async (entry: ProjectEntry) => {
    try {
      const walks = await readProjectWalks(entry.id);
      if (walks.length) await exportProjectZip(entry, walks, toast.show);
      else toast.show({ text: "This project has no Walkthru documents to export." });
    } catch (error) {
      toast.show({ kind: "error", text: failureWords("Could not export the project.", error) });
    }
  };
  const runProjectAction = (key: string, entries: ProjectEntry[]) => {
    const entry = entries[0];
    if (!entry) return;
    if (key === "open") pick(entry);
    else if (key === "rename") projectActions.rename(entry);
    else if (key === "settings") setSettingsFor(entry);
    else if (key === "duplicate") void duplicateProjects(entries);
    else if (key === "survey" || key === "plot") send(entry, key);
    else if (key === "team") openTeam(entry);
    else if (key === "link") openTeam(entry, true);
    else if (key === "export") void exportProject(entry);
    else if (key === "leave") projectActions.leave(entry);
    else if (key === "delete") void projectActions.archive(entries);
  };
  const deleteReason = (entries: ProjectEntry[]) =>
    entries.map((entry) => projectActionReason(entry, "delete")).find(Boolean) ?? null;
  const rowActions = (entry: ProjectEntry): SwipeAction[] => isLooseSurveyDocuments(entry.id) ? [] : [
    { key: "share", label: "Share", reason: ownerReason(entry), run: () => runProjectAction("link", [entry]) },
    { key: "delete", label: "Delete", danger: true, reason: projectActionReason(entry, "delete"), run: () => runProjectAction("delete", [entry]) },
  ];
  // The one project menu of all three apps, in its order (KAL-1001).
  const projectMenu = (entry: ProjectEntry): RowMenuItem[] => [
    // An open project on a phone is already open.
    ...(showDetailOnPhone && countInHeader && entry.id === project?.id ? [] : [{ key: "open", label: "Open", icon: <HomeIcon name="document" /> }]),
    { key: "rename", label: "Rename", icon: SELECT_ICONS.rename, reason: projectActionReason(entry, "rename") },
    { key: "settings", label: "Project settings", icon: <HomeIcon name="settings" /> },
    { key: "duplicate", label: "Duplicate", icon: SELECT_ICONS.duplicate, reason: viewerReason(entry) },
    { key: "survey", label: "Send to Survey", icon: <HomeIcon name="surveyApp" />, line: true, reason: sendReason(entry) },
    { key: "plot", label: "Send to Plot", icon: <HomeIcon name="plotApp" />, reason: sendReason(entry) },
    { key: "team", label: "Manage team", icon: <HomeIcon name="users" />, line: true },
    { key: "link", label: "Share", icon: SELECT_ICONS.share, reason: ownerReason(entry) },
    { key: "export", label: "Export", icon: SELECT_ICONS.download, line: true },
    ...(projectActionReason(entry, "delete") && userId ? [{ key: "leave", label: "Leave project", icon: <HomeIcon name="signout" />, line: true }] : []),
    { key: "delete", label: "Delete", icon: SELECT_ICONS.delete, danger: true, reason: projectActionReason(entry, "delete") },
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
      {countInHeader ? null : listSelectToggle}
      <SelectModeBar
        section={!phone}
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
            key: "duplicate", label: "Duplicate", verb: "duplicate", icon: SELECT_ICONS.duplicate,
            can: pickedProjects.map(viewerReason).find(Boolean) ?? true,
            run: () => { runProjectAction("duplicate", pickedProjects); exitListSelect(); },
          },
          {
            key: "share", label: "Share", verb: "share", icon: SELECT_ICONS.share,
            can: pickedProjects.length > 1 ? "Share one project at a time" : (pickedProjects[0] && ownerReason(pickedProjects[0])) ?? true,
            run: () => { runProjectAction("link", pickedProjects); exitListSelect(); },
          },
          {
            key: "delete", label: "Delete", verb: "delete", icon: SELECT_ICONS.delete, danger: true,
            can: deleteReason(pickedProjects) ?? true,
            run: () => { runProjectAction("delete", pickedProjects); exitListSelect(); },
          },
        ]}
      />
    </>
  );
  const menuEntry = rowMenu.menu?.row ?? null;

  const paging = list && (list.previousOffset !== null || list.nextOffset !== null) ? (
    <nav aria-label="Project pages" className="mt-2 flex shrink-0 gap-[5px] border-t pt-2" style={{ borderColor: "var(--rule)" }}>
      <button type="button" className={BUTTON} disabled={list.previousOffset === null}
        onClick={() => { showAllProjects(); setOffset(list.previousOffset ?? offset); }}>Previous</button>
      <button type="button" className={BUTTON} disabled={list.nextOffset === null}
        onClick={() => { showAllProjects(); setOffset(list.nextOffset ?? offset); }}>Next</button>
    </nav>
  ) : null;

  const showDetailOnPhone = drilled || Boolean(linkedProjectId);
  const [filesToggleSlot, setFilesToggleSlot] = useState<HTMLElement | null>(null);
  const [filesBarSlot, setFilesBarSlot] = useState<HTMLElement | null>(null);
  const [filesPicked, setFilesPicked] = useState<number | null>(null);
  // One pane with a project open: the back gesture, Android's Back and a
  // swipe in from the left edge return to the project list, as Templates'
  // open template does and Survey's projects list does (KAL-931 P4).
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
  const phoneTitle = countInHeader && showDetailOnPhone ? project?.name ?? null : null;
  useEffect(() => {
    onPhoneTitle?.(phoneTitle);
    return () => onPhoneTitle?.(null);
  }, [onPhoneTitle, phoneTitle]);

  const backToProjects = countInHeader ? (
    <button type="button" className={`${BUTTON} ${PHONE_CONTROL}`} aria-label="All projects" onClick={showAllProjects}>
      <HomeIcon name="chevronLeft" />
      Projects
    </button>
  ) : (
    <button type="button" className={BUTTON} onClick={showAllProjects}>All projects</button>
  );
  const documentSearch = (
    <HomeSearchField label="Search documents" placeholder={countInHeader ? "Search files" : undefined} narrow value={documentQuery} onChange={setDocumentQuery} />
  );
  const settingsButton = !project || loose ? null : (
    <button type="button" aria-label="Project settings" aria-haspopup="dialog" data-tip="Project settings" data-tip-side="below" className={ICON_BUTTON} onClick={() => setSettingsFor(project)}>
      <HomeIcon name="settings" size={14} />
    </button>
  );
  const newInProject = project && !loose && project.role !== "viewer" && onFile ? (
    <button type="button" className={`${BUTTON_PRIMARY} ${countInHeader ? PHONE_CONTROL : ""}`} aria-label={uploading ? "Uploading…" : "New / Import in project"}
      disabled={uploading} onClick={() => setPicker({ project })}>
      <NewImportWords uploading={uploading} />
    </button>
  ) : null;
  const sendButton = (entry: ProjectEntry, app: SendApp) => {
    const reason = sendReason(entry);
    return (
      <button key={app} type="button" className={`${BUTTON} ${CARD_BUTTON} ${reason ? "cursor-not-allowed! border-[var(--border-1)]! text-[var(--disabled-ink)]!" : ""}`} aria-disabled={reason ? true : undefined}
        data-plain-states={reason ? "" : undefined} data-tip={reason ?? undefined} data-tip-side="below"
        onClick={() => reason ? toast.show({ text: reason }) : send(entry, app)}>
        <HomeIcon name={app === "plot" ? "plotApp" : "surveyApp"} size={14} />
        Send to {APP_NAMES[app]}
      </button>
    );
  };
  const filesSelect = countInHeader && showDetailOnPhone ? {
    toggle: filesToggleSlot,
    bar: filesBarSlot,
    onPicking: setFilesPicked,
    tools: project && !loose ? (
      <>
        <button type="button" aria-label="Manage team" aria-haspopup="dialog" className={PHONE_TOOL} onClick={() => openTeam(project)}>
          <HomeIcon name="users" size={18} />
        </button>
        <RowMoreButton name={project.name} label="Project menu" menuId={project.id} open={menuEntry?.id === project.id}
          onOpen={(at) => rowMenu.open(project, at)} />
      </>
    ) : null,
  } : null;
  const canRename = project !== null && !loose && projectActionReason(project, "rename") === null;
  const nameDraft = useProjectNameDraft(canRename ? project : null, projectActions.renameTo);

  // Files from the computer: over a project's row they go into that project,
  // anywhere else on the page into the open one (Survey's Projects).
  const { dropProps, overlay: dropOverlay } = useFileDropZone({
    enabled: Boolean(onFile),
    resolveTarget: (event) => {
      const row = (event.target as Element | null)?.closest?.("[data-project-id]") ?? null;
      const target = resolveProjectDropTarget({
        rowProjectId: row?.getAttribute("data-project-id") ?? null,
        openProject: loose ? null : project,
        projects: matches ?? [],
        canAdd: ({ role }) => role !== "viewer",
      });
      return target && { ...target, el: target.kind === "project-row" ? row : detailRef.current };
    },
    onDropFiles: (files, { projectId, projectName }) => {
      if (projectId) void addFiles({ id: projectId, name: projectName ?? "" }, files);
    },
  });
  // Survey's words are about PDFs; Walkthru takes pictures, Visio, Excel and job files too.
  const shownDrop = dropOverlay && {
    ...dropOverlay,
    hint: dropOverlay.accept ? "" : dropOverlay.kind ? dropOverlay.hint : "Then drop files on it to add them",
  };

  return (
    // Home's section crossfade (lib/surface-swap.ts) fades this surface too;
    // it only renders while Projects is the section on screen.
    <main
      {...dropProps}
      className="flex min-h-0 w-full min-w-0 flex-1 flex-col"
      style={{ background: "var(--paper-deep)" }}
      data-surface="home"
      data-surface-current=""
    >
      <FileDropOverlay overlay={shownDrop} />
      {countInHeader && phoneHeaderSlot ? (
        <PhoneHeaderRow
          slot={phoneHeaderSlot}
          count={showDetailOnPhone
            ? filesPicked !== null ? `${filesPicked} selected`
              // An open project's count stands over its files, so its name has the header's width (KAL-1076).
              : loose && detail ? countLabel(detail.documents.length, "file") : " "
            : listSelectMode ? `${pickedProjects.length} selected` : count}
          countTestId="projects-count"
        >
          {showDetailOnPhone ? <span ref={setFilesToggleSlot} className="contents" /> : listSelectToggle}
        </PhoneHeaderRow>
      ) : null}
      {/* Survey's page head: a 20px title and its count, search on the right. */}
      <header data-toast-chrome="" className={`${PAGE_HEAD} ${countInHeader ? PHONE_HEAD : "phone:flex-wrap phone:gap-3 phone:px-3"}`}>
        {countInHeader ? null : (
          <div className={`${PAGE_HEAD_TITLE} shrink-0`}>
            <h1 className={PAGE_TITLE}>Projects</h1>
            <p className={PAGE_HEAD_COUNT} data-testid="projects-count"><CountWords label={count} /><ProjectNameSaveRow draft={nameDraft} /></p>
          </div>
        )}
        {countInHeader && showDetailOnPhone ? (
          <div className={`${PAGE_HEAD_ACTIONS} ${PHONE_HEAD_ACTIONS}`}>
            {filesPicked !== null ? <div ref={setFilesBarSlot} className="flex min-w-0 flex-1 items-center" /> : (
              <>
                {backToProjects}
                {project ? documentSearch : null}
                {project ? newInProject : null}
              </>
            )}
          </div>
        ) : countInHeader && listSelectMode ? (
          <div className={`${PAGE_HEAD_ACTIONS} ${PHONE_HEAD_ACTIONS}`}>{listSelectHead}</div>
        ) : noProjects ? null : (
          // No projects at all: no search over nothing, and the page's one button is the empty page's (as Archive).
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
            {countInHeader ? <NewProjectButton onClick={() => void newProject()} /> : null}
          </div>
        )}
      </header>
      {namingProject ? (
        <NewProjectDialog
          onClose={() => setNamingProject(false)}
          onCreated={(entry, files) => {
            setNamingProject(false);
            setQuery("");
            setOffset(0);
            setListAttempt((value) => value + 1);
            pick({ ...entry, creator: true });
            toast.show({ text: `Created ${entry.name}` });
            void addFiles(entry, files);
          }}
        />
      ) : null}
      {shownPicker && onFile ? <NewDocumentPicker
        open={picker !== null}
        project={shownPicker.project}
        onFile={(file, projectId, refused) => onFile(file, projectId, undefined, false, refused)}
        onClose={() => setPicker(null)}
        userId={userId}
        existingNames={(documents ?? []).map(({ name }) => name)}
      /> : null}
      <div className={`grid min-h-0 flex-1 gap-2 px-2 pb-2 ${twoPane ? "desk:grid-cols-[260px_minmax(0,1fr)]" : ""} phone:px-2.5 phone:pb-2.5 phone:pt-2`}>
        <ProjectListPane
          projects={shownProjects}
          search={needle}
          loading={!list && !listFailed}
          failed={notLoaded("Could not load projects.", listFailed, listResult)}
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
          onNewProject={() => void newProject()}
          teamOf={teamOf}
          looseCount={list?.looseSurveyCount}
          onReorder={needle ? undefined : (ids) => {
            const next = [...ids, ...order.filter((id) => !ids.includes(id))];
            setOrder(next);
            try {
              window.localStorage.setItem(ORDER_KEY, JSON.stringify(next));
            } catch {
              // Storage blocked: the order lasts for this visit.
            }
          }}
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
              {countInHeader ? (
                // A phone's page head holds the name, the count and New /
                // Import, so the card says none of it again, as Survey's.
                // Team and the project's menu stand at the head of the files.
                loose || coverPath || description ? (
                  <div className="flex min-w-0 shrink-0 items-center gap-3 px-2.5 pb-3 pt-[11px]" data-testid="project-detail-head">
                    {coverPath ? <ProjectCover path={coverPath} /> : null}
                    {loose ? <span className={PAGE_COUNT}>Your Survey documents outside a project</span> : null}
                    {description ? <p data-project-description="" className="min-w-0 truncate text-[12px] text-[var(--ink-muted)]">{description}</p> : null}
                  </div>
                ) : null
              ) : (
              <div className="@container shrink-0">
              <div className={DETAIL_HEAD} data-testid="project-detail-head">
                <nav aria-label="Breadcrumb" className={`flex shrink-0 items-center gap-2 ${linkedProjectId || !twoPane ? "" : "desk:hidden"}`}>
                  {backToProjects}
                  {linkedProjectId === project.id ? <span aria-current="page" className="sr-only">{project.name}</span> : null}
                </nav>
                {/* The name keeps its whole width: where the buttons don't fit
                    beside it, they wrap under it (KAL-1001). */}
                <div className="flex min-w-0 max-w-full flex-[999_1_auto] items-center gap-3.5 phone:basis-full">
                  {coverPath ? <ProjectCover path={coverPath} /> : null}
                  <div className="min-w-0 flex-1">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <h2 className={DETAIL_TITLE} aria-label={project.name}>
                        {canRename ? <ProjectNameField draft={nameDraft} /> : project.name}
                      </h2>
                      {loose ? <span className={`shrink-0 ${PAGE_COUNT}`}>Your Survey documents outside a project</span> : null}
                    </div>
                    {description ? <p data-project-description="" className="mt-0.5 truncate text-[12px] text-[var(--ink-muted)]">{description}</p> : null}
                  </div>
                </div>
                <div className="flex min-w-0 max-w-full flex-[1_1_auto] flex-wrap items-center gap-2">
                  {settingsButton}
                  {newInProject}
                  {loose ? null : (
                    <>
                      {sendButton(project, "survey")}
                      {sendButton(project, "plot")}
                      <button type="button" className={BUTTON} aria-haspopup="dialog" onClick={() => openTeam(project)}>
                        <HomeIcon name="users" size={12} />
                        Manage team
                      </button>
                    </>
                  )}
                  {/* Kept in place on the other tabs, so the heading never changes height.
                      Where the pane is too narrow for one row of buttons, the
                      search runs its width, as Survey's. */}
                  <div className={`ml-auto flex min-w-0 flex-none items-center justify-end gap-2 @max-[820px]:ml-0 @max-[820px]:flex-[1_1_100%] ${tab !== "files" && !loose ? "invisible" : ""}`}>
                    {documentSearch}
                    {loose ? null : <ProjectViewSwitch view={view} onView={setView} />}
                  </div>
                </div>
              </div>
              </div>
              )}
              <div className="project-page">
                {loose ? null : <ProjectTabs value={tab} onChange={setTab} />}
                <div className={loose ? "flex min-h-0 flex-1 flex-col overflow-y-auto" : "project-page__body"}>
                  <div id="project-tab-panel" role={loose ? undefined : "tabpanel"} aria-labelledby={loose ? undefined : `project-tab-${tab}`} className="project-page__panel">
                    {tab === "photos" && !loose ? (
                      <ProjectPhotos key={project.id} project={project} team={teamOf(project.id)} userId={userId} />
                    ) : tab === "activity" && !loose ? (
                      <ProjectActivity key={project.id} project={project} team={teamOf(project.id)} documents={detail?.walks ?? []} userId={userId} />
                    ) : (
                      <div className="flex flex-1 flex-col px-3.5 py-2.5 phone:px-2.5 phone:pt-1.5">
                        <ProjectDetailBody
                          project={project}
                          detail={detail}
                          failed={notLoaded("Could not load this project’s files.", detailFailed, detailResult)}
                          transfers={ownTransfers?.list ?? []}
                          sentFiles={sentFiles}
                          onRetrySent={() => setTransfersAttempt((value) => value + 1)}
                          editableWalkIds={editableWalkIds}
                          documentsById={documentsById}
                          selectedDocumentId={activeDocument}
                          query={documentQuery}
                          onClearQuery={() => setDocumentQuery("")}
                          view={view}
                          phoneSelect={filesSelect}
                          uploading={uploading}
                          onNew={project.role !== "viewer" && onFile ? () => setPicker({ project }) : undefined}
                          userId={userId}
                          onChanged={() => {
                            setDetailAttempt((value) => value + 1);
                            reloadTeams();
                            onChanged?.();
                          }}
                          onImportPdf={onFile ? (entry) => importSurveyDocument(entry, project.id) : undefined}
                          onRetry={() => {
                            setDetailResult(null);
                            setDetailAttempt((value) => value + 1);
                          }}
                        />
                      </div>
                    )}
                  </div>
                  {loose || countInHeader ? null : <ProjectTeamColumn team={teamOf(project.id)} userId={userId} failed={teamFailed} onRetry={reloadTeams} />}
                </div>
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
                <div role="alert" className="grid justify-items-start gap-2">
                  <p className={PAGE_COUNT}>{notLoaded("Could not load this project.", detailFailed, detailResult)}</p>
                  <TryAgainButton className={BUTTON} onAgain={() => {
                    setDetailResult(null);
                    setDetailAttempt((value) => value + 1);
                  }} />
                </div>
              )}
            </div>
          ) : !linkedProjectId && noProjects ? (
            emptyLook
          ) : !linkedProjectId && list && total === 0 ? (
            <p className={`px-4 py-10 text-center ${PAGE_COUNT}`}>
              {showLoose ? `Select ${LOOSE_SURVEY_DOCUMENTS.name} to see your Survey documents.` : "Try a different project name."}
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
        at={rowMenu.menu?.at ?? null}
        label={`Actions for ${menuEntry?.name ?? "project"}`}
        items={menuEntry ? projectMenu(menuEntry) : []}
        onClose={rowMenu.close}
        onExplain={(reason) => toast.show({ text: reason })}
        onPick={(key) => runProjectAction(key, menuEntry ? [menuEntry] : [])}
      />
      {teamFor && userId ? (
        <ManageTeamDialog
          project={teamFor}
          user={account ?? { id: userId, name: null, email: null }}
          plan={accountPlan}
          openInvite={linkFor}
          onChanged={reloadTeams}
          onClose={() => setTeamFor(null)}
        />
      ) : null}
      {settingsFor ? (
        <ProjectSettingsDialog
          project={settingsFor}
          onClose={() => setSettingsFor(null)}
          onSaved={() => {
            setSettingsFor(null);
            setListAttempt((value) => value + 1);
            setDetailAttempt((value) => value + 1);
            toast.show({ text: "Project settings saved" });
          }}
        />
      ) : null}
      {sending ? <SendProjectDialog project={sending.project} app={sending.app} toast={toast.show} onClose={() => setSending(null)} /> : null}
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

// A copy or an answer without its lists can't be drawn: a kept `{}` took all
// of Home down with it. Such a copy is passed over and such an answer is a
// failed one.
function hasItsLists(value: unknown): boolean {
  if (!value || typeof value !== "object") return false;
  const answer = value as Record<string, unknown>;
  return "projects" in answer
    ? Array.isArray(answer.projects)
    : ["walks", "documents", "drawings"].every((list) => Array.isArray(answer[list]));
}

function keptCopy<T>(key: string): T | undefined {
  if (kept.has(key)) return kept.get(key) as T;
  try {
    const raw = globalThis.localStorage?.getItem(KEEP_PREFIX + key);
    if (raw) {
      const value = JSON.parse(raw) as T;
      if (!hasItsLists(value)) return undefined;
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

function forget(key: string) {
  kept.delete(key);
  try {
    globalThis.localStorage?.removeItem(KEEP_PREFIX + key);
  } catch {
    // Storage blocked: nothing was kept there.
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
        // Taken off the project: the copy kept from before goes too.
        const denied = response.status === 403 || response.status === 404;
        if (denied && key) forget(key);
        if (!controller.signal.aborted && (denied || copy === undefined)) set({ path, error: true, status: response.status });
        return;
      }
      const data = (await response.json()) as T;
      if (!hasItsLists(data)) throw new Error("The answer has no lists");
      if (key) keep(key, data);
      if (!controller.signal.aborted) set({ path, data });
    })
    .catch(() => {
      if (!controller.signal.aborted && copy === undefined) set({ path, error: true });
    });
  return () => controller.abort();
}
