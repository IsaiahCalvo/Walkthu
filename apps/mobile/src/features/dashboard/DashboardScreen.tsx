import { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Linking,
  Pressable,
  RefreshControl,
  Share,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Clipboard from "expo-clipboard";
import { Archive, ArrowDownUp, Check, Circle, CircleCheck, ListChecks, Share2, EllipsisVertical, FileText, FolderOpen, Link, PencilLine, Plus, RefreshCw, Search } from "lucide-react-native";
import type { Session } from "@supabase/supabase-js";
import {
  documentShareState,
  readyForDocumentActions,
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
import { ImportDocumentOptions } from "./ImportDocumentOptions";
import { ShareExportActions } from "./ShareExportActions";
import { setDocumentArchived } from "./archive";
import { DashboardSyncStatus } from "./DashboardSyncStatus";
import { shareDocumentList } from "./shareDocumentList";
import { useDocumentRefresh } from "./useDocumentRefresh";
import { runDashboardRefresh } from "./dashboardRefresh";
import { PlanThumb } from "./PlanThumb";
import { mobileReleaseChannel } from "@/lib/releaseChannel";
import { mobileAppUrl } from "@/lib/env";
import {
  filterWalkthroughs,
  documentsForView,
  formatEdited,
  sortLabels,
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
  const [archiveOpen, setArchiveOpen] = useState(false);
  // Walkthru web and Survey use rows below 640, with a layout choice on tablets.
  const { width } = useWindowDimensions();
  const layoutKey = "walkthrough.homeLayout." + session.user.id;
  const [grid, setGrid] = useState(false);
  const layoutTouched = useRef(false);
  const columns = width >= 640 && grid && !archiveOpen ? Math.min(5, Math.floor(width / 210)) : 1;
  useEffect(() => {
    let live = true;
    layoutTouched.current = false;
    void AsyncStorage.getItem(layoutKey).then(saved => {
      if (live && !layoutTouched.current) setGrid(saved === "grid");
    }).catch(() => {});
    return () => { live = false; };
  }, [layoutKey]);
  function toggleLayout() {
    layoutTouched.current = true;
    setGrid(!grid);
    void AsyncStorage.setItem(layoutKey, grid ? "list" : "grid").catch(() => {});
  }
  const [archiving, setArchiving] = useState(false);
  const [sorting, setSorting] = useState(false);
  const pendingExport = useRef<LocalWalkthrough[] | null>(null);
  const [selected, setSelected] = useState<Set<string> | null>(null);
  const [menuFor, setMenuFor] = useState<LocalWalkthrough | null>(null);
  const [exportFor, setExportFor] = useState<LocalWalkthrough | null>(null);
  const [creating, setCreating] = useState(false);
  const [importMenu, setImportMenu] = useState<AbortController | null>(null);
  function closeImportMenu() {
    // SheetModal keeps children mounted for the closing animation.
    importMenu?.abort();
    setImportMenu(null);
  }
  const [renaming, setRenaming] = useState<LocalWalkthrough | null>(null);
  const createRef = useFocusWhenOpen(creating);
  const renameRef = useFocusWhenOpen(renaming !== null);
  const [draftName, setDraftName] = useState("");
  const [renameError, setRenameError] = useState<string | null>(null);
  const writingName = useRef(false);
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

  const actionRequest = useRef<symbol | null>(null);
  useEffect(() => () => { actionRequest.current = null; }, [session.user.id]);
  async function openDocumentActions(doc: LocalWalkthrough) {
    if (actionRequest.current) return;
    const request = Symbol();
    actionRequest.current = request;
    try {
      const { activeAudioCapture } = await import("../capture/activeAudioCapture");
      const ready = await readyForDocumentActions(session.user.id, doc.id);
      if (actionRequest.current !== request) return;
      const recorder = activeAudioCapture.getSnapshot();
      if (!ready || recorder.active?.walkthroughId === doc.id || recorder.starting || recorder.stopping) {
        setNotice("Finish recordings and sync all changes before opening document actions.");
        return;
      }
      const origin = mobileReleaseChannel() === "nightly" ? "https://walkthru-nightly.kalvoe.com" : mobileAppUrl();
      const url = new URL("/", origin);
      url.searchParams.set("documentActions", doc.id);
      await Linking.openURL(url.href);
    } catch {
      if (actionRequest.current === request) setNotice("Could not open document actions. Refresh and try again.");
    } finally {
      if (actionRequest.current === request) actionRequest.current = null;
    }
  }

  async function shareLinks(documents: LocalWalkthrough[], copy: boolean) {
    try {
      const states = await Promise.all(documents.map(doc => documentShareState(session.user.id, doc.id)));
      if (states.some(state => state.localOnly)) {
        return setNotice("Sync documents saved only on this device before sharing links.");
      }
      if (states.some(state => state.unsent)) {
        return Alert.alert("Share the web copy?", "Some changes are still on this device. Sync first for the latest version.", [
          { text: "Cancel", style: "cancel" },
          { text: copy ? "Copy anyway" : "Share anyway", onPress: () => void sendLinks(documents, copy) },
        ]);
      }
      await sendLinks(documents, copy);
    } catch {
      setNotice("Could not check sync. Try again.");
    }
  }

  async function sendLinks(documents: LocalWalkthrough[], copy: boolean) {
    try {
      const links = documents.map((doc) => walkthroughWebLink(mobileAppUrl(), doc.id, mobileReleaseChannel())).join("\n");
      if (copy) {
        await Clipboard.setStringAsync(links);
        setNotice(documents.length === 1 ? "Link copied. Access is unchanged." : "Links copied. Access is unchanged.");
      } else {
        await Share.share({ message: links });
      }
    } catch {
      setNotice(copy ? "Could not copy the links." : "Could not open the share sheet.");
    }
  }

  function toggleSelection(id: string) {
    setSelected((current) => {
      const next = new Set(current ?? []);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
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
    if (!renaming || writingName.current) return;
    const problem = walkthroughNameProblem(draftName);
    if (problem) {
      setRenameError(problem);
      return;
    }
    if (draftName.trim() === renaming.name) {
      setRenaming(null);
      return;
    }
    writingName.current = true;
    setSavingName(true);
    try {
      const name = draftName.trim();
      await renameWalkthrough({ id: renaming.id, ownerId: session.user.id, name, previousName: renaming.name });
      // The new name is already durable. A failed read during refresh must
      // not invite a second rename against a stale base.
      setWalkthroughs(rows => rows.map(row => row.id === renaming.id ? { ...row, name } : row));
      setRenaming(null);
      // Sends it now when online; offline it waits in the queue like Node edits.
      void refresh(true);
    } catch (error) {
      setRenameError(error instanceof Error ? error.message : "The name couldn't be saved.");
    } finally {
      writingName.current = false;
      setSavingName(false);
    }
  }

  async function saveNewWalkthrough() {
    if (writingName.current) return;
    const problem = walkthroughNameProblem(draftName);
    if (problem) return setRenameError(problem);
    writingName.current = true;
    setSavingName(true);
    try {
      const walkthrough = await createWalkthrough({ ownerId: session.user.id, name: draftName });
      setSearch("");
      setWalkthroughs((current) => [walkthrough, ...current.filter(row => row.id !== walkthrough.id)]);
      setCreating(false);
      onOpenWalkthrough(walkthrough);
      void syncOutbox(session.user.id, { afterWrite: true }).catch(() => undefined);
    } catch (error) {
      setRenameError(error instanceof Error ? error.message : "Couldn’t create the document.");
    } finally {
      writingName.current = false;
      setSavingName(false);
    }
  }

  const latestRefresh = useRef(0);
  async function refresh(afterWrite = false) {
    const request = ++latestRefresh.current;
    setLoading(true);
    try {
      const result = await runDashboardRefresh(session.user.id, {
        initialize: initializeLocalDatabase,
        listCachedWalkthroughs,
        cacheRemoteWalkthroughs: (userId) => cacheRemoteWalkthroughs({ userId }),
        syncOutbox: userId => syncOutbox(userId, { afterWrite }),
        publishWalkthroughs: rows => {
          if (latestRefresh.current === request) setWalkthroughs(rows);
        },
      });
      if (latestRefresh.current === request) setSyncMessage(result.message);
    } finally {
      if (latestRefresh.current === request) {
        setLoading(false);
        setPulling(false);
      }
    }
  }

  useDocumentRefresh(refresh);

  async function archiveDocument(walk: LocalWalkthrough, archive: boolean) {
    if (archiving) return;
    setArchiving(true);
    try {
      const archived_at = await setDocumentArchived(session.user.id, walk, archive);
      setWalkthroughs((rows) => rows.map((item) => item.id === walk.id ? { ...item, archived_at } : item));
      setNotice(archive ? "Document moved to Archive." : "Document restored.");
    } catch {
      setNotice(archive ? "Could not archive. Check your connection and sync first." : "Could not restore. Check your connection and try again.");
    } finally {
      setArchiving(false);
    }
  }

  const active = useMemo(() => documentsForView(walkthroughs, session.user.id, false), [walkthroughs, session.user.id]);
  const archived = useMemo(() => documentsForView(walkthroughs, session.user.id, true), [walkthroughs, session.user.id]);
  const shown = useMemo(() => archiveOpen
    ? archived.filter((entry) => entry.name.toLowerCase().includes(search.trim().toLowerCase()))
    : filterWalkthroughs(active, search, sort),
  [archiveOpen, active, archived, search, sort]);

  const chosen = active.filter((walk) => selected?.has(walk.id));
  const allShown = shown.length > 0 && shown.every((walk) => selected?.has(walk.id));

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
        { label: "Copy link", Icon: Link, run: () => void shareLinks([menuShown], true) },
        { label: "Share link", Icon: Share2, run: () => void shareLinks([menuShown], false) },
        { label: "Share or export", Icon: Share2, run: () => setExportFor(menuShown) },
        { label: "Duplicate, send or delete on web", Icon: FolderOpen, run: () => void openDocumentActions(menuShown) },
        { label: "Select documents", Icon: CircleCheck, run: () => setSelected(new Set([menuShown.id])) },
        ...(menuShown.owner_id === session.user.id
          ? [{ label: "Archive", Icon: Archive, run: () => void archiveDocument(menuShown, true) }] : []),
        { label: "Refresh from the web", Icon: RefreshCw, run: () => void refresh() },
      ]
    : [];

  return (
    <View style={styles.screen}>
      {archiveOpen ? (
        <HomeHeader title="Archive" count={countLabel(shown.length, "document")} avatar={avatar} onAvatar={onAvatar}>
          <SearchField value={search} onChangeText={setSearch} placeholder="Search archive" />
          <Button size="compact" label="Back to documents" onPress={() => { setArchiveOpen(false); setSearch(""); }} />
        </HomeHeader>
      ) : (
      <HomeHeader title="Documents" count={selected ? `${chosen.length} selected` : countLabel(shown.length, "file")} avatar={avatar} onAvatar={onAvatar}
        titleAction={
          <Pressable accessibilityRole="button" accessibilityLabel={selected ? "Done" : "Select"}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 4 }}
            disabled={!selected && !shown.length} accessibilityState={{ selected: Boolean(selected), disabled: !selected && !shown.length }}
            onPress={() => setSelected(selected ? null : new Set())}
            style={({ pressed }) => [styles.selectButton, pressed && styles.pressed]}>
            {selected ? <Check size={18} color={colors.accent} /> :
              <ListChecks size={18} color={shown.length ? colors.inkSoft : colors.inkMuted} strokeWidth={ICON_STROKE} />}
          </Pressable>
        }>
        <SearchField value={search} onChangeText={setSearch} placeholder="Search documents" compact={width < 420} />
        <Button
          size="compact"
          label={sort === "edited" ? "Last edited" : sortLabels[sort]}
          icon={<ArrowDownUp size={11} color={colors.ink} strokeWidth={ICON_STROKE} />}
          onPress={() => setSorting(true)}
          style={styles.sort}
        />
        {width >= 640 ? <Button size="compact" label={grid ? "List view" : "Grid view"} onPress={toggleLayout} /> : null}
        {width >= 640 && <Button size="compact" label="Export list" disabled={!shown.length}
          onPress={() => void shareDocumentList(shown).catch(() => Alert.alert("Couldn’t export the list", "Try again."))} />}
        <Button
          size="compact"
          kind="primary"
          label="New / Import"
          icon={<Plus size={11} color={colors.onAccent} strokeWidth={2} />}
          onPress={() => { setSelected(null); setImportMenu(new AbortController()); }}
        />
      </HomeHeader>
      )}
      {selected ? (
        <View style={styles.selection}>
          <Button size="compact" label={`${allShown ? "Deselect" : "Select"} ${search.trim() ? "shown" : "all"}`} disabled={!shown.length}
            onPress={() => {
              const next = new Set(selected);
              for (const walk of shown) {
                if (allShown) next.delete(walk.id);
                else next.add(walk.id);
              }
              setSelected(next);
            }} />
          <Button size="compact" label="Copy links" disabled={!chosen.length} onPress={() => void shareLinks(chosen, true)} />
          <Button size="compact" label="Share links" disabled={!chosen.length} onPress={() => void shareLinks(chosen, false)} />
        </View>
      ) : null}

      <DashboardSyncStatus message={syncBanner} style={styles.syncMessage} />

      <ListPanel>
        <FlatList
          key={columns}
          numColumns={columns}
          data={shown}
          extraData={selected}
          keyboardShouldPersistTaps="handled"
          keyExtractor={(walkthrough) => walkthrough.id}
          refreshControl={<RefreshControl refreshing={pulling} enabled={!archiving}
            onRefresh={() => { if (!archiving) { setPulling(true); void refresh(); } }} tintColor={colors.inkMuted} />}
          ListHeaderComponent={
            loading && walkthroughs.length === 0 ? <ActivityIndicator style={styles.loading} color={colors.inkMuted} />
              : !archiveOpen && !selected && archived.length > 0 ? (
                <Pressable accessibilityRole="button" accessibilityLabel="Open Archive"
                  style={({ pressed }) => [styles.archiveRow, pressed && styles.pressed]}
                  onPress={() => { setArchiveOpen(true); setSearch(""); }}>
                  <Archive size={15} color={colors.inkSoft} strokeWidth={ICON_STROKE} />
                  <Text style={styles.menuText}>Archive ({archived.length})</Text>
                </Pressable>
              ) : undefined
          }
          renderItem={({ item: walkthrough, index }) => archiveOpen ? (
            <View style={[styles.row, styles.archiveRow]}>
              <View style={styles.rowText}>
                <Text style={styles.rowTitle} numberOfLines={1}>{walkthrough.name}</Text>
                <Text style={styles.rowMeta}>Archived {formatEdited(walkthrough.archived_at!)}</Text>
              </View>
              <Button size="compact" label="Restore" disabled={archiving || loading}
                onPress={() => void archiveDocument(walkthrough, false)} />
            </View>
          ) : (
            <View style={columns > 1
              ? [styles.card, { width: `${100 / columns}%` }] : [styles.row, index > 0 && styles.rowDivider]}>
              <Pressable
                disabled={archiving}
                accessibilityRole={selected ? "checkbox" : "button"}
                accessibilityState={selected ? { checked: selected.has(walkthrough.id) } : undefined}
                accessibilityLabel={selected ? walkthrough.name : `More for ${walkthrough.name}`}
                onPress={() => selected ? toggleSelection(walkthrough.id) : setMenuFor(walkthrough)}
                style={({ pressed }) => [styles.dots, columns > 1 && styles.cardDots, pressed && styles.pressed]}
              >
                {selected ? selected.has(walkthrough.id)
                  ? <CircleCheck size={18} color={colors.accent} />
                  : <Circle size={18} color={colors.inkMuted} strokeWidth={ICON_STROKE} />
                  : <EllipsisVertical size={16} color={colors.inkMuted} strokeWidth={ICON_STROKE} />}
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={() => selected ? toggleSelection(walkthrough.id) : onOpenWalkthrough(walkthrough)}
                onLongPress={() => toggleSelection(walkthrough.id)}
                style={({ pressed }) => [columns > 1 ? styles.cardMain : styles.rowMain, pressed && styles.pressed]}
              >
                {columns > 1 ? <PlanThumb floorId={walkthrough.default_floor_id} expanded /> : null}
                <View style={columns === 1 ? styles.rowText : undefined}>
                  <Text style={styles.rowTitle} numberOfLines={columns > 1 ? 2 : 1} ellipsizeMode="middle">
                    {walkthrough.name}
                  </Text>
                  <Text style={styles.rowMeta} numberOfLines={1}>
                    {[walkthroughStatusLabel(walkthrough.status), walkthrough.address, formatEdited(walkthrough.updated_at)]
                      .filter(Boolean)
                      .join(" · ")}
                  </Text>
                </View>
                {columns === 1 ? <PlanThumb floorId={walkthrough.default_floor_id} /> : null}
              </Pressable>
            </View>
          )}
          ListEmptyComponent={loading ? undefined : archiveOpen ? (
            <EmptyState Icon={Archive} title={archived.length ? "No archived documents match." : "Nothing in Archive"} />
          ) : active.length === 0 ? (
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

      <SheetModal visible={exportFor !== null} title="Share or export" onClose={() => setExportFor(null)}>
        {exportFor ? <ShareExportActions walkthrough={exportFor} userId={session.user.id} /> : null}
      </SheetModal>

      <SheetModal visible={sorting} title="Sort documents" onClose={() => setSorting(false)}
        onExited={() => {
          const rows = pendingExport.current;
          pendingExport.current = null;
          if (rows) void shareDocumentList(rows).catch(() => Alert.alert("Couldn’t export the list", "Try again."));
        }}>
        <View style={styles.menu}>
          {(Object.keys(sortLabels) as WalkthroughSort[]).map((key) => (
            <Pressable key={key} accessibilityRole="radio" accessibilityState={{ checked: key === sort }}
              onPress={() => { setSort(key); setSorting(false); }}
              style={({ pressed }) => [styles.menuRow, pressed && styles.pressed]}>
              <Text style={styles.menuText}>{sortLabels[key]}</Text>
              {key === sort && <Check size={16} color={colors.accent} />}
            </Pressable>
          ))}
          <Button label="Export list (CSV)" disabled={!shown.length} onPress={() => {
            pendingExport.current = shown;
            setSorting(false);
          }} />
        </View>
      </SheetModal>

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
              disabled={label === "Archive" && (loading || archiving)}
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
        visible={creating || !!importMenu}
        title={importMenu ? "New / Import" : "New document"}
        hideDone
        onClose={() => { if (importMenu) closeImportMenu(); else if (!savingName) setCreating(false); }}
        footer={importMenu ? <Button label="Cancel" kind="quiet" onPress={closeImportMenu} /> : <View style={styles.renameActions}>
          <Button label="Cancel" kind="quiet" disabled={savingName} onPress={() => setCreating(false)} />
          <Button label="Create" kind="primary" disabled={savingName} onPress={() => void saveNewWalkthrough()} />
        </View>}
      >
        {importMenu ? <ImportDocumentOptions key={session.user.id} signal={importMenu.signal}
          onBlank={() => { closeImportMenu(); startCreate(); }} onOpened={closeImportMenu} /> : <>
        <TextInput ref={createRef} accessibilityLabel="Document name" placeholder="Document name"
          placeholderTextColor={colors.inkMuted} value={draftName} onChangeText={(text) => { setDraftName(text); setRenameError(null); }}
          style={styles.nameInput} editable={!savingName} returnKeyType="done"
          onSubmitEditing={() => void saveNewWalkthrough()} />
        {renameError ? <Text accessibilityLiveRegion="polite" style={type.meta}>{renameError}</Text> : null}
        </>}
      </SheetModal>

      {/* A dismissal cancels. Save or Return explicitly accepts a rename. */}
      <SheetModal
        visible={renaming !== null}
        title="Rename document"
        hideDone
        onClose={() => { if (!savingName) setRenaming(null); }}
        footer={
          <View style={styles.renameActions}>
            <Button label="Cancel" kind="quiet" disabled={savingName} onPress={() => setRenaming(null)} />
            <Button label="Save" kind="primary" disabled={savingName} onPress={() => void saveRename()} />
          </View>
        }
      >
        <TextInput
          ref={renameRef}
          editable={!savingName}
          accessibilityLabel="Document name"
          value={draftName}
          onChangeText={(text) => {
            setDraftName(text);
            setRenameError(null);
          }}
          selectTextOnFocus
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
  selectButton: { height: 28, width: 28, alignItems: "center", justifyContent: "center" },
  selection: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6, paddingTop: 8, paddingHorizontal: LIST_PANEL.marginHorizontal },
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
  // Survey's document row: ⋯ on the left, the name and one meta line, the page on the right.
  row: { flexDirection: "row", alignItems: "stretch", minHeight: LIST_PANEL.rowMinHeight },
  archiveRow: { flexDirection: "row", alignItems: "center", paddingHorizontal: 12, minHeight: 44, gap: 8, borderBottomWidth: 1, borderColor: colors.rule },
  rowDivider: { borderTopWidth: 1, borderColor: colors.rule },
  card: { borderColor: colors.rule, borderWidth: 0.5 },
  cardMain: { padding: 10, gap: 10, flexGrow: 1 },
  cardDots: { position: "absolute", zIndex: 1, top: 12, right: 12, width: 44, height: 44,
    borderRadius: 8, backgroundColor: colors.paper, borderWidth: 1, borderColor: colors.rule },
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
