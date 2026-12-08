import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Linking, Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { ChevronLeft, ChevronRight, FileText, Folder, Search } from "lucide-react-native";
import { plotProjectUrl, plotWalkUrl } from "@walkthrough/shared";
import { makeStyles, useTheme } from "@/appearance";
import { fonts, radii } from "@/theme";
import { Button, SectionLabel } from "@/components/ui";
import { EmptyState, HomeHeader, ListPanel, SearchField } from "@/components/home";
import { ICON_STROKE, LIST_PANEL, countLabel } from "@/phoneLayout";
import { mobileAppUrl } from "@/lib/env";
import { mobileReleaseChannel } from "@/lib/releaseChannel";
import { useLayoutGlide, useReduceMotion } from "@/lib/motion";
import {
  assetCount,
  assetRows,
  filterAssets,
  isLooseSurveyDocuments,
  LOOSE_SURVEY_DOCUMENTS,
  otherAppAssets,
  plotDrawingUrl,
  surveyDocumentUrl,
  surveyLibraryDocumentUrl,
  type ProjectAssetLists,
  type ProjectAssetRow,
} from "@/lib/projectAssets";
import { supabase } from "@/lib/supabase";

type Entry = ProjectAssetRow;
type Page = { entries: Entry[]; hasNext: boolean; looseSurveyCount: number };
const PAGE_SIZE = 50;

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

/** Your own live Survey documents in no project, as Survey's Documents page counts them. */
async function looseSurveyDocuments(signal: AbortSignal, columns: string, head = false) {
  const { data: { session } } = await supabase.auth.getSession();
  const userId = session?.user.id ?? "";
  return supabase.schema("public").from("documents")
    .select(columns, head ? { head: true, count: "exact" } : undefined)
    .eq("user_id", userId)
    .is("project_id", null)
    .eq("archived", false)
    .is("superseded_by", null)
    .is("user_archived_at", null)
    .order("name")
    .order("id")
    .abortSignal(signal);
}

async function loadPage(offset: number, signal: AbortSignal): Promise<Page> {
  const db = supabase.schema("public");
  // The loose Survey documents row sits at the top of the first page only.
  const loose = offset === 0
    ? await looseSurveyDocuments(signal, "id", true).catch(() => null)
    : null;
  const { data, error } = await db.from("projects")
    .select("id,name")
    .is("user_archived_at", null)
    .order("name")
    .order("id")
    .range(offset, offset + PAGE_SIZE)
    .abortSignal(signal);
  if (error) throw error;
  const rows = data ?? [];
  return {
    entries: rows.slice(0, PAGE_SIZE),
    hasNext: rows.length > PAGE_SIZE,
    looseSurveyCount: loose && !loose.error ? loose.count ?? 0 : 0,
  };
}

export function ProjectsTab({ avatar, onAvatar }: { avatar: string; onAvatar: () => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const reduceMotion = useReduceMotion();
  const [project, setProject] = useState<Entry | null>(null);
  const [offset, setOffset] = useState(0);
  const [revision, refresh] = useState(0);
  const [page, setPage] = useState<Page | null>(null);
  const [detail, setDetail] = useState<(ProjectAssetLists & { othersFailed?: boolean }) | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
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
    if (project) {
      void loadProject(project.id, controller.signal)
        .then((next) => { if (!controller.signal.aborted) { setPulling(false); setDetail(next); } })
        .catch(fail);
    } else {
      void loadPage(offset, controller.signal)
        .then((next) => { if (!controller.signal.aborted) { setPulling(false); setPage(next); } })
        .catch(fail);
    }
    return () => controller.abort();
  }, [project, offset, revision]);

  function resetPage() {
    setPage(null);
    setDetail(null);
    setError(null);
  }

  function selectProject(next: Entry | null) {
    resetPage();
    setSearch("");
    setProject(next);
  }

  function turnPage(next: number) {
    resetPage();
    setOffset(next);
  }

  function openWalk(projectId: string, walkId: string) {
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
    void Linking.openURL(plotProjectUrl(projectId)).catch(() => {
      setError("Could not open the project in Plot.");
    });
  }

  function sendToPlot(projectId: string, walkId: string) {
    const link = new URL(plotWalkUrl(projectId, walkId));
    // Metro can send the QA simulator to a local Plot checkout.
    const qaOrigin = __DEV__ && process.env.EXPO_PUBLIC_PLOT_QA_ORIGIN;
    const target = qaOrigin ? new URL(`/${link.search}`, qaOrigin).href : link.href;
    void Linking.openURL(target).catch(() => {
      setError("Could not send the document to Plot.");
    });
  }

  const all = page?.entries ?? [];
  const entries = useMemo(() => {
    const query = search.trim().toLowerCase();
    return query ? all.filter((entry) => entry.name.toLowerCase().includes(query)) : all;
  }, [all, search]);
  const shown = useMemo(() => (detail ? filterAssets(detail, search) : null), [detail, search]);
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
    `${project?.id ?? ""}:${loaded}:${error ?? ""}:${detail?.othersFailed ? "partial" : ""}:${project ? (shown ? assetCount(shown) : -1) : entries.length}`,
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
        count={page && !project && offset === 0 && !page.hasNext ? countLabel(all.length, "project") : undefined}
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
          <SearchField value={search} onChangeText={setSearch} placeholder="Search projects" />
        )}
      </HomeHeader>
      <ListPanel>
        <ScrollView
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
          {!project && page && (all.length > 0 || looseCount > 0) && entries.length === 0 && !showLoose ? (
            <EmptyState Icon={Search} title={`No project matches “${search.trim()}”`} />
          ) : null}
          {!project && page && all.length === 0 && looseCount === 0 ? (
            <EmptyState Icon={Folder} title="No projects yet" text="Projects you make in Survey or Plot show here." />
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
          {project && shown && detail && (assetCount(detail) > 0 || detail.othersFailed) ? [
            looseProject ? null : assetSection("Walkthru documents", shown.walks, (entry, index) => (
              <View key={entry.id} style={[styles.row, index > 0 && styles.rowDivider]}>
                <Pressable
                  accessibilityRole="link"
                  onPress={() => openWalk(project.id, entry.id)}
                  style={({ pressed }) => [styles.rowMain, pressed && styles.pressed]}
                >
                  <View style={styles.rowText}>
                    <Text style={styles.rowTitle} numberOfLines={1}>{entry.name}</Text>
                    <Text style={styles.rowMeta}>Opens in your browser</Text>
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
            ), "No Walkthru documents yet."),
            assetSection("Survey documents", shown.surveyDocuments, otherAppRow("Survey", project.id)),
            assetSection("Plot drawings", shown.plotDrawings, otherAppRow("Plot", project.id)),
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
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.paperDeep },
  grow: { flex: 1 },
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
