import { useEffect, useState } from "react";
import { Linking, Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { plotProjectUrl, plotWalkUrl } from "@walkthrough/shared";
import { makeStyles, useTheme } from "@/appearance";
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

export function ProjectsTab() {
  const styles = useStyles();
  const { type, colors } = useTheme();
  const insets = useSafeAreaInsets();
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

  return (
    <View style={[styles.screen, { paddingTop: insets.top + 10 }]}>
      {project ? (
        <Pressable accessibilityRole="button" onPress={() => selectProject(null)} style={styles.row}>
          <Text style={type.body}>All projects</Text>
        </Pressable>
      ) : null}
      <Text style={[type.screenTitle, styles.title]}>{project?.name ?? "Projects"}</Text>
      {project ? (
        <Pressable accessibilityRole="link" onPress={() => openInPlot(project.id)} style={styles.row}>
          <Text style={type.body}>Open in Plot</Text>
        </Pressable>
      ) : null}
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={!page && !error} tintColor={colors.inkMuted}
          onRefresh={() => { resetPage(); refresh((value) => value + 1); }} />}
      >
        {error ? <Text accessibilityRole="alert" style={type.meta}>{error}</Text> : null}
        {page?.entries.length === 0 ? (
          <Text style={type.meta}>{project ? "No walkthroughs are linked to this project yet." : "No projects yet."}</Text>
        ) : null}
        {page?.entries.map((entry) => (
          <View key={entry.id}>
            <Pressable accessibilityRole={project ? "link" : "button"}
              onPress={() => project ? openWalk(project.id, entry.id) : selectProject(entry)}
              style={styles.row}>
              <Text style={type.body}>{entry.name}</Text>
              {project ? <Text style={type.meta}>Open in browser</Text> : null}
            </Pressable>
            {project ? <Pressable accessibilityRole="link" accessibilityLabel={`Send ${entry.name} to Plot`}
              onPress={() => sendToPlot(project.id, entry.id)} style={styles.row}>
              <Text style={type.body}>Send to Plot</Text>
            </Pressable> : null}
          </View>
        ))}
        {!project && page && (offset > 0 || page.hasNext) ? (
          <View style={styles.pages}>
            {offset > 0 ? (
              <Pressable accessibilityRole="button" style={styles.row} onPress={() => turnPage(offset - PAGE_SIZE)}>
                <Text style={type.body}>Previous</Text>
              </Pressable>
            ) : null}
            {page.hasNext ? (
              <Pressable accessibilityRole="button" style={styles.row} onPress={() => turnPage(offset + PAGE_SIZE)}>
                <Text style={type.body}>Next</Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}
      </ScrollView>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.paper },
  title: { paddingHorizontal: 16, paddingBottom: 12 },
  content: { paddingHorizontal: 16, paddingBottom: 16 },
  row: {
    minHeight: 44,
    justifyContent: "center",
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: colors.ruleStrong,
  },
  pages: { flexDirection: "row", gap: 12 },
}));
