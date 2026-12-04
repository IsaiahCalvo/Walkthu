import { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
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
import * as Clipboard from "expo-clipboard";
import { ArrowDownUp, EllipsisVertical, FolderOpen, Link, PencilLine, RefreshCw, Search } from "lucide-react-native";
import type { Session } from "@supabase/supabase-js";
import {
  initializeLocalDatabase,
  createWalkthrough,
  listCachedWalkthroughs,
  renameWalkthrough,
  type LocalWalkthrough,
} from "@/storage/localDatabase";
import { walkthroughNameProblem } from "@/storage/walkthroughName";
import { cacheRemoteWalkthroughs, syncOutbox } from "@/sync/syncQueue";
import { fonts, radius } from "@/theme";
import { makeStyles, useTheme } from "@/appearance";
import { Button, Sheet } from "@/components/ui";
import { DashboardSyncStatus } from "./DashboardSyncStatus";
import { runDashboardRefresh } from "./dashboardRefresh";
import { PlanThumb } from "./PlanThumb";
import { mobileAppUrl } from "@/lib/env";
import {
  filterWalkthroughs,
  walkthroughStatusChips,
  formatEdited,
  walkthroughStatusLabel,
  walkthroughWebLink,
  type WalkthroughSort,
} from "./walkthroughList";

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
  const [status, setStatus] = useState<string | null>(null);
  const [menuFor, setMenuFor] = useState<LocalWalkthrough | null>(null);
  const [creating, setCreating] = useState(false);
  const [renaming, setRenaming] = useState<LocalWalkthrough | null>(null);
  const [draftName, setDraftName] = useState("");
  const [renameError, setRenameError] = useState<string | null>(null);
  const [savingName, setSavingName] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 2500);
    return () => clearTimeout(timer);
  }, [notice]);

  async function copyLink(walkthrough: LocalWalkthrough) {
    try {
      await Clipboard.setStringAsync(walkthroughWebLink(mobileAppUrl(), walkthrough.id));
      setNotice("Link copied. It opens on the web for people who can see this walkthrough.");
    } catch {
      setNotice("The link couldn't be copied.");
    }
  }

  function startRename(walkthrough: LocalWalkthrough) {
    setDraftName(walkthrough.name);
    setRenameError(null);
    setRenaming(walkthrough);
  }

  async function saveRename() {
    if (!renaming || savingName) return;
    const problem = walkthroughNameProblem(draftName);
    if (problem) {
      setRenameError(problem);
      return;
    }
    if (draftName.trim() === renaming.name) {
      setRenaming(null);
      return;
    }
    setSavingName(true);
    try {
      await renameWalkthrough({ id: renaming.id, ownerId: session.user.id, name: draftName });
      setWalkthroughs(await listCachedWalkthroughs(session.user.id));
      setRenaming(null);
      // Sends it now when online; offline it waits in the queue like Node edits.
      void refresh();
    } catch (error) {
      setRenameError(error instanceof Error ? error.message : "The name couldn't be saved.");
    } finally {
      setSavingName(false);
    }
  }

  async function saveNewWalkthrough() {
    if (savingName) return;
    setSavingName(true);
    try {
      const walkthrough = await createWalkthrough({ ownerId: session.user.id, name: draftName });
      setWalkthroughs((current) => [walkthrough, ...current]);
      setCreating(false);
      onOpenWalkthrough(walkthrough);
      void syncOutbox(session.user.id).catch(() => undefined);
    } catch (error) {
      setRenameError(error instanceof Error ? error.message : "Couldn’t create the walkthrough.");
    } finally {
      setSavingName(false);
    }
  }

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

  const statusChips = useMemo(() => walkthroughStatusChips(walkthroughs), [walkthroughs]);
  // A chosen status that no walk has any more falls back to All.
  const activeStatus = status !== null && statusChips.some((chip) => chip.status === status) ? status : null;
  const shown = useMemo(
    () => filterWalkthroughs(walkthroughs, search, sort, activeStatus),
    [walkthroughs, search, sort, activeStatus],
  );

  const menuActions = menuFor
    ? [
        { label: "Open", Icon: FolderOpen, run: () => onOpenWalkthrough(menuFor) },
        { label: "Rename", Icon: PencilLine, run: () => startRename(menuFor) },
        { label: "Copy link", Icon: Link, run: () => void copyLink(menuFor) },
        { label: "Refresh from the web", Icon: RefreshCw, run: () => void refresh() },
      ]
    : [];

  return (
    <View style={[styles.screen, { paddingTop: insets.top + 10 }]}>
      <View style={styles.titleRow}>
        <Text style={type.screenTitle}>Walkthroughs</Text>
        <Text style={styles.count}>
          {walkthroughs.length} walkthrough{walkthroughs.length === 1 ? "" : "s"}
        </Text>
      </View>

      <Button label="+ New Walkthrough" kind="primary" onPress={() => {
        setDraftName("");
        setRenameError(null);
        setCreating(true);
      }} />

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

      <FlatList
        data={shown}
        keyExtractor={(walkthrough) => walkthrough.id}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={refresh} tintColor={colors.inkMuted} />}
        contentContainerStyle={styles.listWrap}
        ListHeaderComponent={(
          <>
            {loading && walkthroughs.length === 0 ? <ActivityIndicator color={colors.inkMuted} /> : null}
            {!loading && walkthroughs.length === 0 ? (
              <Text style={styles.empty}>
                Create a walkthrough to get started.
              </Text>
            ) : null}
            {statusChips.length > 1 ? (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
                {[{ status: null as string | null, label: "All", count: walkthroughs.length }, ...statusChips].map((chip) => {
                  const selected = chip.status === activeStatus;
                  return (
                    <Pressable
                      key={chip.status ?? "all"}
                      accessibilityRole="radio"
                      accessibilityState={{ selected }}
                      accessibilityLabel={`${chip.label}, ${chip.count}`}
                      onPress={() => setStatus(chip.status)}
                      style={({ pressed }) => [styles.chip, selected && styles.chipSelected, pressed && styles.pressed]}
                    >
                      <Text style={styles.chipText}>{chip.label}</Text>
                      <Text style={styles.chipCount}>{chip.count}</Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            ) : null}
          </>
        )}
        renderItem={({ item: walkthrough, index }) => (
          <View style={[styles.row, index > 0 && styles.rowDivider]}>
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
                <Text style={styles.rowTitle} numberOfLines={1}>
                  {walkthrough.name}
                </Text>
                <Text style={type.meta} numberOfLines={1}>
                  {[walkthrough.address, formatEdited(walkthrough.updated_at)].filter(Boolean).join(" · ")}
                </Text>
                <Text style={[type.label, styles.state]}>{walkthroughStatusLabel(walkthrough.status)}</Text>
              </View>
              <PlanThumb floorId={walkthrough.default_floor_id} />
            </Pressable>
          </View>
        )}
        ListEmptyComponent={!loading && walkthroughs.length > 0 ? (
          <Text style={styles.empty}>No walkthrough matches “{search.trim()}”.</Text>
        ) : undefined}
      />

      {/* Floats over the list so the rows don't jump while it shows. */}
      {notice ? (
        <Text accessibilityLiveRegion="polite" style={styles.toast}>
          {notice}
        </Text>
      ) : null}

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

      <Modal visible={creating} transparent animationType="none" onRequestClose={() => { if (!savingName) setCreating(false); }}>
        <Sheet visible={creating} title="New walkthrough" hideDone onClose={() => { if (!savingName) setCreating(false); }}
          footer={<View style={styles.renameActions}>
            <Button label="Cancel" kind="quiet" disabled={savingName} onPress={() => setCreating(false)} />
            <Button label="Create" kind="primary" disabled={savingName} onPress={() => void saveNewWalkthrough()} />
          </View>}
        >
          <TextInput accessibilityLabel="Walkthrough name" placeholder="Walkthrough name"
            placeholderTextColor={colors.inkMuted} value={draftName} onChangeText={setDraftName}
            style={styles.nameInput} editable={!savingName} returnKeyType="done"
            onSubmitEditing={() => void saveNewWalkthrough()} />
          {renameError ? <Text accessibilityLiveRegion="polite" style={type.meta}>{renameError}</Text> : null}
        </Sheet>
      </Modal>

      <Modal visible={renaming !== null} transparent animationType="none" onRequestClose={() => setRenaming(null)}>
        {/* The sheet's own "Done" (and a tap outside) keeps the new name, as iOS
            does; Cancel is the way out without saving. */}
        <Sheet
          visible={renaming !== null}
          title="Rename walkthrough"
          hideDone
          onClose={() => void saveRename()}
          footer={
            <View style={styles.renameActions}>
              <Button label="Cancel" kind="quiet" onPress={() => setRenaming(null)} />
              <Button label="Save" kind="primary" disabled={savingName} onPress={() => void saveRename()} />
            </View>
          }
        >
          <TextInput
            accessibilityLabel="Walkthrough name"
            value={draftName}
            onChangeText={(text) => {
              setDraftName(text);
              setRenameError(null);
            }}
            autoFocus
            selectTextOnFocus
            maxLength={240}
            returnKeyType="done"
            onSubmitEditing={() => void saveRename()}
            style={styles.nameInput}
            placeholderTextColor={colors.inkMuted}
            keyboardAppearance={theme}
          />
          {renameError ? <Text style={styles.nameError}>{renameError}</Text> : null}
          <Text style={type.meta}>Saved on this phone now. It reaches the web when the phone is online.</Text>
        </Sheet>
      </Modal>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.paperDeep },
  titleRow: { flexDirection: "row", alignItems: "baseline", gap: 10, paddingHorizontal: 16 },
  count: { fontFamily: fonts.medium, fontSize: 13, color: colors.inkSoft },
  tools: { flexDirection: "row", gap: 8, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 12 },
  search: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    height: 34,
    paddingHorizontal: 10,
    borderWidth: 1,
    borderColor: colors.edge,
    borderRadius: radius,
    backgroundColor: colors.paper,
  },
  searchInput: { flex: 1, fontFamily: fonts.regular, fontSize: 14, color: colors.ink, paddingVertical: 0 },
  sort: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    height: 34,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: colors.edge,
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
  toast: {
    position: "absolute",
    left: 16,
    right: 16,
    bottom: 16,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: radius,
    borderWidth: 1,
    borderColor: colors.ruleStrong,
    backgroundColor: colors.paperRaised,
    color: colors.ink,
    fontFamily: fonts.regular,
    fontSize: 13,
    overflow: "hidden",
  },
  listWrap: { paddingHorizontal: 16, paddingBottom: 24, gap: 10 },
  // The same chips as the Nodes list on the plan.
  chipRow: { gap: 6 },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    minHeight: 32,
    paddingHorizontal: 11,
    borderRadius: radius,
    borderWidth: 1,
    borderColor: colors.ruleStrong,
    backgroundColor: colors.paper,
  },
  chipSelected: { borderColor: colors.accent, backgroundColor: colors.accentTint },
  chipText: { fontFamily: fonts.medium, fontSize: 13, color: colors.ink },
  chipCount: { fontFamily: fonts.mono, fontSize: 12, color: colors.inkMuted },
  row: { flexDirection: "row", alignItems: "stretch", backgroundColor: colors.paper },
  rowDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.ruleStrong },
  dots: { width: 44, alignItems: "center", justifyContent: "center" },
  rowMain: { flex: 1, flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 9, paddingRight: 12 },
  rowTitle: { fontFamily: fonts.semibold, fontSize: 14, color: colors.ink },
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
  nameInput: {
    height: 44,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: colors.edge,
    borderRadius: radius,
    backgroundColor: colors.paper,
    fontFamily: fonts.regular,
    fontSize: 16,
    color: colors.ink,
  },
  nameError: { fontFamily: fonts.regular, fontSize: 13, color: colors.dangerText },
  renameActions: { flexDirection: "row", justifyContent: "flex-end", gap: 8 },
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
