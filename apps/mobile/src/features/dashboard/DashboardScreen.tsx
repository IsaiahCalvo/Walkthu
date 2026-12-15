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
import { documentViews, listSizes, sharedDocumentIds, type DocumentView, type ListSize } from "./documentViews";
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

// Store the tablet and phone choices separately so rotating a tablet never
// changes the phone layout. Older tablets saved just "grid" or "list".
const recentSizes = new Map<string, ListSize>();
function useListPreference(key: string, legacyGrid = false) {
  const [choice, setChoice] = useState(() => ({ key, size: recentSizes.get(key) ?? "medium" as ListSize }));
  const size = choice.key === key ? choice.size : recentSizes.get(key) ?? "medium";
  const touched = useRef(false);
  useEffect(() => {
    let live = true;
    touched.current = false;
    void AsyncStorage.getItem(key).then(saved => {
      if (!live || touched.current) return;
      const next = legacyGrid && saved === "grid" ? "tiles"
        : saved && Object.hasOwn(listSizes, saved) ? saved as ListSize : "medium";
      recentSizes.set(key, next);
      setChoice({ key, size: next });
    }).catch(() => {});
    return () => { live = false; };
  }, [key, legacyGrid]);
  function save(next: ListSize) {
    touched.current = true;
    recentSizes.set(key, next);
    setChoice({ key, size: next });
    void AsyncStorage.setItem(key, legacyGrid && next === "tiles" ? "grid" : next).catch(() => {});
  }
  return [size, save] as const;
}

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
  const [view, setView] = useState<DocumentView>("all");
  const [sent, setSent] = useState<Set<string> | null>(null);
  const [sharingFailed, setSharingFailed] = useState(false);
  const [sharingRefresh, setSharingRefresh] = useState(0);
  useEffect(() => {
    if (view !== "sent") {
      setSent(null);
      return;
    }
    let live = true;
    setSharingFailed(false);
    void sharedDocumentIds(session.user.id).then(ids => {
      if (live) setSent(ids);
    }).catch(() => {
      if (live) {
        setSent(null);
        setSharingFailed(true);
      }
    });
    return () => { live = false; };
  }, [view, sharingRefresh, session.user.id]);
  const { width, fontScale = 1 } = useWindowDimensions();
  const tablet = width >= 640;
  const narrow = width < 360 || fontScale > 1.15;
  const [phoneSize, savePhoneSize] = useListPreference("walkthrough.listSize." + session.user.id);
  const [tabletSize, saveTabletSize] = useListPreference("walkthrough.homeLayout." + session.user.id, true);
  const listSize = tablet ? tabletSize : phoneSize;
  const tiles = listSize === "tiles";
  const columns = tiles && !archiveOpen ? Math.max(2, Math.min(5, Math.floor(width / 210))) : 1;
  const compact = listSize === "compact";
  const large = listSize === "large";
  function changeSize(next: ListSize) {
    (tablet ? saveTabletSize : savePhoneSize)(next);
    setSorting(false);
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
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      actionRequest.current = null;
      pendingMenuAction.current = null;
      pendingExport.current = null;
    };
  }, [session.user.id]);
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
      if (!mounted.current) return;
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
    if (!mounted.current) return;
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
      if (!mounted.current) return;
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
      if (!mounted.current) return;
      setSearch("");
      setView("all");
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
    setSharingRefresh(n => n + 1);
    const request = ++latestRefresh.current;
    setLoading(true);
    try {
      const result = await runDashboardRefresh(session.user.id, {
        quietSuccess: true,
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

  const bulkInProgress = useRef(false);
  async function archiveSelection(rows: LocalWalkthrough[]) {
    if (!mounted.current || bulkInProgress.current || !rows.length || rows.some(row => row.owner_id !== session.user.id)) return;
    bulkInProgress.current = true;
    setArchiving(true);
    const changed = new Map<string, string>();
    try {
      const { activeAudioCapture } = await import("../capture/activeAudioCapture");
      for (const row of rows) {
        if (!mounted.current) return;
        const ready = await readyForDocumentActions(session.user.id, row.id);
        if (!mounted.current) return;
        const take = activeAudioCapture.getSnapshot();
        if (!ready || take.starting || take.stopping || take.active?.walkthroughId === row.id) continue;
        const stamp = await setDocumentArchived(session.user.id, row, true);
        if (stamp) changed.set(row.id, stamp);
      }
    } catch {
      // Keep only confirmed changes. The rest stay selected for retry.
    } finally {
      bulkInProgress.current = false;
      if (mounted.current) {
        setArchiving(false);
        setWalkthroughs(current => current.map(row => changed.has(row.id) ? { ...row, archived_at: changed.get(row.id) } : row));
        setSelected(current => {
          const next = new Set(current);
          for (const id of changed.keys()) next.delete(id);
          return next.size ? next : null;
        });
        if (changed.size === rows.length) setNotice("Moved to Archive. Open Archive to restore.");
        else Alert.alert("Some documents stayed in Documents", `Archived ${changed.size} of ${rows.length}. Finish recordings, check your connection and sync before trying again.`);
      }
    }
  }

  const active = useMemo(() => documentsForView(walkthroughs, session.user.id, false), [walkthroughs, session.user.id]);
  const archived = useMemo(() => documentsForView(walkthroughs, session.user.id, true), [walkthroughs, session.user.id]);
  const scoped = useMemo(() => {
    if (view === "all") return active;
    return active.filter(row => view === "received" ? row.owner_id && row.owner_id !== session.user.id
      : row.owner_id === session.user.id && sent?.has(row.id));
  }, [active, view, session.user.id, sent]);
  const shown = useMemo(() => archiveOpen
    ? archived.filter((entry) => entry.name.toLowerCase().includes(search.trim().toLowerCase()))
    : filterWalkthroughs(scoped, search, sort),
  [archiveOpen, scoped, archived, search, sort]);

  const chosen = scoped.filter(walk => selected?.has(walk.id));
  const canArchive = chosen.length > 0 && chosen.every(walk => walk.owner_id === session.user.id);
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
        {narrow ? <Pressable accessibilityRole="button" accessibilityLabel="Sort documents"
          accessibilityHint={documentViews[view]} onPress={() => setSorting(true)}
          hitSlop={{ top: 8, bottom: 8 }} style={styles.iconAction}>
          <ArrowDownUp size={16} color={view === "all" ? colors.ink : colors.accent} />
        </Pressable> : <Button
          size="compact"
          label={view !== "all" ? documentViews[view] : sort === "edited" ? "Last edited" : sortLabels[sort]}
          icon={view === "all" && <ArrowDownUp size={11} color={colors.ink} strokeWidth={ICON_STROKE} />}
          onPress={() => setSorting(true)}
          style={styles.sort}
        />}
        {tablet && !narrow ? <Button size="compact" label={tiles ? "List view" : "Grid view"} onPress={() => changeSize(tiles ? "medium" : "tiles")} /> : null}
        {tablet && !narrow && <Button size="compact" label="Export list" disabled={!shown.length}
          onPress={() => void shareDocumentList(shown).catch(() => Alert.alert("Couldn’t export the list", "Try again."))} />}
        {narrow ? <Pressable accessibilityRole="button" accessibilityLabel="New / Import"
          onPress={() => { setSelected(null); setImportMenu(new AbortController()); }}
          hitSlop={{ top: 8, bottom: 8 }} style={[styles.iconAction, styles.newAction]}>
          <Plus size={18} color={colors.onAccent} />
        </Pressable> : <Button
          size="compact"
          kind="primary"
          label="New / Import"
          icon={<Plus size={11} color={colors.onAccent} strokeWidth={2} />}
          onPress={() => { setSelected(null); setImportMenu(new AbortController()); }}
        />}
      </HomeHeader>
      )}
      {selected ? (
        <View style={styles.selection}>
          <Button size={narrow ? "regular" : "compact"} label={`${allShown ? "Deselect" : "Select"} ${search.trim() || view !== "all" ? "shown" : "all"}`} disabled={!shown.length}
            onPress={() => {
              const next = new Set(selected);
              for (const walk of shown) {
                if (allShown) next.delete(walk.id);
                else next.add(walk.id);
              }
              setSelected(next);
            }} />
          <Button size={narrow ? "regular" : "compact"} label="Copy links" disabled={!chosen.length} onPress={() => void shareLinks(chosen, true)} />
          <Button size={narrow ? "regular" : "compact"} label="Share links" disabled={!chosen.length} onPress={() => void shareLinks(chosen, false)} />
          <Button size={narrow ? "regular" : "compact"} label="Export selected" disabled={!chosen.length}
            onPress={() => void shareDocumentList(filterWalkthroughs(chosen, "", sort)).catch(() => Alert.alert("Couldn’t export the list", "Try again."))} />
          {canArchive && <Button size={narrow ? "regular" : "compact"} label={archiving ? "Archiving…" : "Archive selected"} disabled={archiving || loading}
            onPress={() => Alert.alert(`Archive ${countLabel(chosen.length, "document")}?`,
              "This includes selected documents hidden by search. You can restore them from Archive.", [
                { text: "Cancel", style: "cancel" }, { text: "Archive", onPress: () => void archiveSelection(chosen) },
              ])} />}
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
              ? [styles.card, { width: `${100 / columns}%` }] : [styles.row, compact && styles.compactRow, large && styles.largeRow, index > 0 && styles.rowDivider]}>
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
                style={({ pressed }) => [columns > 1 ? styles.cardMain : styles.rowMain, columns === 1 && compact && styles.compactMain, pressed && styles.pressed]}
              >
                {columns > 1 ? <PlanThumb floorId={walkthrough.default_floor_id} expanded /> : null}
                <View style={columns === 1 ? styles.rowText : undefined}>
                  <Text style={styles.rowTitle} numberOfLines={columns > 1 || large ? 2 : 1} ellipsizeMode="middle">
                    {walkthrough.name}
                  </Text>
                  <Text style={styles.rowMeta} numberOfLines={1}>
                    {[walkthroughStatusLabel(walkthrough.status), walkthrough.address, formatEdited(walkthrough.updated_at)]
                      .filter(Boolean)
                      .join(" · ")}
                  </Text>
                </View>
                {columns === 1 && !compact ? <PlanThumb floorId={walkthrough.default_floor_id} /> : null}
              </Pressable>
            </View>
          )}
          ListEmptyComponent={loading ? undefined : archiveOpen ? (
            <EmptyState Icon={Archive} title={archived.length ? "No archived documents match." : "Nothing in Archive"} />
          ) : view === "sent" && !sent ? (
            sharingFailed ? <EmptyState Icon={Share2} title="Couldn’t check shared files"
              text="Check your connection and try again."
              action={<Button label="Retry" onPress={() => setSharingRefresh(n => n + 1)} />} />
              : <ActivityIndicator accessibilityLabel="Checking shared files" style={styles.loading} color={colors.inkMuted} />
          ) : view !== "all" && !scoped.length ? (
            <EmptyState Icon={Share2} title={view === "sent" ? "You haven’t shared any files" : "No files shared with you"}
              action={<Button label="Show all files" onPress={() => setView("all")} />} />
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
          <Text style={styles.group}>Show</Text>
          {(Object.keys(documentViews) as DocumentView[]).map(key => (
            <Pressable key={key} accessibilityRole="radio" accessibilityState={{ checked: key === view }}
              onPress={() => {
                if (key !== view) setSelected(null);
                if (key === "sent") setSharingRefresh(n => n + 1);
                setView(key);
                setSorting(false);
              }} style={({ pressed }) => [styles.menuRow, pressed && styles.pressed]}>
              <Text style={styles.menuText}>{documentViews[key]}</Text>
              {key === view && <Check size={16} color={colors.accent} />}
            </Pressable>
          ))}
          <Text style={styles.group}>Sort</Text>
          {(Object.keys(sortLabels) as WalkthroughSort[]).map((key) => (
            <Pressable key={key} accessibilityRole="radio" accessibilityState={{ checked: key === sort }}
              onPress={() => { setSort(key); setSorting(false); }}
              style={({ pressed }) => [styles.menuRow, pressed && styles.pressed]}>
              <Text style={styles.menuText}>{sortLabels[key]}</Text>
              {key === sort && <Check size={16} color={colors.accent} />}
            </Pressable>
          ))}
          <Text style={styles.group}>Layout</Text>
          {(Object.keys(listSizes) as ListSize[]).map(key => {
            const checked = key === listSize;
            return <Pressable key={key} accessibilityRole="radio" accessibilityState={{ checked }}
              onPress={() => changeSize(key)} style={({ pressed }) => [styles.menuRow, pressed && styles.pressed]}>
              <Text style={styles.menuText}>{listSizes[key]}</Text>
              {checked && <Check size={16} color={colors.accent} />}
            </Pressable>;
          })}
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
  iconAction: { height: 28, width: 44, alignItems: "center", justifyContent: "center", borderRadius: 7, backgroundColor: colors.paperRaised },
  newAction: { backgroundColor: colors.accent },
  sort: { maxWidth: 112, paddingHorizontal: 8 },
  selectButton: { height: 28, width: 28, alignItems: "center", justifyContent: "center" },
  selection: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8, rowGap: 16, paddingVertical: 8, paddingHorizontal: LIST_PANEL.marginHorizontal },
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
  group: { paddingHorizontal: SHEET.inset, paddingVertical: 8, color: colors.inkMuted, fontFamily: fonts.medium, fontSize: 12 },
  compactRow: { minHeight: 48 },
  compactMain: { paddingVertical: 4 },
  largeRow: { minHeight: 76 },
  rowDivider: { borderTopWidth: 1, borderColor: colors.rule },
  card: { borderColor: colors.rule, borderWidth: 0.5 },
  cardMain: { padding: 10, gap: 10, flexGrow: 1 },
  cardDots: { position: "absolute", zIndex: 1, top: 12, right: 12, width: 44, height: 44,
    borderRadius: 8, backgroundColor: colors.paper, borderWidth: 1, borderColor: colors.rule },
  dots: { width: 44, alignItems: "center", justifyContent: "center" },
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
