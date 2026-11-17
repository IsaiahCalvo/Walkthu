import { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ArrowDownUp, EllipsisVertical, FolderOpen, RefreshCw, Search } from "lucide-react-native";
import type { Session } from "@supabase/supabase-js";
import {
  initializeLocalDatabase,
  listCachedWalkthroughs,
  type LocalWalkthrough,
} from "@/storage/localDatabase";
import { cacheRemoteWalkthroughs, syncOutbox } from "@/sync/syncQueue";
import { fonts, radius } from "@/theme";
import { makeStyles, useTheme } from "@/appearance";
import { Sheet } from "@/components/ui";
import { DashboardSyncStatus } from "./DashboardSyncStatus";
import { runDashboardRefresh } from "./dashboardRefresh";
import { PlanThumb } from "./PlanThumb";
import { filterWalkthroughs, formatEdited, type WalkthroughSort } from "./walkthroughList";

export function DashboardScreen({
  session,
  onOpenWalkthrough,
}: {
  session: Session;
  onOpenWalkthrough: (walkthrough: LocalWalkthrough) => void;
}) {
  const { colors, type, theme } = useTheme();
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const [walkthroughs, setWalkthroughs] = useState<LocalWalkthrough[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<WalkthroughSort>("edited");
  const [menuFor, setMenuFor] = useState<LocalWalkthrough | null>(null);

  async function refresh() {
    setLoading(true);
    try {
      const result = await runDashboardRefresh(session.user.id, {
        initialize: initializeLocalDatabase,
        listCachedWalkthroughs,
        cacheRemoteWalkthroughs: (userId) => cacheRemoteWalkthroughs({ userId }),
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

  const shown = useMemo(() => filterWalkthroughs(walkthroughs, search, sort), [walkthroughs, search, sort]);

  const menuActions = menuFor
    ? [
        { label: "Open", Icon: FolderOpen, run: () => onOpenWalkthrough(menuFor) },
        { label: "Refresh from the web", Icon: RefreshCw, run: () => void refresh() },
      ]
    : [];

  return (
    <View style={[styles.screen, { paddingTop: insets.top + 10 }]}>
      <View style={styles.titleRow}>
        <Text style={type.screenTitle}>Walkthroughs</Text>
        <Text style={styles.count}>{walkthroughs.length}</Text>
      </View>

      <View style={styles.tools}>
        <View style={styles.search}>
          <Search size={16} color={colors.inkMuted} strokeWidth={1.75} />
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Search walkthroughs"
            placeholderTextColor={colors.inkMuted}
            style={styles.searchInput}
            returnKeyType="search"
            autoCorrect={false}
            keyboardAppearance={theme}
          />
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Sort: ${sort === "edited" ? "Last edited" : "Name"}`}
          onPress={() => setSort(sort === "edited" ? "name" : "edited")}
          style={({ pressed }) => [styles.sort, pressed && styles.pressed]}
        >
          <ArrowDownUp size={14} color={colors.ink} strokeWidth={1.75} />
          <Text style={styles.sortText}>{sort === "edited" ? "Last edited" : "Name"}</Text>
        </Pressable>
      </View>

      {/* "Up to date." is the normal case and needs no banner. */}
      <DashboardSyncStatus message={syncMessage === "Up to date." ? null : syncMessage} style={styles.syncMessage} />

      <ScrollView
        refreshControl={<RefreshControl refreshing={loading} onRefresh={refresh} tintColor={colors.inkMuted} />}
        contentContainerStyle={styles.listWrap}
      >
        {loading && walkthroughs.length === 0 ? <ActivityIndicator color={colors.inkMuted} /> : null}
        {!loading && walkthroughs.length === 0 ? (
          <Text style={styles.empty}>
            Start a walkthrough on the web at walkthru.tools, then pull down here to bring it onto this phone.
          </Text>
        ) : null}
        {shown.length > 0 ? (
          <View style={styles.list}>
            {shown.map((walkthrough, index) => (
              <View key={walkthrough.id} style={[styles.row, index > 0 && styles.rowDivider]}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`More for ${walkthrough.name}`}
                  hitSlop={{ top: 12, bottom: 12, left: 8, right: 4 }}
                  onPress={() => setMenuFor(walkthrough)}
                  style={({ pressed }) => [styles.dots, pressed && styles.pressed]}
                >
                  <EllipsisVertical size={16} color={colors.inkMuted} />
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => onOpenWalkthrough(walkthrough)}
                  style={({ pressed }) => [styles.rowMain, pressed && styles.rowPressed]}
                >
                  <View style={styles.rowText}>
                    <Text style={type.title} numberOfLines={1}>
                      {walkthrough.name}
                    </Text>
                    <Text style={type.meta} numberOfLines={1}>
                      {[walkthrough.address, formatEdited(walkthrough.updated_at)].filter(Boolean).join(" · ")}
                    </Text>
                    <Text style={[type.label, styles.state]}>{walkthrough.status}</Text>
                  </View>
                  <PlanThumb floorId={walkthrough.default_floor_id} />
                </Pressable>
              </View>
            ))}
          </View>
        ) : null}
        {!loading && walkthroughs.length > 0 && shown.length === 0 ? (
          <Text style={styles.empty}>No walkthrough matches “{search.trim()}”.</Text>
        ) : null}
      </ScrollView>

      {/* A native Modal so the sheet also covers the tab bar, as Survey's do. */}
      <Modal visible={menuFor !== null} transparent animationType="none" onRequestClose={() => setMenuFor(null)}>
        <Sheet visible={menuFor !== null} title={menuFor?.name ?? ""} onClose={() => setMenuFor(null)}>
          {menuFor?.address ? <Text style={type.meta}>{menuFor.address}</Text> : null}
          <View style={styles.menu}>
            {menuActions.map(({ label, Icon, run }, index) => (
              <Pressable
                key={label}
                accessibilityRole="button"
                accessibilityLabel={label}
                onPress={() => {
                  setMenuFor(null);
                  run();
                }}
                style={({ pressed }) => [styles.menuRow, index > 0 && styles.rowDivider, pressed && styles.pressed]}
              >
                <Icon size={18} color={colors.inkSoft} strokeWidth={1.75} />
                <Text style={styles.menuText}>{label}</Text>
              </Pressable>
            ))}
          </View>
        </Sheet>
      </Modal>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.paperDeep },
  titleRow: { flexDirection: "row", alignItems: "baseline", gap: 10, paddingHorizontal: 16 },
  count: { fontFamily: fonts.mono, fontSize: 13, color: colors.inkMuted },
  tools: { flexDirection: "row", gap: 8, paddingHorizontal: 16, paddingTop: 14, paddingBottom: 12 },
  search: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    height: 40,
    paddingHorizontal: 10,
    borderWidth: 1,
    borderColor: colors.ruleStrong,
    borderRadius: radius,
    backgroundColor: colors.paper,
  },
  searchInput: { flex: 1, fontFamily: fonts.regular, fontSize: 15, color: colors.ink, paddingVertical: 0 },
  sort: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    height: 40,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: colors.ruleStrong,
    borderRadius: radius,
    backgroundColor: colors.paper,
  },
  sortText: { fontFamily: fonts.medium, fontSize: 13, color: colors.ink },
  syncMessage: {
    marginHorizontal: 16,
    marginBottom: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderLeftWidth: 2,
    borderColor: colors.accent,
    backgroundColor: colors.paper,
    color: colors.inkSoft,
    fontFamily: fonts.regular,
    fontSize: 13,
  },
  listWrap: { paddingHorizontal: 16, paddingBottom: 24, gap: 12 },
  list: {
    borderWidth: 1,
    borderColor: colors.rule,
    borderRadius: radius,
    backgroundColor: colors.paper,
    overflow: "hidden",
  },
  row: { flexDirection: "row", alignItems: "stretch" },
  rowDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.ruleStrong },
  dots: { width: 28, alignItems: "center", justifyContent: "center" },
  rowMain: { flex: 1, flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10, paddingRight: 10 },
  rowPressed: { backgroundColor: colors.pressed },
  pressed: { backgroundColor: colors.pressed },
  menu: {
    borderWidth: 1,
    borderColor: colors.rule,
    borderRadius: radius,
    overflow: "hidden",
  },
  menuRow: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 48, paddingHorizontal: 14 },
  menuText: { fontFamily: fonts.medium, fontSize: 15, color: colors.ink },
  rowText: { flex: 1, minWidth: 0, gap: 3 },
  state: { marginTop: 2, color: colors.inkMuted },
  empty: {
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: colors.ruleStrong,
    borderRadius: radius,
    padding: 18,
    fontFamily: fonts.regular,
    color: colors.inkMuted,
    lineHeight: 21,
  },
}));
