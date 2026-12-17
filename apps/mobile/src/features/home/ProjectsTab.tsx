import { useEffect, useRef, useState, type ReactNode } from "react";
import { Linking, Pressable, RefreshControl, ScrollView, Text, TextInput, View } from "react-native";
import { ChevronLeft, ChevronRight, FileText, Folder, Plus, Search } from "lucide-react-native";
import { plotProjectUrl, plotWalkUrl } from "@walkthrough/shared";
import { makeStyles, useTheme } from "@/appearance";
import { fonts, radii } from "@/theme";
import { Button, SectionLabel, SheetModal, useFocusWhenOpen } from "@/components/ui";
import { EmptyState, HomeHeader, ListPanel, SearchField } from "@/components/home";
import type { Anchor } from "@/components/popover";
import { ICON_STROKE, LIST_PANEL, countLabel } from "@/phoneLayout";
import { mobileAppUrl } from "@/lib/env";
import { mobileReleaseChannel } from "@/lib/releaseChannel";
import { useLayoutGlide, useReduceMotion } from "@/lib/motion";
import {
  assetCount,
  filterAssets,
  assetRows,
  isLooseSurveyDocuments,
  LOOSE_SURVEY_DOCUMENTS,
  otherAppAssets,
  plotDrawingUrl,
  surveyDocumentUrl,
  surveyLibraryDocumentUrl,
  type ProjectAssetLists,
  type ProjectAssetRow,
} from "@/lib/projectAssets";
import { listCachedWalkthroughs, type LocalWalkthrough } from "@/storage/localDatabase";
import { supabase } from "@/lib/supabase";
import { createProject, loadProjectPage, looseSurveyDocuments, PAGE_SIZE, type ProjectPage } from "./projectPage";

type Entry = ProjectAssetRow;

/**
 * One project's Walkthru documents, plus its Survey documents and Plot
 * drawings from Survey's suite asset list (as Walkthru web and Plot show
 * them). If that list can't be read, the Walkthru documents still show.
 */
async function loadProject(projectId: string, signal: AbortSignal): Promise<ProjectAssetLists & { othersFailed?: boolean }> {
  const db = supabase.schema("public");
  if (isLooseSurveyDocuments(projectId)) {
    const { data, error } = await looseSurveyDocuments(signal, "id,name");
    if (error) throw error;
    return { walks: [], surveyDocuments: assetRows(data), plotDrawings: [] };
  }
  const [walks, others] = await Promise.all([
    db.rpc("list_project_walkthroughs", { p_project_id: projectId }).abortSignal(signal),
    db.rpc("suite_list_project_assets", { p_project_id: projectId }).abortSignal(signal),
  ]);
  if (walks.error) throw walks.error;
  return {
    walks: assetRows(walks.data, "walkthrough_id"),
    ...(others.error ? { surveyDocuments: [], plotDrawings: [], othersFailed: true } : otherAppAssets(others.data)),
  };
}

export function ProjectsTab({ userId, avatar, onAvatar, onOpenWalkthrough }: {
  userId: string;
  avatar: string;
  onAvatar: (anchor: Anchor | null) => void;
  onOpenWalkthrough: (walkthrough: LocalWalkthrough) => void;
}) {
  const styles = useStyles();
  const { colors, theme } = useTheme();
  const reduceMotion = useReduceMotion();
  const [project, setProject] = useState<Entry | null>(null);
  const [offset, setOffset] = useState(0);
  const [revision, refresh] = useState(0);
  const [page, setPage] = useState<ProjectPage | null>(null);
  const [detail, setDetail] = useState<(ProjectAssetLists & { othersFailed?: boolean }) | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [creating, setCreating] = useState(false);
  const [draft, setDraft] = useState("");
  const [createError, setCreateError] = useState<string | null>(null);
  const nameInput = useFocusWhenOpen(creating);
  const creatingRef = useRef(false);
  const [saving, setSaving] = useState(false);
  const [assetQuery, setAssetQuery] = useState("");
  const [cached, setCached] = useState(new Map<string, LocalWalkthrough>());
  const matches = detail && filterAssets(detail, assetQuery);
  const needle = search.trim().toLowerCase();
  const complete = page?.query === "" && !page.hasNext && offset === 0;
  const remoteQuery = project || complete ? "" : needle;
  // Only a pull shows the spinner. A first load that turns the spinner off
  // during a row glide leaves it stuck on iOS.
  const [pulling, setPulling] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    const fail = () => {
      if (!controller.signal.aborted) {
        setPulling(false);
        setError(project ? "Could not load this project. Pull to try again." : "Could not load projects. Pull to try again.");
      }
    };
    let timer: ReturnType<typeof setTimeout> | undefined;
    if (project) {
      // Intersect the current user's cache with the project's returned rows.
      // A missed cache lookup still leaves the authenticated web link usable.
      if (!isLooseSurveyDocuments(project.id)) {
        void listCachedWalkthroughs(userId).then((walks) => {
          if (!controller.signal.aborted) setCached(new Map(walks.filter((walk) => !walk.archived_at).map((walk) => [walk.id, walk])));
        }).catch(() => { if (!controller.signal.aborted) setCached(new Map()); });
      }
      void loadProject(project.id, controller.signal)
        .then((next) => { if (!controller.signal.aborted) { setPulling(false); setDetail(next); } })
        .catch(fail);
    } else {
      const run = () => void loadProjectPage(offset, remoteQuery, controller.signal)
        .then((next) => { if (!controller.signal.aborted) { setPulling(false); setPage(next); } })
        .catch(fail);
      if (remoteQuery) timer = setTimeout(run, 180);
      else run();
    }
    return () => { clearTimeout(timer); controller.abort(); };
  }, [project, userId, offset, revision, remoteQuery]);

  function resetPage() {
    setPage(null);
    setDetail(null);
    setError(null);
  }

  function selectProject(next: Entry | null) {
    resetPage();
    setProject(next);
    setAssetQuery("");
    setCached(new Map());
  }

  async function saveProject() {
    if (creatingRef.current) return;
    creatingRef.current = true;
    setSaving(true);
    try {
      const created = await createProject(userId, draft);
      setCreating(false);
      setOffset(0);
      setSearch("");
      selectProject(created);
    } catch (problem) {
      setCreateError(problem instanceof Error ? problem.message : "Could not create the project. Try again.");
    } finally {
      creatingRef.current = false;
      setSaving(false);
    }
  }

  function turnPage(next: number) {
    resetPage();
    setOffset(next);
  }

  function openWalk(projectId: string, walkId: string) {
    const local = cached.get(walkId);
    if (local) return onOpenWalkthrough(local);
    const path = `/survey-projects/${encodeURIComponent(projectId)}/walks/${encodeURIComponent(walkId)}`;
    // Project links use the same release channel as the Projects tab.
    const origin = mobileReleaseChannel() === "nightly"
      ? "https://walkthru-nightly.kalvoe.com"
      : mobileAppUrl();
    void Linking.openURL(new URL(path, origin).toString()).catch(() => {
      setError("Could not open the document in your browser.");
    });
  }

  function openOtherApp(url: string, app: "Survey" | "Plot") {
    void Linking.openURL(url).catch(() => {
      setError(`Could not open the document in ${app}.`);
    });
  }

  function openInPlot(projectId: string) {
    const url = new URL(plotProjectUrl(projectId));
    url.searchParams.set("nightly", mobileReleaseChannel() === "nightly" ? "1" : "0");
    void Linking.openURL(url.href).catch(() => {
      setError("Could not open the project in Plot.");
    });
  }

  function sendToPlot(projectId: string, walkId: string) {
    const link = new URL(plotWalkUrl(projectId, walkId));
    link.searchParams.set("nightly", mobileReleaseChannel() === "nightly" ? "1" : "0");
    // Metro can send the QA simulator to a local Plot checkout.
    const qaOrigin = __DEV__ && process.env.EXPO_PUBLIC_PLOT_QA_ORIGIN;
    const target = qaOrigin ? new URL(`/${link.search}`, qaOrigin).href : link.href;
    void Linking.openURL(target).catch(() => {
      setError("Could not send the document to Plot.");
    });
  }

  const all = page?.entries ?? [];
  const entries = complete && needle ? all.filter((entry) => entry.name.toLowerCase().includes(needle)) : all;
  const loaded = project ? detail !== null : page !== null;
  const looseCount = page?.looseSurveyCount ?? 0;
  const showLoose = !project && looseCount > 0 && (() => {
    const words = search.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const text = `${LOOSE_SURVEY_DOCUMENTS.name} not in a project`.toLowerCase();
    return words.every((word) => text.includes(word));
  })();
  const looseProject = isLooseSurveyDocuments(project?.id);
  const channel = mobileReleaseChannel();

  // Rows that arrive or leave (a load, a search, an error) glide in place.
  useLayoutGlide(
    `${project?.id ?? ""}:${loaded}:${error ?? ""}:${detail?.othersFailed ? "partial" : ""}:${project ? (detail ? assetCount(detail) : -1) : entries.length}`,
    reduceMotion,
  );

  const assetSection = (
    title: string,
    rows: Entry[],
    renderRow: (entry: Entry, index: number) => ReactNode,
    emptyText?: string,
  ) => (rows.length || emptyText ? (
    <View key={title} style={styles.section}>
      <View style={styles.sectionHead}><SectionLabel>{title}</SectionLabel></View>
      {rows.length ? rows.map(renderRow) : <Text style={styles.sectionEmpty}>{emptyText}</Text>}
    </View>
  ) : null);

  const otherAppRow = (app: "Survey" | "Plot", projectId: string) => (entry: Entry, index: number) => (
    <Pressable
      key={entry.id}
      accessibilityRole="link"
      accessibilityLabel={`Open ${entry.name} in ${app}`}
      onPress={() => openOtherApp(app === "Survey"
        ? isLooseSurveyDocuments(projectId)
          ? surveyLibraryDocumentUrl(channel, entry.id)
          : surveyDocumentUrl(channel, projectId, entry.id)
        : plotDrawingUrl(channel, projectId, entry.id), app)}
      style={({ pressed }) => [styles.row, styles.rowMain, index > 0 && styles.rowDivider, pressed && styles.pressed]}
    >
      <View style={styles.rowText}>
        <Text style={styles.rowTitle} numberOfLines={1}>{entry.name}</Text>
        <Text style={styles.rowMeta}>Opens in {app}</Text>
      </View>
      <ChevronRight size={16} color={colors.inkMuted} strokeWidth={ICON_STROKE} />
    </Pressable>
  );

  return (
    <View style={styles.screen}>
      <HomeHeader
        title={project?.name ?? "Projects"}
        count={page && !project && offset === 0 && !page.hasNext ? countLabel(entries.length, "project") : undefined}
        avatar={avatar}
        onAvatar={onAvatar}
      >
        {project ? (
          <>
            {/* Survey's drill-in: "‹ Projects" on row two takes you back up. */}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Back to all projects"
              hitSlop={8}
              onPress={() => selectProject(null)}
              style={({ pressed }) => [styles.back, pressed && styles.backPressed]}
            >
              <ChevronLeft size={16} color={colors.inkSoft} strokeWidth={ICON_STROKE} />
              <Text style={styles.backText}>Projects</Text>
            </Pressable>
            <View style={styles.grow} />
            {isLooseSurveyDocuments(project.id) ? null
              : <Button size="compact" label="Open in Plot" onPress={() => openInPlot(project.id)} />}
          </>
        ) : (
          <>
            <SearchField value={search} onChangeText={(next) => {
              if (next.trim().toLowerCase() !== needle && !complete) turnPage(0);
              setSearch(next);
            }} placeholder="Search projects" />
            <Button size="compact" kind="primary" label="New" icon={<Plus size={11} color={colors.onAccent} strokeWidth={2} />}
              onPress={() => { setDraft(""); setCreateError(null); setCreating(true); }} />
          </>
        )}
      </HomeHeader>
      <ListPanel>
        <ScrollView
          keyboardShouldPersistTaps="handled"
          refreshControl={<RefreshControl refreshing={pulling} tintColor={colors.inkMuted}
            onRefresh={() => { setPulling(true); setError(null); refresh((value) => value + 1); }} />}
        >
          {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
          {/* The first load holds the rows' room with grey rows of their size, so nothing pops in. */}
          {!loaded && !error ? [0, 1, 2, 3].map((index) => (
            <View key={index} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
              style={[styles.row, styles.rowMain, index > 0 && styles.rowDivider]}>
              <View style={styles.rowText}>
                <View style={[styles.placeholderBar, { width: `${62 - index * 9}%` }]} />
                <View style={[styles.placeholderBar, styles.placeholderMeta]} />
              </View>
            </View>
          )) : null}
          {!project && page && needle && entries.length === 0 && !showLoose ? (
            <EmptyState Icon={Search} title={`No project matches “${search.trim()}”`} />
          ) : null}
          {!project && page && !needle && all.length === 0 && looseCount === 0 ? (
            <EmptyState Icon={Folder} title="No projects yet" text="Use New to create a project, or open a project from Survey or Plot." />
          ) : null}
          {project && detail?.othersFailed ? (
            <Text accessibilityRole="alert" style={styles.error}>
              Could not load Survey documents and Plot drawings. Pull to try again.
            </Text>
          ) : null}
          {project && detail && assetCount(detail) === 0 && !detail.othersFailed ? (
            looseProject ? (
              <EmptyState Icon={FileText} title="No Survey documents outside a project" />
            ) : (
              <EmptyState Icon={FileText} title="No documents here yet"
                text="Walkthru documents, Survey documents and Plot drawings in this project show here." />
            )
          ) : null}
          {project && detail && assetCount(detail) > 0 ? (
            <View style={styles.assetSearch}>
              <SearchField value={assetQuery} onChangeText={setAssetQuery} placeholder="Search documents" />
            </View>
          ) : null}
          {project && detail && matches && assetCount(detail) > 0 && assetCount(matches) === 0 ? (
            <EmptyState Icon={Search} title={`No document matches “${assetQuery.trim()}”`} />
          ) : null}
          {project && matches && assetCount(matches) > 0 ? [
            looseProject ? null : assetSection("Walkthru documents", matches.walks, (entry, index) => (
              <View key={entry.id} style={[styles.row, index > 0 && styles.rowDivider]}>
                <Pressable
                  accessibilityRole={cached.has(entry.id) ? "button" : "link"}
                  onPress={() => openWalk(project.id, entry.id)}
                  style={({ pressed }) => [styles.rowMain, pressed && styles.pressed]}
                >
                  <View style={styles.rowText}>
                    <Text style={styles.rowTitle} numberOfLines={1}>{entry.name}</Text>
                    <Text style={styles.rowMeta}>{cached.has(entry.id) ? "Open in Walkthru" : "Opens in your browser"}</Text>
                  </View>
                </Pressable>
                <Pressable
                  accessibilityRole="link"
                  accessibilityLabel={`Send ${entry.name} to Plot`}
                  onPress={() => sendToPlot(project.id, entry.id)}
                  style={({ pressed }) => [styles.action, pressed && styles.pressed]}
                >
                  <Text style={styles.actionText}>Send to Plot</Text>
                </Pressable>
              </View>
            ), assetQuery.trim() ? undefined : "No Walkthru documents yet."),
            assetSection("Survey documents", matches.surveyDocuments, otherAppRow("Survey", project.id)),
            assetSection("Plot drawings", matches.plotDrawings, otherAppRow("Plot", project.id)),
          ] : null}
          {showLoose ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => selectProject({ ...LOOSE_SURVEY_DOCUMENTS })}
              style={({ pressed }) => [styles.row, styles.rowMain, pressed && styles.pressed]}
            >
              <View style={styles.rowText}>
                <Text style={styles.rowTitle} numberOfLines={1}>{LOOSE_SURVEY_DOCUMENTS.name}</Text>
                <Text style={styles.rowMeta}>Not in a project · {countLabel(looseCount, "document")}</Text>
              </View>
              <ChevronRight size={16} color={colors.inkMuted} strokeWidth={ICON_STROKE} />
            </Pressable>
          ) : null}
          {!project ? entries.map((entry, index) => (
            <Pressable
              key={entry.id}
              accessibilityRole="button"
              onPress={() => selectProject(entry)}
              style={({ pressed }) => [styles.row, styles.rowMain, (index > 0 || showLoose) && styles.rowDivider, pressed && styles.pressed]}
            >
              <View style={styles.rowText}>
                <Text style={styles.rowTitle} numberOfLines={1}>{entry.name}</Text>
                <Text style={styles.rowMeta}>Documents in this project</Text>
              </View>
              <ChevronRight size={16} color={colors.inkMuted} strokeWidth={ICON_STROKE} />
            </Pressable>
          )) : null}
          {!project && page && (offset > 0 || page.hasNext) ? (
            <View style={styles.pages}>
              {offset > 0 ? <Button size="compact" label="Previous" onPress={() => turnPage(offset - PAGE_SIZE)} /> : null}
              {page.hasNext ? <Button size="compact" label="Next" onPress={() => turnPage(offset + PAGE_SIZE)} /> : null}
            </View>
          ) : null}
        </ScrollView>
      </ListPanel>
      <SheetModal visible={creating} title="New project" hideDone onClose={() => { if (!saving) setCreating(false); }}
        footer={<View style={styles.actions}>
          <Button label="Cancel" kind="quiet" disabled={saving} onPress={() => setCreating(false)} />
          <Button label="Create" kind="primary" disabled={saving || !draft.trim()} onPress={() => void saveProject()} />
        </View>}>
        <TextInput ref={nameInput} accessibilityLabel="Project name" placeholder="Project name"
          placeholderTextColor={colors.inkMuted} keyboardAppearance={theme} maxLength={200}
          value={draft} editable={!saving} onChangeText={(text) => { setDraft(text); setCreateError(null); }}
          style={styles.nameInput} returnKeyType="done" onSubmitEditing={() => void saveProject()} />
        {createError && <Text accessibilityRole="alert" style={styles.error}>{createError}</Text>}
      </SheetModal>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.paperDeep },
  grow: { flex: 1 },
  actions: { flexDirection: "row", justifyContent: "flex-end", gap: 8 },
  nameInput: { height: 44, paddingHorizontal: 12, borderWidth: 1, borderColor: colors.edge,
    borderRadius: radii.control, backgroundColor: colors.paperDeep, fontFamily: fonts.regular, fontSize: 16, color: colors.ink },
  assetSearch: { flexDirection: "row", padding: 10 },
  back: { height: 28, flexDirection: "row", alignItems: "center", gap: 2, paddingRight: 6 },
  backPressed: { opacity: 0.7 },
  backText: { fontFamily: fonts.semibold, fontSize: 13, color: colors.inkSoft },
  error: { padding: 10, fontFamily: fonts.medium, fontSize: 12, color: colors.dangerText },
  // Survey's project row: 64px, the name in bold and one meta line.
  row: { minHeight: LIST_PANEL.rowMinHeight, flexDirection: "row", alignItems: "stretch" },
  rowDivider: { borderTopWidth: 1, borderColor: colors.rule },
  rowMain: { flex: 1, flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 8, paddingHorizontal: 10 },
  rowText: { flex: 1, minWidth: 0 },
  rowTitle: { fontFamily: fonts.bold, fontSize: LIST_PANEL.title, color: colors.ink },
  rowMeta: { marginTop: 4, fontFamily: fonts.medium, fontSize: LIST_PANEL.meta, color: colors.inkMuted },
  action: { justifyContent: "center", paddingHorizontal: 12 },
  actionText: { fontFamily: fonts.semibold, fontSize: 13, color: colors.ink },
  pressed: { backgroundColor: colors.pressed },
  placeholderBar: { height: 12, borderRadius: 3, backgroundColor: colors.rule },
  placeholderMeta: { marginTop: 8, height: 9, width: "34%" },
  // A section per app: Walkthru's own documents first, then Survey's and Plot's.
  section: { borderBottomWidth: 1, borderColor: colors.rule },
  sectionHead: { paddingHorizontal: 10, paddingTop: 12, paddingBottom: 4 },
  sectionEmpty: { paddingHorizontal: 10, paddingBottom: 12, fontFamily: fonts.medium, fontSize: LIST_PANEL.meta, color: colors.inkMuted },
  pages: { flexDirection: "row", justifyContent: "center", gap: 8, padding: 10, borderTopWidth: 1, borderColor: colors.rule },
}));
