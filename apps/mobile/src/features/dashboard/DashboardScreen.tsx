import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase";
import {
  initializeLocalDatabase,
  listCachedWalkthroughs,
  type LocalWalkthrough,
} from "@/storage/localDatabase";
import { cacheRemoteWalkthroughs, syncOutbox } from "@/sync/syncQueue";
import { WalkthroughLogo } from "@/components/WalkthroughLogo";
import { DashboardSyncStatus } from "./DashboardSyncStatus";
import { runDashboardRefresh } from "./dashboardRefresh";

// Screen foreground ink (light theme). RN has no currentColor, so the mark
// takes its color explicitly; the accent node defaults to brand terracotta.
const FOREGROUND = "#14171f";

export function DashboardScreen({
  session,
  onOpenWalkthrough,
}: {
  session: Session;
  onOpenWalkthrough: (walkthrough: LocalWalkthrough) => void;
}) {
  const [walkthroughs, setWalkthroughs] = useState<LocalWalkthrough[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);

  async function refresh() {
    setLoading(true);
    try {
      const result = await runDashboardRefresh(session.user.id, {
        initialize: initializeLocalDatabase,
        listCachedWalkthroughs,
        cacheRemoteWalkthroughs: (userId) =>
          cacheRemoteWalkthroughs({ userId }),
        syncOutbox,
        publishWalkthroughs: setWalkthroughs,
      });
      setSyncMessage(result.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void refresh();
  }, []);

  return (
    <View style={styles.screen}>
      <View style={styles.brandBar}>
        <WalkthroughLogo size={28} color={FOREGROUND} />
      </View>
      <View style={styles.header}>
        <View>
          <Text style={styles.title}>Walkthroughs</Text>
          <Text style={styles.caption}>{session.user.email}</Text>
        </View>
        <Pressable onPress={() => supabase.auth.signOut()} style={styles.signOut}>
          <Text style={styles.signOutText}>Sign out</Text>
        </Pressable>
      </View>

      <DashboardSyncStatus message={syncMessage} style={styles.syncMessage} />

      <ScrollView
        refreshControl={<RefreshControl refreshing={loading} onRefresh={refresh} />}
        contentContainerStyle={styles.list}
      >
        {loading ? <ActivityIndicator /> : null}
        {!loading && walkthroughs.length === 0 ? (
          <Text style={styles.empty}>
            Create a walkthrough on the web companion, then pull to refresh here
            before entering the field.
          </Text>
        ) : null}
        {walkthroughs.map((walkthrough) => (
          <Pressable
            key={walkthrough.id}
            style={styles.item}
            onPress={() => onOpenWalkthrough(walkthrough)}
          >
            <Text style={styles.itemTitle}>{walkthrough.name}</Text>
            <Text style={styles.itemMeta}>
              {walkthrough.address || "No address"} · {walkthrough.status}
            </Text>
            <Text style={styles.itemDate}>
              Cached {new Date(walkthrough.updated_at).toLocaleString()}
            </Text>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#f7f8fa", paddingTop: 56 },
  brandBar: { paddingHorizontal: 16, paddingBottom: 10 },
  header: {
    paddingHorizontal: 16,
    paddingBottom: 14,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  title: { fontSize: 26, fontWeight: "700", color: "#14171f" },
  caption: { color: "#667085", marginTop: 2 },
  signOut: {
    borderWidth: 1,
    borderColor: "#cbd3df",
    borderRadius: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: "#fff",
  },
  signOutText: { color: "#344054", fontWeight: "600" },
  syncMessage: {
    marginHorizontal: 16,
    marginBottom: 12,
    borderRadius: 6,
    backgroundColor: "#eff6ff",
    color: "#1d4ed8",
    padding: 10,
  },
  list: { padding: 16, gap: 12 },
  empty: {
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: "#b9c2d0",
    borderRadius: 8,
    padding: 18,
    color: "#667085",
    lineHeight: 21,
    backgroundColor: "#fff",
  },
  item: {
    borderWidth: 1,
    borderColor: "#d8dde8",
    borderRadius: 8,
    backgroundColor: "#fff",
    padding: 16,
  },
  itemTitle: { fontSize: 18, fontWeight: "700", color: "#14171f" },
  itemMeta: { marginTop: 4, color: "#667085" },
  itemDate: { marginTop: 12, color: "#7b8494", fontSize: 12 },
});
