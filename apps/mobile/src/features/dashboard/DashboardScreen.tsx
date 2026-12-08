import { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import * as Clipboard from "expo-clipboard";
import { ArrowDownUp, EllipsisVertical, FileText, FolderOpen, Link, PencilLine, Plus, RefreshCw, Search } from "lucide-react-native";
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
import { fonts, radii, radius } from "@/theme";
import { makeStyles, useTheme } from "@/appearance";
import { Button, SheetModal, useFocusWhenOpen } from "@/components/ui";
import { useLayoutGlide, useReduceMotion } from "@/lib/motion";
import { EmptyState, HomeHeader, ListPanel, SearchField } from "@/components/home";
import { ICON_STROKE, LIST_PANEL, SHEET, countLabel } from "@/phoneLayout";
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
  avatar,
  onAvatar,
}: {
  session: Session;
  onOpenWalkthrough: (walkthrough: LocalWalkthrough) => void;
  avatar: string;
  onAvatar: () => void;
}) {
  const { colors, type, theme } = useTheme();
  const styles = useStyles();
  const [walkthroughs, setWalkthroughs] = useState<LocalWalkthrough[]>([]);
  const [loading, setLoading] = useState(true);
  // Only a pull shows the pull spinner. Driven by every load, it pushed the
  // list down on open and then snapped it back up when the load ended.
  const [pulling, setPulling] = useState(false);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<WalkthroughSort>("edited");
  const [status, setStatus] = useState<string | null>(null);
  const [menuFor, setMenuFor] = useState<LocalWalkthrough | null>(null);
  const [creating, setCreating] = useState(false);
  const [renaming, setRenaming] = useState<LocalWalkthrough | null>(null);
  const renameRef = useFocusWhenOpen(renaming !== null);
  const [draftName, setDraftName] = useState("");
  const [renameError, setRenameError] = useState<string | null>(null);
  const [savingName, setSavingName] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  // A menu row's action runs once the menu has slid away, so the next sheet
  // (Rename) never opens while the menu's Modal is still on screen.
  const pendingMenuAction = useRef<(() => void) | null>(null);
  const reduceMotion = useReduceMotion();

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 2500);
    return () => clearTimeout(timer);
  }, [notice]);

  async function copyLink(walkthrough: LocalWalkthrough) {
    try {
      await Clipboard.setStringAsync(walkthroughWebLink(mobileAppUrl(), walkthrough.id));
      setNotice("Link copied. It opens on the web for people who can see this document.");
    } catch {
      setNotice("The link couldn't be copied.");
    }
  }

  function startCreate() {
    setDraftName("");
    setRenameError(null);
    setCreating(true);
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
      setRenameError(error instanceof Error ? error.message : "Couldn’t create the document.");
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
      setPulling(false);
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

  // "Up to date." is the normal case and needs no banner.
  const syncBanner = syncMessage === "Up to date." ? null : syncMessage;
  // The banner and the name error glide in and out instead of shoving
  // what follows them (native collapse time, lib/motion.ts).
  useLayoutGlide(syncBanner ?? "", reduceMotion);
  useLayoutGlide(renameError ? "rename-error" : "", reduceMotion);

  // The menu keeps showing its walkthrough while it slides away.
  const lastMenuFor = useRef<LocalWalkthrough | null>(null);
  if (menuFor) lastMenuFor.current = menuFor;
  const menuShown = menuFor ?? lastMenuFor.current;
  const menuActions = menuShown
    ? [
        { label: "Open", Icon: FolderOpen, run: () => onOpenWalkthrough(menuShown) },
        { label: "Rename", Icon: PencilLine, run: () => startRename(menuShown) },
        { label: "Copy link", Icon: Link, run: () => void copyLink(menuShown) },
        { label: "Refresh from the web", Icon: RefreshCw, run: () => void refresh() },
      ]
    : [];

  return (
    <View style={styles.screen}>
      <HomeHeader title="Documents" count={countLabel(walkthroughs.length, "document")} avatar={avatar} onAvatar={onAvatar}>
        <SearchField value={search} onChangeText={setSearch} placeholder="Search documents" />
        <Button
          size="compact"
          label={sort === "edited" ? "Last edited" : "Name"}
          icon={<ArrowDownUp size={11} color={colors.ink} strokeWidth={ICON_STROKE} />}
          onPress={() => setSort(sort === "edited" ? "name" : "edited")}
          style={styles.sort}
        />
        <Button
          size="compact"
          kind="primary"
          label="New"
          icon={<Plus size={11} color={colors.onAccent} strokeWidth={2} />}
          onPress={startCreate}
        />
      </HomeHeader>

      <DashboardSyncStatus message={syncBanner} style={styles.syncMessage} />

      <ListPanel>
        <FlatList
          data={shown}
          keyExtractor={(walkthrough) => walkthrough.id}
          refreshControl={<RefreshControl refreshing={pulling}
            onRefresh={() => { setPulling(true); void refresh(); }} tintColor={colors.inkMuted} />}
          ListHeaderComponent={(
            <>
              {loading && walkthroughs.length === 0 ? <ActivityIndicator style={styles.loading} color={colors.inkMuted} /> : null}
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
                        hitSlop={8}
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
            <View style={[styles.row, (index > 0 || statusChips.length > 1) && styles.rowDivider]}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`More for ${walkthrough.name}`}
                onPress={() => setMenuFor(walkthrough)}
                style={({ pressed }) => [styles.dots, pressed && styles.pressed]}
              >
                <EllipsisVertical size={16} color={colors.inkMuted} strokeWidth={ICON_STROKE} />
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={() => onOpenWalkthrough(walkthrough)}
                style={({ pressed }) => [styles.rowMain, pressed && styles.pressed]}
              >
                <View style={styles.rowText}>
                  <Text style={styles.rowTitle} numberOfLines={1} ellipsizeMode="middle">
                    {walkthrough.name}
                  </Text>
                  <Text style={styles.rowMeta} numberOfLines={1}>
                    {[walkthroughStatusLabel(walkthrough.status), walkthrough.address, formatEdited(walkthrough.updated_at)]
                      .filter(Boolean)
                      .join(" · ")}
                  </Text>
                </View>
                <PlanThumb floorId={walkthrough.default_floor_id} />
              </Pressable>
            </View>
          )}
          ListEmptyComponent={loading ? undefined : walkthroughs.length === 0 ? (
            <EmptyState
              Icon={FileText}
              title="No documents yet"
              text="Create a document to start placing nodes on a plan."
              action={<Button size="compact" kind="primary" label="New document" onPress={startCreate} />}
            />
          ) : (
            <EmptyState Icon={Search} title={`No document matches “${search.trim()}”`} text="Try another name or address." />
          )}
        />
      </ListPanel>

      {/* Floats over the list so the rows don't jump while it shows. */}
      {notice ? (
        <Text accessibilityLiveRegion="polite" style={styles.toast}>
          {notice}
        </Text>
      ) : null}

      {/* In a native Modal so the sheet also covers the tab bar, as Survey's do. */}
      <SheetModal
        visible={menuFor !== null}
        title={menuShown?.name ?? ""}
        onClose={() => setMenuFor(null)}
        onExited={() => {
          const run = pendingMenuAction.current;
          pendingMenuAction.current = null;
          run?.();
        }}
      >
        {menuShown?.address ? <Text style={type.meta}>{menuShown.address}</Text> : null}
        <View style={styles.menu}>
          {menuActions.map(({ label, Icon, run }, index) => (
            <Pressable
              key={label}
              accessibilityRole="button"
              accessibilityLabel={label}
              onPress={() => {
                pendingMenuAction.current = run;
                setMenuFor(null);
              }}
              style={({ pressed }) => [styles.menuRow, index > 0 && styles.rowDivider, pressed && styles.pressed]}
            >
              <Icon size={16} color={colors.inkSoft} strokeWidth={ICON_STROKE} />
              <Text style={styles.menuText}>{label}</Text>
            </Pressable>
          ))}
        </View>
      </SheetModal>

      <SheetModal
        visible={creating}
        title="New document"
        hideDone
        onClose={() => { if (!savingName) setCreating(false); }}
        footer={<View style={styles.renameActions}>
          <Button label="Cancel" kind="quiet" disabled={savingName} onPress={() => setCreating(false)} />
          <Button label="Create" kind="primary" disabled={savingName} onPress={() => void saveNewWalkthrough()} />
        </View>}
      >
        <TextInput accessibilityLabel="Document name" placeholder="Document name"
          placeholderTextColor={colors.inkMuted} value={draftName} onChangeText={setDraftName}
          style={styles.nameInput} editable={!savingName} returnKeyType="done"
          onSubmitEditing={() => void saveNewWalkthrough()} />
        {renameError ? <Text accessibilityLiveRegion="polite" style={type.meta}>{renameError}</Text> : null}
      </SheetModal>

      {/* The sheet's own "Done" (and a tap outside) keeps the new name, as iOS
          does; Cancel (and Android back) is the way out without saving. */}
      <SheetModal
        visible={renaming !== null}
        onRequestClose={() => setRenaming(null)}
        title="Rename document"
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
          ref={renameRef}
          accessibilityLabel="Document name"
          value={draftName}
          onChangeText={(text) => {
            setDraftName(text);
            setRenameError(null);
          }}
          selectTextOnFocus
          maxLength={240}
          returnKeyType="done"
          onSubmitEditing={() => void saveRename()}
          style={styles.nameInput}
          placeholderTextColor={colors.inkMuted}
          keyboardAppearance={theme}
        />
        {renameError ? <Text style={styles.nameError}>{renameError}</Text> : null}
        <Text style={type.meta}>Saved on this device. It syncs when the device is online.</Text>
      </SheetModal>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.paperDeep },
  sort: { maxWidth: 112 },
  syncMessage: {
    marginHorizontal: LIST_PANEL.marginHorizontal,
    marginTop: LIST_PANEL.marginVertical,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: radii.card,
    borderWidth: 1,
    borderColor: colors.rule,
    backgroundColor: colors.paper,
    color: colors.inkSoft,
    fontFamily: fonts.medium,
    fontSize: 12,
  },
  toast: {
    position: "absolute",
    left: 16,
    right: 16,
    bottom: 16,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: radii.card,
    borderWidth: 1,
    borderColor: colors.rule,
    backgroundColor: colors.paperRaised,
    color: colors.ink,
    fontFamily: fonts.medium,
    fontSize: 13,
    overflow: "hidden",
  },
  loading: { paddingVertical: 24 },
  // Survey's chips: 28px, 600 12, 4px corners; chosen words sit on raised-2, never the accent.
  chipRow: { gap: 6, paddingHorizontal: 10, paddingVertical: 8 },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    height: 28,
    paddingHorizontal: 10,
    borderRadius: radii.chip,
    borderWidth: 1,
    borderColor: colors.rule,
  },
  chipSelected: { backgroundColor: colors.paperRaised2, borderColor: colors.paperRaised2 },
  chipText: { fontFamily: fonts.semibold, fontSize: 12, color: colors.ink },
  chipCount: { fontFamily: fonts.mono, fontSize: 11, color: colors.inkMuted },
  // Survey's document row: ⋯ on the left, the name and one meta line, the page on the right.
  row: { flexDirection: "row", alignItems: "stretch", minHeight: LIST_PANEL.rowMinHeight },
  rowDivider: { borderTopWidth: 1, borderColor: colors.rule },
  dots: { width: 36, alignItems: "center", justifyContent: "center" },
  rowMain: { flex: 1, flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 8, paddingRight: 10 },
  rowText: { flex: 1, minWidth: 0 },
  rowTitle: { fontFamily: fonts.bold, fontSize: LIST_PANEL.title, color: colors.ink },
  rowMeta: { marginTop: 4, fontFamily: fonts.medium, fontSize: LIST_PANEL.meta, color: colors.inkMuted },
  pressed: { backgroundColor: colors.pressed },
  menu: { marginHorizontal: -SHEET.inset },
  menuRow: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: SHEET.row, paddingHorizontal: SHEET.inset },
  menuText: { fontFamily: fonts.medium, fontSize: 14, color: colors.ink },
  nameInput: {
    height: 44,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: colors.edge,
    borderRadius: radius,
    backgroundColor: colors.paperDeep,
    fontFamily: fonts.regular,
    fontSize: 16,
    color: colors.ink,
  },
  nameError: { fontFamily: fonts.regular, fontSize: 13, color: colors.dangerText },
  renameActions: { flexDirection: "row", justifyContent: "flex-end", gap: 8 },
}));
