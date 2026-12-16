// Documents on the phone (KAL-907 round 5): Survey's phone Home, place for
// place. The header's ☰ title and count, Select and your avatar; search,
// Show / Sort and New / Import under them (Select mode puts its actions
// there instead). The list is Survey's: rows in one panel, ⋮ on the left,
// the name cut in the middle, project · date · size, labels, the page on
// the right; slide right to Share, left to Delete. Details, Labels and the
// row menu are Survey's too. Archive is the same screen, reached from the
// avatar's menu.
import { useEffect, useMemo, useRef, useState, type ComponentRef } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Linking,
  Pressable,
  RefreshControl,
  ScrollView,
  Share,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Clipboard from "expo-clipboard";
import { Archive, FileText, Search, Share2 } from "lucide-react-native";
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
import { Button, SectionLabel, SheetModal, useFocusWhenOpen } from "@/components/ui";
import { useLayoutGlide, useReduceMotion } from "@/lib/motion";
import { EmptyState, HomeHeader, ListPanel, SearchField } from "@/components/home";
import { HomeIcon } from "@/components/homeIcons";
import { MenuRows, Popover, measureAnchor, type Anchor } from "@/components/popover";
import { HOME_CARD, LIST_PANEL, MENU, SELECT_BAR, countLabel } from "@/phoneLayout";
import { ImportDocumentOptions } from "./ImportDocumentOptions";
import { ShareExportActions } from "./ShareExportActions";
import { setDocumentArchived } from "./archive";
import { DashboardSyncStatus } from "./DashboardSyncStatus";
import { shareDocumentList } from "./shareDocumentList";
import { useDocumentRefresh } from "./useDocumentRefresh";
import { runDashboardRefresh } from "./dashboardRefresh";
import { sharedDocumentIds } from "./documentViews";
import { mobileReleaseChannel } from "@/lib/releaseChannel";
import { mobileAppUrl } from "@/lib/env";
import { documentsForView, formatEdited, walkthroughWebLink } from "./walkthroughList";
import {
  DEFAULT_SORT,
  hasLabel,
  homeRows,
  isListSize,
  labelCounts,
  matchesHomeSearch,
  nextSort,
  passesEditedRange,
  passesProjectFilter,
  projectCounts,
  sortHomeRows,
  toggleInList,
  type HomeSort,
  type HomeView,
  type ListSize,
} from "./homeLibrary";
import { useHomeExtras } from "./useHomeExtras";
import { DocumentRow, DocumentTile } from "./DocumentRow";
import { DetailsSheet } from "./DetailsSheet";
import { LabelsPopover } from "./LabelsPopover";
import { ShowSortControl, type ShowSortPick, type ShowState } from "./ShowSortMenu";
import { closeOpenSwipeRow } from "./SwipeRow";
import { buildSwipeActions } from "./swipeActions";
import { NOT_OWNER_DELETE, documentMenuItems, selectionMoreItems, type MenuRow } from "./rowMenu";
import { downloadDocuments } from "./planDownload";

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
      const next = legacyGrid && saved === "grid" ? "tiles" : isListSize(saved) ? saved : "medium";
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

type Notice = { text: string; undo?: () => void };
type RowAction = Parameters<Parameters<typeof documentMenuItems>[0]["run"]>[0];
const ALL: ShowState = { view: "all", label: null, projects: [], edited: "any" };

export const NOTHING_PICKED = "Select documents first.";

export function DashboardScreen({
  session,
  onOpenWalkthrough,
  avatar,
  onAvatar,
  archive = false,
}: {
  session: Session;
  onOpenWalkthrough: (walkthrough: LocalWalkthrough) => void;
  avatar: string;
  onAvatar: (anchor: Anchor | null) => void;
  /** Show the Archive instead of Documents (the avatar menu's Archive). */
  archive?: boolean;
}) {
  const { colors, type, theme } = useTheme();
  const styles = useStyles();
  const userId = session.user.id;
  const [walkthroughs, setWalkthroughs] = useState<LocalWalkthrough[]>([]);
  const [loading, setLoading] = useState(true);
  // Only a pull shows the pull spinner.
  const [pulling, setPulling] = useState(false);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<HomeSort>(DEFAULT_SORT);
  const [show, setShow] = useState<ShowState>(ALL);
  const [sent, setSent] = useState<Set<string> | null>(null);
  const [sharingFailed, setSharingFailed] = useState(false);
  const [sharingRefresh, setSharingRefresh] = useState(0);
  const [reloadKey, setReloadKey] = useState(0);
  // Shared by me is read up front, so its count is right before it is picked.
  useEffect(() => {
    let live = true;
    setSharingFailed(false);
    void sharedDocumentIds(userId).then(ids => {
      if (live) setSent(ids);
    }).catch(() => {
      if (live) {
        setSent(null);
        setSharingFailed(true);
      }
    });
    return () => { live = false; };
  }, [sharingRefresh, userId]);
  const { width } = useWindowDimensions();
  const tablet = width >= 640;
  const [phoneSize, savePhoneSize] = useListPreference("walkthrough.listSize." + userId);
  const [tabletSize, saveTabletSize] = useListPreference("walkthrough.homeLayout." + userId, true);
  const listSize = tablet ? tabletSize : phoneSize;
  const tiles = listSize === "tiles" && !archive;
  const columns = tiles ? Math.max(2, Math.min(5, Math.floor((width - 20) / 180))) : 1;
  const [archiving, setArchiving] = useState(false);
  const [selected, setSelected] = useState<Set<string> | null>(null);
  const [menu, setMenu] = useState<{ doc: LocalWalkthrough; anchor: Anchor | null } | null>(null);
  const [moreMenu, setMoreMenu] = useState<{ anchor: Anchor | null } | null>(null);
  const [details, setDetails] = useState<string | null>(null);
  const [labelsFor, setLabelsFor] = useState<{ ids: string[]; anchor: Anchor | null } | null>(null);
  const [clipboard, setClipboard] = useState<LocalWalkthrough | null>(null);
  const [shareFor, setShareFor] = useState<LocalWalkthrough | null>(null);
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
  const [notice, setNotice] = useState<Notice | null>(null);
  const say = (text: string) => setNotice({ text });
  // A menu row's action runs once the menu has faded, so the next sheet or
  // popover never opens while the menu's Modal is still on screen.
  const pendingMenuAction = useRef<(() => void) | null>(null);
  const reduceMotion = useReduceMotion();

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), notice.undo ? 5000 : 2500);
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
    };
  }, [userId]);

  /** Duplicate and Send to Survey / Plot run on Walkthru on the web (they
   * copy plan files on the server): open its actions for this document. */
  async function openDocumentActions(doc: LocalWalkthrough) {
    if (actionRequest.current) return;
    const request = Symbol();
    actionRequest.current = request;
    try {
      const { activeAudioCapture } = await import("../capture/activeAudioCapture");
      const ready = await readyForDocumentActions(userId, doc.id);
      if (actionRequest.current !== request) return;
      const recorder = activeAudioCapture.getSnapshot();
      if (!ready || recorder.active?.walkthroughId === doc.id || recorder.starting || recorder.stopping) {
        say("Finish recordings and sync all changes before opening document actions.");
        return;
      }
      const origin = mobileReleaseChannel() === "nightly" ? "https://walkthru-nightly.kalvoe.com" : mobileAppUrl();
      const url = new URL("/", origin);
      url.searchParams.set("documentActions", doc.id);
      await Linking.openURL(url.href);
    } catch {
      if (actionRequest.current === request) say("Could not open document actions. Refresh and try again.");
    } finally {
      if (actionRequest.current === request) actionRequest.current = null;
    }
  }

  async function shareLinks(documents: LocalWalkthrough[], copy: boolean) {
    try {
      const states = await Promise.all(documents.map(doc => documentShareState(userId, doc.id)));
      if (!mounted.current) return;
      if (states.some(state => state.localOnly)) {
        return say("Sync documents saved only on this device before sharing links.");
      }
      if (states.some(state => state.unsent)) {
        return Alert.alert("Share the web copy?", "Some changes are still on this device. Sync first for the latest version.", [
          { text: "Cancel", style: "cancel" },
          { text: copy ? "Copy anyway" : "Share anyway", onPress: () => void sendLinks(documents, copy) },
        ]);
      }
      await sendLinks(documents, copy);
    } catch {
      say("Could not check sync. Try again.");
    }
  }

  async function sendLinks(documents: LocalWalkthrough[], copy: boolean) {
    if (!mounted.current) return;
    try {
      const links = documents.map((doc) => walkthroughWebLink(mobileAppUrl(), doc.id, mobileReleaseChannel())).join("\n");
      if (copy) {
        await Clipboard.setStringAsync(links);
        say(documents.length === 1 ? "Link copied. Access is unchanged." : "Links copied. Access is unchanged.");
      } else {
        await Share.share({ message: links });
      }
    } catch {
      say(copy ? "Could not copy the links." : "Could not open the share sheet.");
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
      await renameWalkthrough({ id: renaming.id, ownerId: userId, name, previousName: renaming.name });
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
      const walkthrough = await createWalkthrough({ ownerId: userId, name: draftName });
      if (!mounted.current) return;
      setSearch("");
      setShow(ALL);
      setWalkthroughs((current) => [walkthrough, ...current.filter(row => row.id !== walkthrough.id)]);
      setCreating(false);
      open(walkthrough);
      void syncOutbox(userId, { afterWrite: true }).catch(() => undefined);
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
    setReloadKey(n => n + 1);
    const request = ++latestRefresh.current;
    setLoading(true);
    try {
      const result = await runDashboardRefresh(userId, {
        quietSuccess: true,
        initialize: initializeLocalDatabase,
        listCachedWalkthroughs,
        cacheRemoteWalkthroughs: (id) => cacheRemoteWalkthroughs({ userId: id }),
        syncOutbox: id => syncOutbox(id, { afterWrite }),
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

  const active = useMemo(() => documentsForView(walkthroughs, userId, false), [walkthroughs, userId]);
  const archived = useMemo(() => documentsForView(walkthroughs, userId, true), [walkthroughs, userId]);
  const activeIds = useMemo(() => active.map((doc) => doc.id), [active]);
  const { extras, addLabels, removeLabel, noteOpened } = useHomeExtras(userId, activeIds, reloadKey, say);

  function open(doc: LocalWalkthrough) {
    noteOpened(doc.id);
    onOpenWalkthrough(doc);
  }

  /** Delete, as Survey's: to Archive, no confirm, with Undo. Each one waits
   * for its recordings and changes to be on the server first. */
  const bulkInProgress = useRef(false);
  async function deleteDocuments(rows: LocalWalkthrough[]) {
    if (!mounted.current || bulkInProgress.current || !rows.length) return;
    if (rows.some(row => row.owner_id !== userId)) return say(NOT_OWNER_DELETE);
    bulkInProgress.current = true;
    setArchiving(true);
    const changed = new Map<string, string>();
    try {
      const { activeAudioCapture } = await import("../capture/activeAudioCapture");
      for (const row of rows) {
        if (!mounted.current) return;
        const ready = await readyForDocumentActions(userId, row.id);
        if (!mounted.current) return;
        const take = activeAudioCapture.getSnapshot();
        if (!ready || take.starting || take.stopping || take.active?.walkthroughId === row.id) continue;
        const stamp = await setDocumentArchived(userId, row, true);
        if (stamp) changed.set(row.id, stamp);
      }
    } catch {
      // Keep only confirmed changes. The rest stay where they are.
    } finally {
      bulkInProgress.current = false;
      if (mounted.current) {
        setArchiving(false);
        setWalkthroughs(current => current.map(row => changed.has(row.id) ? { ...row, archived_at: changed.get(row.id) } : row));
        setSelected(current => {
          if (!current) return current;
          const next = new Set(current);
          for (const id of changed.keys()) next.delete(id);
          return next.size ? next : null;
        });
        const moved = rows.filter(row => changed.has(row.id));
        if (moved.length === rows.length) {
          setNotice({
            text: moved.length === 1 ? "Moved to Archive" : `${moved.length} documents moved to Archive`,
            undo: () => void restoreDocuments(moved),
          });
        } else {
          Alert.alert("Some documents stayed in Documents", `Archived ${changed.size} of ${rows.length}. Finish recordings, check your connection and sync before trying again.`);
        }
      }
    }
  }

  async function restoreDocuments(rows: LocalWalkthrough[]) {
    if (archiving) return;
    setArchiving(true);
    const back = new Set<string>();
    try {
      for (const row of rows) {
        await setDocumentArchived(userId, row, false);
        back.add(row.id);
      }
      say(rows.length === 1 ? "Document restored." : "Documents restored.");
    } catch {
      say("Could not restore. Check your connection and try again.");
    } finally {
      if (mounted.current) {
        setArchiving(false);
        setWalkthroughs((current) => current.map((item) => back.has(item.id) ? { ...item, archived_at: null } : item));
      }
    }
  }

  // The list: Survey's rows, narrowed by Show and search, in the picked order.
  const rows = useMemo(() => homeRows(active, extras), [active, extras]);
  const scoped = useMemo(() => rows.filter(row => {
    if (show.view === "received" && !(row.doc.owner_id && row.doc.owner_id !== userId)) return false;
    if (show.view === "sent" && !(row.doc.owner_id === userId && sent?.has(row.doc.id))) return false;
    if (show.label && !hasLabel(row.labels, show.label)) return false;
    if (!passesProjectFilter(row.project?.id, show.projects)) return false;
    return passesEditedRange(row.editedMs, show.edited);
  }), [rows, show, userId, sent]);
  const shown = useMemo(() => sortHomeRows(scoped.filter(row => matchesHomeSearch(row, search)), sort), [scoped, search, sort]);
  const archivedShown = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return archived.filter((entry) => entry.name.toLowerCase().includes(needle));
  }, [archived, search]);
  const names = useMemo(() => shown.map(row => row.doc.name), [shown]);
  const labelRows = useMemo(() => labelCounts(extras.labels, activeIds), [extras.labels, activeIds]);
  const projectRows = useMemo(() => projectCounts(rows), [rows]);
  const viewCounts = useMemo<Record<HomeView, number | null>>(() => ({
    all: active.length,
    sent: sent ? active.filter(doc => doc.owner_id === userId && sent.has(doc.id)).length : null,
    received: active.filter(doc => doc.owner_id && doc.owner_id !== userId).length,
  }), [active, sent, userId]);
  // A label or project no listed document carries any more stops narrowing.
  useEffect(() => {
    if (show.label && !labelRows.some(row => row.label.toLowerCase() === show.label!.toLowerCase())) {
      setShow(current => ({ ...current, label: null }));
    }
  }, [labelRows, show.label]);
  useEffect(() => {
    const kept = show.projects.filter(key => projectRows.some(row => row.key === key));
    if (kept.length !== show.projects.length) setShow(current => ({ ...current, projects: kept }));
  }, [projectRows, show.projects]);

  const chosen = useMemo(() => rows.filter(row => selected?.has(row.doc.id)).map(row => row.doc), [rows, selected]);
  const allShown = shown.length > 0 && shown.every(row => selected?.has(row.doc.id));
  const selecting = Boolean(selected) && !archive;

  // "Up to date." is the normal case and needs no banner.
  const syncBanner = syncMessage === "Up to date." ? null : syncMessage;
  useLayoutGlide(syncBanner ?? "", reduceMotion);
  useLayoutGlide(renameError ? "rename-error" : "", reduceMotion);

  function pickShowSort(pick: ShowSortPick) {
    if (pick.kind === "view") {
      if (pick.view === "sent") setSharingRefresh(n => n + 1);
      setSelected(null);
      setShow(current => ({ ...current, view: pick.view, label: null }));
    } else if (pick.kind === "label") {
      setSelected(null);
      setShow(current => ({ ...current, label: current.label?.toLowerCase() === pick.label.toLowerCase() ? null : pick.label }));
    } else if (pick.kind === "project") {
      setShow(current => ({ ...current, projects: toggleInList(current.projects, pick.key) }));
    } else if (pick.kind === "edited") {
      setShow(current => ({ ...current, edited: pick.range }));
    } else if (pick.kind === "sort") {
      setSort(current => nextSort(current, pick.key));
    } else if (pick.kind === "size") {
      (tablet ? saveTabletSize : savePhoneSize)(pick.size);
    } else {
      void shareDocumentList(shown.map(row => row.doc)).catch(() => Alert.alert("Couldn’t export the list", "Try again."));
    }
  }

  function runRowAction(action: RowAction, doc: LocalWalkthrough, anchor: Anchor | null) {
    if (action === "details") setDetails(doc.id);
    else if (action === "rename") startRename(doc);
    else if (action === "copy") { setClipboard(doc); say("Copied. Use Paste to make a copy."); }
    else if (action === "paste") { if (clipboard) void openDocumentActions(clipboard); }
    else if (action === "labels") setLabelsFor({ ids: [doc.id], anchor });
    else if (action === "download") void downloadDocuments([doc], say);
    else if (action === "send-survey" || action === "send-plot") void openDocumentActions(doc);
    else if (action === "share") setShareFor(doc);
    else void deleteDocuments([doc]);
  }

  const menuRows: MenuRow[] = menu ? documentMenuItems({
    hasLabels: (extras.labels.get(menu.doc.id) ?? []).length > 0,
    canPaste: Boolean(clipboard),
    isOwner: menu.doc.owner_id === userId,
    run: (action) => {
      const { doc, anchor } = menu;
      pendingMenuAction.current = () => runRowAction(action, doc, anchor);
    },
  }) : [];
  // The menu keeps its rows while it fades away.
  const lastMenuRows = useRef<MenuRow[]>([]);
  if (menu) lastMenuRows.current = menuRows;

  const moreRows = selectionMoreItems({
    count: chosen.length,
    run: (action) => {
      const docs = chosen;
      const anchor = moreMenu?.anchor ?? null;
      pendingMenuAction.current = () => {
        if (action === "download") void downloadDocuments(docs, say);
        else if (action === "labels") setLabelsFor({ ids: docs.map(doc => doc.id), anchor });
        else void shareDocumentList(sortHomeRows(homeRows(docs, extras), sort).map(row => row.doc))
          .catch(() => Alert.alert("Couldn’t export the list", "Try again."));
      };
    },
  });

  const swipeFor = (doc: LocalWalkthrough) => buildSwipeActions({
    lead: "share",
    onShare: () => setShareFor(doc),
    onDelete: () => deleteDocuments([doc]),
    can: { delete: doc.owner_id === userId ? true : NOT_OWNER_DELETE },
  });

  const detailsRow = details ? rows.find(row => row.doc.id === details) ?? null : null;
  const labelDocs = labelsFor ? active.filter(doc => labelsFor.ids.includes(doc.id)) : null;

  const selectButton = !archive ? (
    <Pressable accessibilityRole="button" accessibilityLabel={selected ? "Done" : "Select"}
      hitSlop={8}
      disabled={!selected && !shown.length} accessibilityState={{ selected: Boolean(selected), disabled: !selected && !shown.length }}
      onPress={() => setSelected(selected ? null : new Set())}
      style={({ pressed }) => [styles.iconButton, pressed && styles.iconPressed]}>
      <HomeIcon name={selected ? "done" : "listChecks"} size={16} color={!selected && !shown.length ? colors.inkQuiet : colors.inkSoft} />
    </Pressable>
  ) : undefined;

  const barButton = (key: string, label: string, icon: "duplicate" | "share" | "trash" | "more", run: () => void, reason: string | null) => (
    <Pressable key={key} accessibilityRole="button" accessibilityLabel={label}
      accessibilityState={{ disabled: Boolean(reason) }} accessibilityHint={reason ?? undefined}
      hitSlop={8} onPress={() => (reason ? say(reason) : run())}
      style={({ pressed }) => [styles.barIcon, pressed && !reason && styles.iconPressed]}>
      <HomeIcon name={icon} size={SELECT_BAR.glyph} color={reason ? colors.inkQuiet : colors.inkSoft} />
    </Pressable>
  );
  const moreRef = useRef<ComponentRef<typeof View> | null>(null);
  const ownedChosen = chosen.every(doc => doc.owner_id === userId);
  const selectBar = (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled"
      style={styles.bar} contentContainerStyle={styles.barContent}>
      <Pressable accessibilityRole="button" accessibilityLabel={allShown ? "Select none" : "Select all"} hitSlop={8}
        disabled={!shown.length}
        onPress={() => {
          const next = new Set(selected);
          for (const row of shown) {
            if (allShown) next.delete(row.doc.id);
            else next.add(row.doc.id);
          }
          setSelected(next);
        }}
        style={({ pressed }) => [styles.barWord, pressed && styles.iconPressed]}>
        <Text style={[styles.barWordText, !shown.length && styles.disabledText]}>{allShown ? "None" : "All"}</Text>
      </Pressable>
      {barButton("duplicate", "Duplicate", "duplicate", () => void openDocumentActions(chosen[0]!),
        !chosen.length ? NOTHING_PICKED : chosen.length > 1 ? "Duplicate one document at a time on the phone." : null)}
      {barButton("share", "Share", "share", () => void shareLinks(chosen, false), chosen.length ? null : NOTHING_PICKED)}
      {barButton("delete", "Delete", "trash", () => void deleteDocuments(chosen),
        !chosen.length ? NOTHING_PICKED : !ownedChosen ? NOT_OWNER_DELETE : archiving || loading ? "Wait for the list to finish updating." : null)}
      <View ref={moreRef} collapsable={false}>
        {barButton("more", "More actions", "more", () => void measureAnchor(moreRef).then((anchor) => setMoreMenu({ anchor })), chosen.length ? null : NOTHING_PICKED)}
      </View>
    </ScrollView>
  );

  const header = archive ? (
    <HomeHeader title="Archive" count={countLabel(archivedShown.length, "item")} avatar={avatar} onAvatar={onAvatar}>
      <SearchField value={search} onChangeText={setSearch} placeholder="Search" label="Search archive" />
    </HomeHeader>
  ) : (
    <HomeHeader title="Documents" count={selected ? `${chosen.length} selected` : countLabel(shown.length, "file")}
      avatar={avatar} onAvatar={onAvatar} titleAction={selectButton}>
      {selecting ? selectBar : (
        <>
          <SearchField value={search} onChangeText={setSearch} placeholder="Search" label="Search documents and labels" />
          <ShowSortControl
            show={show}
            sort={sort}
            size={listSize}
            viewCounts={viewCounts}
            labels={labelRows}
            projects={projectRows}
            canExport={shown.length > 0}
            onPick={pickShowSort}
          />
          <Button
            size="compact"
            kind="primary"
            label="New / Import"
            icon={<HomeIcon name="plus" size={12} color={colors.onAccent} />}
            onPress={() => { setSelected(null); setImportMenu(new AbortController()); }}
          />
        </>
      )}
    </HomeHeader>
  );

  const empty = loading ? undefined : archive ? (
    <EmptyState Icon={Archive} title={archived.length ? "No archived documents match." : "Nothing in Archive"} />
  ) : show.view === "sent" && !sent ? (
    sharingFailed ? <EmptyState Icon={Share2} title="Couldn’t check shared files"
      text="Check your connection and try again."
      action={<Button label="Retry" onPress={() => setSharingRefresh(n => n + 1)} />} />
      : <ActivityIndicator accessibilityLabel="Checking shared files" style={styles.loading} color={colors.inkMuted} />
  ) : show.view !== "all" && !scoped.length ? (
    <EmptyState Icon={Share2} title={show.view === "sent" ? "You haven’t shared any files" : "No files shared with you"}
      action={<Button label="Show all files" onPress={() => setShow(current => ({ ...current, view: "all" }))} />} />
  ) : active.length === 0 ? (
    <EmptyState
      Icon={FileText}
      title="No documents yet"
      text="Create a document to start placing nodes on a plan."
      action={<Button size="compact" kind="primary" label="New document" onPress={startCreate} />}
    />
  ) : !scoped.length ? (
    <EmptyState Icon={Search} title="No files match these filters"
      action={<Button label="Show all files" onPress={() => setShow(ALL)} />} />
  ) : (
    <EmptyState Icon={Search} title={`No document matches “${search.trim()}”`} text="Try another name, address or label." />
  );

  const refreshControl = (
    <RefreshControl refreshing={pulling} enabled={!archiving}
      onRefresh={() => { if (!archiving) { setPulling(true); void refresh(); } }} tintColor={colors.inkMuted} />
  );
  const tileWidth = (width - LIST_PANEL.marginHorizontal * 2 - 10 * (columns - 1)) / columns;
  const listLoading = loading && walkthroughs.length === 0
    ? <ActivityIndicator style={styles.loading} color={colors.inkMuted} /> : undefined;

  return (
    <View style={styles.screen}>
      {header}
      <DashboardSyncStatus message={syncBanner} style={styles.syncMessage} />

      {archive ? (
        <ListPanel>
          <FlatList
            data={archivedShown}
            keyExtractor={(doc) => doc.id}
            keyboardShouldPersistTaps="handled"
            refreshControl={refreshControl}
            ListHeaderComponent={listLoading}
            renderItem={({ item: doc, index }) => (
              <View style={[styles.archiveRow, index < archivedShown.length - 1 && styles.rowLine]}>
                <View style={styles.archiveText}>
                  <Text style={styles.archiveName} numberOfLines={1} ellipsizeMode="middle">{doc.name}</Text>
                  <Text style={styles.archiveMeta}>Archived {formatEdited(doc.archived_at!)}</Text>
                </View>
                <Button size="compact" label="Restore" disabled={archiving || loading}
                  onPress={() => void restoreDocuments([doc])} />
              </View>
            )}
            ListEmptyComponent={empty}
          />
        </ListPanel>
      ) : tiles ? (
        <FlatList
          key={`tiles-${columns}`}
          numColumns={columns}
          data={shown}
          extraData={selected}
          keyExtractor={(row) => row.doc.id}
          keyboardShouldPersistTaps="handled"
          refreshControl={refreshControl}
          contentContainerStyle={styles.tiles}
          columnWrapperStyle={columns > 1 ? styles.tileRow : undefined}
          ListHeaderComponent={listLoading}
          renderItem={({ item: row }) => (
            <DocumentTile
              row={row}
              width={tileWidth}
              sortKey={sort.key}
              selecting={selecting}
              checked={Boolean(selected?.has(row.doc.id))}
              disabled={archiving}
              onOpen={() => open(row.doc)}
              onToggle={() => toggleSelection(row.doc.id)}
              onMore={(anchor) => setMenu({ doc: row.doc, anchor })}
            />
          )}
          ListEmptyComponent={empty}
        />
      ) : (
        <ListPanel>
          <FlatList
            key="list"
            data={shown}
            extraData={selected}
            keyboardShouldPersistTaps="handled"
            keyExtractor={(row) => row.doc.id}
            onScrollBeginDrag={closeOpenSwipeRow}
            refreshControl={refreshControl}
            ListHeaderComponent={listLoading}
            renderItem={({ item: row, index }) => (
              <DocumentRow
                row={row}
                sortKey={sort.key}
                siblings={names}
                selecting={selecting}
                checked={Boolean(selected?.has(row.doc.id))}
                last={index === shown.length - 1}
                swipe={swipeFor(row.doc)}
                disabled={archiving}
                onOpen={() => open(row.doc)}
                onToggle={() => toggleSelection(row.doc.id)}
                onMore={(anchor) => setMenu({ doc: row.doc, anchor })}
              />
            )}
            ListEmptyComponent={empty}
          />
        </ListPanel>
      )}

      {/* Survey's toasts sit at the bottom and float over the list. */}
      {notice ? (
        <View accessibilityLiveRegion="polite" style={styles.toast}>
          <Text style={styles.toastText}>{notice.text}</Text>
          {notice.undo ? (
            <Pressable accessibilityRole="button" accessibilityLabel="Undo" hitSlop={10}
              onPress={() => { const undo = notice.undo; setNotice(null); undo?.(); }}>
              <Text style={styles.toastAction}>Undo</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      <Popover
        visible={menu !== null}
        anchor={menu?.anchor ?? null}
        align="left"
        minWidth={MENU.minWidth}
        label="Document actions"
        onClose={() => setMenu(null)}
        onExited={() => {
          const run = pendingMenuAction.current;
          pendingMenuAction.current = null;
          run?.();
        }}
      >
        <MenuRows rows={menu ? menuRows : lastMenuRows.current} onPick={(run) => { run(); setMenu(null); }}
          onExplain={(reason) => { setMenu(null); say(reason); }} />
      </Popover>

      <Popover
        visible={moreMenu !== null && selecting}
        anchor={moreMenu?.anchor ?? null}
        align="right"
        minWidth={MENU.minWidth}
        label="More actions"
        onClose={() => setMoreMenu(null)}
        onExited={() => {
          const run = pendingMenuAction.current;
          pendingMenuAction.current = null;
          run?.();
        }}
      >
        <MenuRows rows={moreRows} onPick={(run) => { run(); setMoreMenu(null); }}
          onExplain={(reason) => { setMoreMenu(null); say(reason); }} />
      </Popover>

      <DetailsSheet
        row={detailsRow}
        onClose={() => setDetails(null)}
        onOpen={(row) => open(row.doc)}
        onShare={(row) => setShareFor(row.doc)}
        onDownload={(row) => void downloadDocuments([row.doc], say)}
        onLabels={(row) => setLabelsFor({ ids: [row.doc.id], anchor: null })}
      />

      <LabelsPopover
        docs={labelDocs && labelDocs.length ? labelDocs : null}
        anchor={labelsFor?.anchor ?? null}
        labelsByDoc={extras.labels}
        onAdd={addLabels}
        onRemove={removeLabel}
        onClose={() => setLabelsFor(null)}
      />

      <SheetModal visible={shareFor !== null} title="Share" onClose={() => setShareFor(null)}>
        {shareFor ? (
          <>
            <SectionLabel>Link</SectionLabel>
            <Text style={type.body}>Anyone you send it to opens it with their own access. Access is unchanged.</Text>
            <View style={styles.shareRow}>
              <Button label="Share link" onPress={() => void shareLinks([shareFor], false)} style={styles.grow} />
              <Button label="Copy link" onPress={() => void shareLinks([shareFor], true)} style={styles.grow} />
            </View>
            <ShareExportActions walkthrough={shareFor} userId={userId} />
          </>
        ) : null}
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
        {importMenu ? <ImportDocumentOptions key={userId} signal={importMenu.signal}
          onBlank={() => { closeImportMenu(); startCreate(); }} onOpened={closeImportMenu} /> : <>
        <TextInput ref={createRef} accessibilityLabel="Document name" placeholder="Document name"
          placeholderTextColor={colors.inkMuted} value={draftName} onChangeText={(text) => { setDraftName(text); setRenameError(null); }}
          style={styles.nameInput} editable={!savingName} returnKeyType="done" keyboardAppearance={theme}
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
  iconButton: { width: 28, height: 28, alignItems: "center", justifyContent: "center", borderRadius: radii.control },
  iconPressed: { backgroundColor: colors.pressed, transform: [{ scale: 0.92 }] },
  bar: { flex: 1, height: 44, marginVertical: -8 },
  barContent: { alignItems: "center", gap: SELECT_BAR.gap, paddingVertical: 8 },
  barIcon: { width: SELECT_BAR.button, height: SELECT_BAR.button, alignItems: "center", justifyContent: "center", borderRadius: 5 },
  barWord: { height: SELECT_BAR.button, minWidth: 36, paddingHorizontal: 10, alignItems: "center", justifyContent: "center", borderRadius: 5 },
  barWordText: { fontFamily: fonts.medium, fontSize: 13, color: colors.inkSoft },
  disabledText: { color: colors.inkQuiet },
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
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: radii.card,
    borderWidth: 1,
    borderColor: colors.rule,
    backgroundColor: colors.paperRaised,
  },
  toastText: { flex: 1, fontFamily: fonts.medium, fontSize: 13, color: colors.ink },
  toastAction: { fontFamily: fonts.semibold, fontSize: 13, color: colors.accent },
  loading: { paddingVertical: 24 },
  rowLine: { borderBottomWidth: 1, borderColor: colors.rule },
  archiveRow: {
    minHeight: HOME_CARD.minHeight,
    flexDirection: "row",
    alignItems: "center",
    gap: HOME_CARD.gap,
    paddingVertical: 8,
    paddingHorizontal: 10,
  },
  archiveText: { flex: 1, minWidth: 0 },
  archiveName: { fontFamily: fonts.bold, fontSize: HOME_CARD.title, color: colors.ink },
  archiveMeta: { marginTop: 2, fontFamily: fonts.regular, fontSize: HOME_CARD.meta, color: colors.inkMuted },
  tiles: { paddingTop: 2, paddingHorizontal: LIST_PANEL.marginHorizontal, paddingBottom: 12, gap: 10 },
  tileRow: { gap: 10 },
  shareRow: { flexDirection: "row", gap: 8 },
  grow: { flex: 1 },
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
