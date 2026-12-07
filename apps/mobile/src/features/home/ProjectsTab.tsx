import { useEffect, useState } from "react";
import { Linking, Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { ChevronLeft, ChevronRight, FileText, Folder } from "lucide-react-native";
import { plotProjectUrl, plotWalkUrl } from "@walkthrough/shared";
import { makeStyles, useTheme } from "@/appearance";
import { fonts, radii } from "@/theme";
import { Button } from "@/components/ui";
import { EmptyState, HomeHeader, ListPanel } from "@/components/home";
import { ICON_STROKE, LIST_PANEL, countLabel } from "@/phoneLayout";
import { mobileAppUrl } from "@/lib/env";
import { mobileReleaseChannel } from "@/lib/releaseChannel";
import { supabase } from "@/lib/supabase";

type Entry = { id: string; name: string };
type Page = { entries: Entry[]; hasNext: boolean };
const PAGE_SIZE = 50;

async function loadPage(projectId: string | null, offset: number, signal: AbortSignal): Promise<Page> {
  const db = supabase.schema("public");
  if (projectId) {
    const { data, error } = await db.rpc("list_project_walkthroughs", {
      p_project_id: projectId,
    }).abortSignal(signal);
    if (error) throw error;
    return {
      entries: (data ?? []).map((row: { walkthrough_id: string; name: string }) => ({
        id: row.walkthrough_id,
        name: row.name,
      })),
      hasNext: false,
    };
  }
  const { data, error } = await db.from("projects")
    .select("id,name")
    .is("user_archived_at", null)
    .order("name")
    .order("id")
    .range(offset, offset + PAGE_SIZE)
    .abortSignal(signal);
  if (error) throw error;
  const rows = data ?? [];
  return { entries: rows.slice(0, PAGE_SIZE), hasNext: rows.length > PAGE_SIZE };
}

export function ProjectsTab({ avatar, onAvatar }: { avatar: string; onAvatar: () => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const [project, setProject] = useState<Entry | null>(null);
  const [offset, setOffset] = useState(0);
  const [revision, refresh] = useState(0);
  const [page, setPage] = useState<Page | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    void loadPage(project?.id ?? null, offset, controller.signal)
      .then((next) => {
        if (!controller.signal.aborted) setPage(next);
      })
      .catch(() => {
        if (!controller.signal.aborted) setError("Could not load projects. Pull to try again.");
      });
    return () => controller.abort();
  }, [project, offset, revision]);

  function resetPage() {
    setPage(null);
    setError(null);
  }

  function selectProject(next: Entry | null) {
    resetPage();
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
      setError("Could not open the walkthrough in your browser.");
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
      setError("Could not send the walkthrough to Plot.");
    });
  }

  const entries = page?.entries ?? [];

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
            <Button size="compact" label="Open in Plot" onPress={() => openInPlot(project.id)} />
          </>
        ) : null}
      </HomeHeader>
      <ListPanel>
        <ScrollView
          refreshControl={<RefreshControl refreshing={!page && !error} tintColor={colors.inkMuted}
            onRefresh={() => { resetPage(); refresh((value) => value + 1); }} />}
        >
          {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
          {page && entries.length === 0 ? (
            project ? (
              <EmptyState Icon={FileText} title="No walkthroughs here yet" text="Walkthroughs linked to this project show here." />
            ) : (
              <EmptyState Icon={Folder} title="No projects yet" text="Projects you make in Survey or Plot show here." />
            )
          ) : null}
          {entries.map((entry, index) => project ? (
            <View key={entry.id} style={[styles.row, index > 0 && styles.rowDivider]}>
              <Pressable
                accessibilityRole="link"
                onPress={() => openWalk(project.id, entry.id)}
                style={({ pressed }) => [styles.rowMain, pressed && styles.pressed]}
              >
                <View style={styles.tile}>
                  <FileText size={18} color={colors.inkSoft} strokeWidth={ICON_STROKE} />
                </View>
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
          ) : (
            <Pressable
              key={entry.id}
              accessibilityRole="button"
              onPress={() => selectProject(entry)}
              style={({ pressed }) => [styles.row, styles.rowMain, index > 0 && styles.rowDivider, pressed && styles.pressed]}
            >
              <View style={[styles.tile, styles.folderTile]}>
                <Folder size={18} color={colors.accent} strokeWidth={ICON_STROKE} />
              </View>
              <View style={styles.rowText}>
                <Text style={styles.rowTitle} numberOfLines={1}>{entry.name}</Text>
                <Text style={styles.rowMeta}>Walkthroughs in this project</Text>
              </View>
              <ChevronRight size={16} color={colors.inkMuted} strokeWidth={ICON_STROKE} />
            </Pressable>
          ))}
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
  // Survey's project row: 64px, a 40px folder tile, the name and one meta line.
  row: { minHeight: LIST_PANEL.rowMinHeight, flexDirection: "row", alignItems: "stretch" },
  rowDivider: { borderTopWidth: 1, borderColor: colors.rule },
  rowMain: { flex: 1, flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 8, paddingHorizontal: 10 },
  tile: {
    width: LIST_PANEL.folderTile,
    height: LIST_PANEL.folderTile,
    borderRadius: radii.card,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.paperRaised2,
  },
  folderTile: { backgroundColor: colors.accentTint },
  rowText: { flex: 1, minWidth: 0 },
  rowTitle: { fontFamily: fonts.bold, fontSize: LIST_PANEL.title, color: colors.ink },
  rowMeta: { marginTop: 4, fontFamily: fonts.medium, fontSize: LIST_PANEL.meta, color: colors.inkMuted },
  action: { justifyContent: "center", paddingHorizontal: 12 },
  actionText: { fontFamily: fonts.semibold, fontSize: 13, color: colors.ink },
  pressed: { backgroundColor: colors.pressed },
  pages: { flexDirection: "row", justifyContent: "center", gap: 8, padding: 10, borderTopWidth: 1, borderColor: colors.rule },
}));
