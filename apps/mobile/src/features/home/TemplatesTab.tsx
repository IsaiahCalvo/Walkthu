// Templates on the phone, everything the web's Templates tab does, laid out
// as Survey's phone Templates (TemplatesEditor.jsx `.templates-mobile-layout`):
// a list of templates; a tap pushes the template's own screen (‹ Templates,
// a swipe in from the left edge or Android Back go back); each row has ⋯,
// a long press and swipe actions; Select mode acts on several. A Category's
// Node look (glyph or icon, ring, fill, text colour) opens in a bottom sheet
// that saves when it closes. Writes follow the web's server actions
// (lib/templateEdits.ts); simple edits made offline wait in a queue
// (lib/templateOutbox.ts) and send themselves later.
import { haptics } from "@/lib/haptics";
import { useEffect, useMemo, useRef, useState, type ComponentProps, type ComponentRef, type ReactElement, type ReactNode } from "react";
import {
  Animated,
  AppState,
  Easing,
  Linking,
  PanResponder,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from "react-native";
import { Check, ChevronLeft, Copy, Ellipsis, FolderInput, FolderOutput, LayoutTemplate, ListChecks, PencilLine, Plus, Search, Share2, Trash2 } from "lucide-react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import NetInfo from "@react-native-community/netinfo";
import { launchImageLibraryAsync } from "expo-image-picker";
import { manipulateAsync, SaveFormat } from "expo-image-manipulator";
import { mobileAppUrl } from "@/lib/env";
import { mobileReleaseChannel } from "@/lib/releaseChannel";
import { supabase } from "@/lib/supabase";
import { fonts, radius } from "@/theme";
import { Button, SheetModal, useFocusWhenOpen } from "@/components/ui";
import { confirm } from "@/components/dialogStore";
import { useBackLayer } from "@/lib/backStack";
import { makeStyles, useTheme } from "@/appearance";
import { useLayoutGlide, useReduceMotion } from "@/lib/motion";
import { EmptyState, HomeHeader, ListPanel, SearchField } from "@/components/home";
import type { Anchor } from "@/components/popover";
import { ICON_STROKE, LIST_PANEL, SHEET, hitPad } from "@/phoneLayout";
import {
  MAX_TEMPLATE_DESCRIPTION_LENGTH,
  OFFLINE_REASON,
  TEMPLATE_LIMIT_REASON,
  acceptShare,
  accountPlanFrom,
  addCategory,
  createTemplate,
  deleteCategories,
  deleteTemplates,
  duplicateCategories,
  duplicateTemplates,
  isNetworkError,
  listIncomingShares,
  nameTooLongHint,
  sendCategories,
  shareTemplateItem,
  templateLimitFor,
  updateCategory,
  uploadCategoryIcon,
  type IncomingShare,
} from "@/lib/templateEdits";
import {
  applyQueuedEdits,
  enqueueTemplateEdit,
  queueHolds,
  readQueue,
  replayTemplateEdits,
  sendQueuedEdit,
  type CategoryView,
  type QueuedTemplateEdit,
  type TemplateView,
} from "@/lib/templateOutbox";
import { removeIconPatch, type LookPatch } from "@/lib/templateAppearance";
import { singleFlight } from "@/lib/singleFlight";
import { settingsLink } from "./settingsLinks";
import { ActionMenu } from "../templates/ActionMenu";
import { CategoryList, type EdgeScroller } from "../templates/CategoryList";
import { NodeLookSheet } from "../templates/NodeLookSheet";
import { NodePin, lookOf } from "../templates/NodePin";
import { useIconUrls } from "../templates/useIconUrls";
import { SwipeRow, shutSwipeRows, type SwipeAction } from "../templates/SwipeRow";
import {
  CATEGORY_SWIPE,
  EDGE_SWIPE,
  QUEUED_NOTE,
  SHARED_BADGE_REASON,
  SHARED_NOT_SELECTABLE,
  SKELETON_ROWS,
  TEMPLATE_SWIPE,
  categoryMenuItems,
  countWords,
  deleteCategoriesConfirm,
  deleteTemplatesConfirm,
  edgeSwipeCommits,
  READ_ONLY_REASONS,
  shareOutcomeText,
  readsAgainOnNet,
  emptyCategoriesText,
  filterCategories,
  filterTemplates,
  skippedDeleteReason,
  templateIsReadOnly,
  templateMenuItems,
  templatesCountLabel,
  type MenuAction,
} from "../templates/templatesModel";

const cacheKey = (userId: string) => `walkthrough.templates.${userId}`;

/**
 * Home unmounts a tab when another is chosen; the open template and both
 * searches are kept here per account, so coming back finds them as left.
 */
const kept = new Map<string, { openId: string | null; search: string; detailSearch: string }>();

/** Signing out forgets it too; tests start clean. */
export function forgetTemplatesTabState() {
  kept.clear();
}
const PUSH_EASE = Easing.bezier(...EDGE_SWIPE.curve);
const SWIPE_LABELS: Record<MenuAction, string> = {
  rename: "Rename", duplicate: "Duplicate", move: "Move", copy: "Copy", share: "Share", delete: "Delete",
};
const SWIPE_ICONS = { rename: PencilLine, duplicate: Copy, move: FolderInput, copy: FolderOutput, share: Share2, delete: Trash2 } as const;

type Outcome = { ok: true } | { ok: false; reason: string };

type Dialog =
  | { kind: "newTemplate" }
  | { kind: "renameTemplate"; template: TemplateView }
  | { kind: "newCategory"; template: TemplateView }
  | { kind: "renameCategory"; template: TemplateView; category: CategoryView }
  | { kind: "share"; items: Array<{ kind: "template" | "category"; id: string; name: string }> }
  | { kind: "destination"; mode: "copy" | "move"; ids: string[]; fromTemplateId: string }
  | { kind: "acceptCategory"; share: IncomingShare };

type Menu =
  | { kind: "template"; template: TemplateView }
  | { kind: "category"; template: TemplateView; category: CategoryView };

const CATEGORY_COLUMNS =
  "id,name,color,fill_color,text_color,glyph,icon_storage_path,icon_mode,icon_offset_x,icon_offset_y,icon_scale,template_id,sort_order";

/** Reads every template this account can see and their Categories with their whole look. */
async function loadTemplates(): Promise<TemplateView[]> {
  const { data: templates, error } = await supabase
    .from("templates")
    .select("id,name,description,owner_id")
    .is("deleted_at", null)
    .order("name");
  if (error) throw error;
  const ids = (templates ?? []).map((t) => t.id as string);
  const { data: types, error: typesError } = ids.length
    ? await supabase
        .from("node_types")
        .select(CATEGORY_COLUMNS)
        .in("template_id", ids)
        .is("walkthrough_id", null)
        .is("deleted_at", null)
        .order("sort_order")
    : { data: [], error: null };
  if (typesError) throw typesError;
  const rows = (types ?? []) as Array<CategoryView & { template_id: string }>;
  return (templates ?? []).map((t) => ({
    id: t.id as string,
    name: t.name as string,
    description: (t.description as string | null | undefined) ?? null,
    ownerId: t.owner_id as string | undefined,
    categories: rows
      .filter((row) => row.template_id === t.id)
      .map(({ template_id: _templateId, ...row }) => row),
  }));
}

/** The cache keeps everything but icon addresses (useIconUrls keeps the icons themselves). */
function forCache(rows: readonly TemplateView[]) {
  return rows.map((row) => ({ ...row, categories: row.categories.map(({ iconUrl: _iconUrl, ...category }) => category) }));
}

function isCachedRows(value: unknown): value is TemplateView[] {
  return Array.isArray(value) && value.every((row) =>
    typeof row?.id === "string" && typeof row.name === "string" && Array.isArray(row.categories)
    && row.categories.every((category: CategoryView) => typeof category?.id === "string" && typeof category.name === "string"
      && (category.color == null || typeof category.color === "string")));
}

function SharedBadge({ onPress }: { onPress: () => void }) {
  const styles = useStyles();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel="Shared" accessibilityHint={SHARED_BADGE_REASON} hitSlop={hitPad(18)}
      onPress={onPress} style={styles.badge}>
      <Text style={styles.badgeText}>Shared</Text>
    </Pressable>
  );
}

function Checkbox({ checked }: { checked: boolean }) {
  const { colors } = useTheme();
  const styles = useStyles();
  return (
    <View style={[styles.check, checked && styles.checked]}>
      {checked ? <Check size={11} color={colors.onAccent} strokeWidth={2.2} /> : null}
    </View>
  );
}

export function TemplatesTab({ userId, plan, avatar, onAvatar }: {
  userId: string;
  /** The account's plan (app_metadata.account_plan): Free allows one Template. */
  plan?: unknown;
  avatar: string;
  onAvatar: (anchor: Anchor | null) => void;
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  const reduceMotion = useReduceMotion();
  const { width } = useWindowDimensions();

  const [serverRows, setServerRows] = useState<TemplateView[] | null>(null);
  const [queue, setQueue] = useState<QueuedTemplateEdit[]>([]);
  const [pulling, setPulling] = useState(false);
  const [offline, setOffline] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  /** A read the server refused (not a lost connection): said as such, never as Offline. */
  const [loadError, setLoadError] = useState(false);
  const [search, setSearch] = useState(() => kept.get(userId)?.search ?? "");
  const [detailSearch, setDetailSearch] = useState(() => kept.get(userId)?.detailSearch ?? "");
  const [openId, setOpenId] = useState<string | null>(() => kept.get(userId)?.openId ?? null);
  const [select, setSelect] = useState<null | "templates" | "categories">(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [shares, setShares] = useState<IncomingShare[]>([]);
  const [email, setEmail] = useState<string | null>(null);
  const [accountPlan, setAccountPlan] = useState<string>(() => accountPlanFrom({ account_plan: plan }));
  const [notice, setNotice] = useState<{ text: string; tone: "quiet" | "danger" } | null>(null);
  const [menu, setMenu] = useState<Menu | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const afterMenu = useRef<(() => void) | null>(null);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [look, setLook] = useState<{ templateId: string; categoryId: string } | null>(null);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  // A ref as well as state: two quick taps land before the state re-renders.
  const busyRef = useRef(false);
  const lastRefresh = useRef(0);
  const offlineRef = useRef(offline);
  offlineRef.current = offline;

  // Icons come from the device's kept files (or a signed address until then),
  // so a refresh never re-signs them and they show offline.
  const iconPaths = useMemo(
    () => (serverRows ?? []).flatMap((row) => row.categories.flatMap((category) => (category.icon_storage_path ? [category.icon_storage_path] : []))),
    [serverRows],
  );
  const icons = useIconUrls(iconPaths);
  const rows = useMemo(() => {
    if (!serverRows) return null;
    return applyQueuedEdits(serverRows, queue).map((row) => ({
      ...row,
      categories: row.categories.map((category) => ({
        ...category,
        iconUrl: category.icon_storage_path ? (icons[category.icon_storage_path] ?? null) : null,
      })),
    }));
  }, [serverRows, queue, icons]);
  const openTemplate = rows?.find((row) => row.id === openId) ?? null;
  const ownTemplates = (rows ?? []).filter((row) => !templateIsReadOnly(row, userId));
  const limit = templateLimitFor(accountPlan);
  const atLimit = limit !== null && ownTemplates.length >= limit;

  useLayoutGlide(`${offline}:${notice?.text ?? ""}:${shares.length}:${queue.length}`, reduceMotion, openId ?? "list");

  // ------------------------------------------------------------- loading

  async function readAndReplay() {
    const attempt = ++lastRefresh.current;
    try {
      const next = await loadTemplates();
      if (attempt !== lastRefresh.current) return;
      setServerRows(next);
      setOffline(false);
      setLoadFailed(false);
      setLoadError(false);
      await AsyncStorage.setItem(cacheKey(userId), JSON.stringify(forCache(next))).catch(() => {});
      if ((await readQueue(userId)).length > 0) {
        const replay = await replayTemplateEdits(userId);
        setQueue(await readQueue(userId));
        if (replay.refused.length > 0) setNotice({ text: replay.refused[0]!, tone: "danger" });
        if (replay.sent > 0 || replay.refused.length > 0) {
          const after = await loadTemplates();
          if (attempt === lastRefresh.current) setServerRows(after);
        }
      }
      const session = await supabase.auth.getSession().catch(() => null);
      const incoming = await listIncomingShares(session?.data.session?.user.email);
      if (incoming.ok && attempt === lastRefresh.current) setShares(incoming.shares);
    } catch (error) {
      if (attempt === lastRefresh.current) {
        // Only a request that never reached the server is Offline; a refusal
        // (a 500, row security) is said as a failed read, and edits still send.
        const lost = isNetworkError(error);
        setOffline(lost);
        setLoadError(!lost);
        setLoadFailed(true);
      }
    } finally {
      if (attempt === lastRefresh.current) setPulling(false);
    }
  }

  // One read and replay at a time: mount, NetInfo, AppState, a pull and a
  // save can all ask at once, and each queued edit must go out once.
  const refreshRef = useRef<(() => Promise<void>) | null>(null);
  const readAndReplayRef = useRef(readAndReplay);
  readAndReplayRef.current = readAndReplay;
  if (!refreshRef.current) refreshRef.current = singleFlight(() => readAndReplayRef.current());
  const refresh = () => refreshRef.current!();

  useEffect(() => {
    void supabase.auth.getSession().then(({ data }) => {
      const user = data.session?.user;
      setEmail(user?.email ?? null);
      if (user?.app_metadata) setAccountPlan(accountPlanFrom(user.app_metadata));
    }).catch(() => {});
    void readQueue(userId).then(setQueue);
    void AsyncStorage.getItem(cacheKey(userId))
      .then((saved) => {
        // Parse outside React's updater so a damaged cache rejects this
        // promise instead of throwing during render.
        if (!saved) return;
        const cached: unknown = JSON.parse(saved);
        if (!isCachedRows(cached)) return;
        setServerRows((current) => current ?? cached.map((row) => ({ ...row, description: row.description ?? null })));
      })
      .catch(() => {});
    void refresh();
    // Back online, or back in the app: read again and send what waits.
    // NetInfo answers at once with the current state; only a change from
    // offline to online reads again.
    let connected: boolean | null | undefined;
    const stopNet = NetInfo.addEventListener((state) => {
      const was = connected;
      connected = state.isConnected;
      if (readsAgainOnNet(was, state.isConnected, offlineRef.current)) void refresh();
    });
    const app = AppState.addEventListener("change", (next) => {
      if (next === "active") void refresh();
    });
    return () => {
      stopNet?.();
      app.remove();
    };
    // refresh reads what it needs through refs, setters and storage.
  }, [userId]);

  useEffect(() => {
    kept.set(userId, { openId, search, detailSearch });
  }, [userId, openId, search, detailSearch]);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 5000);
    return () => clearTimeout(timer);
  }, [notice]);

  // --------------------------------------------------------- navigation

  const push = useRef(new Animated.Value(0)).current;
  const screenWidth = useRef(width);
  screenWidth.current = width;

  function openScreen(id: string) {
    shutSwipeRows();
    setDetailSearch("");
    setSelect(null);
    setSelected(new Set());
    setOpenId(id);
    push.setValue(screenWidth.current);
    Animated.timing(push, { toValue: 0, duration: reduceMotion ? 0 : EDGE_SWIPE.settleMs, easing: PUSH_EASE, useNativeDriver: true }).start();
  }

  function closeScreen(from?: number) {
    shutSwipeRows();
    if (from !== undefined) push.setValue(from);
    Animated.timing(push, { toValue: screenWidth.current, duration: reduceMotion ? 0 : EDGE_SWIPE.settleMs, easing: PUSH_EASE, useNativeDriver: true })
      .start(() => {
        setOpenId(null);
        setSelect(null);
        setSelected(new Set());
        setDetailSearch("");
      });
  }
  const closeRef = useRef(closeScreen);
  closeRef.current = closeScreen;

  // Survey's back swipe: from the left edge, claimed after 12px, committed past
  // 18% of the width (64 to 96px) or on a flick, else it springs back.
  // It listens on the whole screen in the capture phase, so nothing is laid
  // over the rows' left edge, and takes only a drag that began in the edge zone.
  const edge = useRef(PanResponder.create({
    onMoveShouldSetPanResponderCapture: (_, g) => g.x0 <= EDGE_SWIPE.zone && g.dx > EDGE_SWIPE.claim && Math.abs(g.dx) > Math.abs(g.dy),
    onPanResponderMove: (_, g) => push.setValue(Math.max(0, g.dx)),
    onPanResponderRelease: (_, g) => {
      if (edgeSwipeCommits(g.dx, g.vx, screenWidth.current)) closeRef.current(Math.max(0, g.dx));
      else Animated.timing(push, { toValue: 0, duration: EDGE_SWIPE.settleMs, easing: PUSH_EASE, useNativeDriver: true }).start();
    },
    onPanResponderTerminationRequest: () => false,
  })).current;

  // Android Back (lib/backStack.ts): an open sheet or dialog closes first, as
  // the newer layer; then Select mode, then the template screen.
  useBackLayer(Boolean(openId || select), () => {
    if (select) {
      setSelect(null);
      setSelected(new Set());
    } else closeRef.current();
  });

  // A template that went away (deleted here or elsewhere) closes its screen.
  useEffect(() => {
    if (openId && rows && !rows.some((row) => row.id === openId)) {
      setOpenId(null);
      setSelect(null);
    }
  }, [rows, openId]);

  // ------------------------------------------------------------ saving

  function say(text: string, tone: "quiet" | "danger" = "quiet") {
    setNotice({ text, tone });
  }

  /** A rename, description, look or order: sent now, or kept for later when offline. */
  async function saveEdit(edit: QueuedTemplateEdit): Promise<Outcome> {
    // Shown at once, in the same commit as the change that asked for it (a
    // dropped row stays where it landed); a refusal reads the server's copy back.
    const before = serverRows;
    // A read that started before this edit would put the old copy back over
    // it: drop its answer. Every way out below reads again after.
    lastRefresh.current += 1;
    setServerRows((current) => (current ? applyQueuedEdits(current, [edit]) : current));
    const queueIt = async (): Promise<Outcome> => {
      setQueue(await enqueueTemplateEdit(userId, edit));
      say(QUEUED_NOTE);
      // Marked offline is a guess from the last failed request: read again,
      // which sends the queue in order if the connection is in fact back.
      void refresh();
      return { ok: true };
    };
    if (offline) return queueIt();
    // An older edit to the same thing still waits: sent directly, this one
    // could land first and the replay would then put the older value back.
    // Merge it in and send the queue in order instead.
    if (queueHolds(await readQueue(userId), edit)) {
      setQueue(await enqueueTemplateEdit(userId, edit));
      void refresh();
      return { ok: true };
    }
    const result = await sendQueuedEdit(userId, edit);
    if (result.ok) {
      void refresh();
      return { ok: true };
    }
    if (result.offline) {
      // Kept as shown; the queue sends it later.
      setOffline(true);
      return queueIt();
    }
    setServerRows(before);
    void refresh();
    return { ok: false, reason: result.reason };
  }

  async function run<T extends { ok: boolean; reason?: string }>(work: () => Promise<T>, done?: (result: T) => void) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      const result = await work();
      if (!result.ok) say(result.reason ?? "Something went wrong.", "danger");
      else done?.(result);
      await refresh();
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  /** At the Free limit, New and Duplicate lead to the plan instead (web: Upgrade to Pro). */
  function upgrade() {
    void confirm({ title: "Free plan limit reached", message: TEMPLATE_LIMIT_REASON, confirmLabel: "Upgrade to Pro" }).then((ok) => {
      if (!ok) return;
      const url = settingsLink(mobileAppUrl(), mobileReleaseChannel() === "nightly" ? "nightly" : "stable", "subscription");
      void Linking.openURL(url).catch(() => say("Couldn’t open your plan. Check your connection and try again.", "danger"));
    });
  }

  function newTemplate() {
    if (atLimit) return upgrade();
    setDialog({ kind: "newTemplate" });
  }

  async function confirmDeleteTemplates(ids: string[]) {
    const { title, message } = deleteTemplatesConfirm(ids.length);
    if (!(await confirm({ title, message, confirmLabel: "Delete forever", danger: true }))) return;
    void run(() => deleteTemplates(userId, ids), (result) => {
      if (result.ok && result.count < ids.length) say(skippedDeleteReason(ids.length - result.count), "danger");
      setSelect(null);
      setSelected(new Set());
      if (openId && ids.includes(openId)) closeRef.current();
    });
  }

  async function confirmDeleteCategories(ids: string[]) {
    const { title, message } = deleteCategoriesConfirm(ids.length);
    if (!(await confirm({ title, message, confirmLabel: "Delete forever", danger: true }))) return;
    void run(() => deleteCategories(userId, ids), () => {
      setSelect(null);
      setSelected(new Set());
    });
  }

  function duplicateTemplateIds(ids: string[]) {
    if (atLimit) return upgrade();
    void run(() => duplicateTemplates(userId, accountPlan, ids), (result) => {
      if (result.ok) say(result.count === 1 ? "Duplicated." : `Duplicated ${result.count} templates.`);
      setSelect(null);
      setSelected(new Set());
    });
  }

  function templateAction(template: TemplateView, action: MenuAction) {
    if (action === "rename") setDialog({ kind: "renameTemplate", template });
    // Survey's row Copy makes a copy of the template, as Duplicate does.
    else if (action === "duplicate" || action === "copy") duplicateTemplateIds([template.id]);
    else if (action === "share") setDialog({ kind: "share", items: [{ kind: "template", id: template.id, name: template.name }] });
    else if (action === "delete") void confirmDeleteTemplates([template.id]);
  }

  function categoryAction(template: TemplateView, category: CategoryView, action: MenuAction) {
    if (action === "rename") setDialog({ kind: "renameCategory", template, category });
    else if (action === "duplicate") void run(() => duplicateCategories(userId, [category.id]));
    else if (action === "move" || action === "copy") setDialog({ kind: "destination", mode: action, ids: [category.id], fromTemplateId: template.id });
    else if (action === "share") setDialog({ kind: "share", items: [{ kind: "category", id: category.id, name: category.name }] });
    else if (action === "delete") void confirmDeleteCategories([category.id]);
  }

  function openMenu(next: Menu) {
    shutSwipeRows();
    setMenu(next);
    setMenuOpen(true);
  }

  function pickFromMenu(action: MenuAction) {
    const current = menu;
    if (!current) return;
    // The next sheet or alert waits until this one has slid away (iOS opens one Modal at a time).
    afterMenu.current = current.kind === "template"
      ? () => templateAction(current.template, action)
      : () => categoryAction(current.template, current.category, action);
    setMenuOpen(false);
  }

  const hasOtherOwnTemplate = (templateId: string) => ownTemplates.some((row) => row.id !== templateId);

  function templateSwipe(template: TemplateView): SwipeAction[] {
    if (offline) return [];
    const readOnly = templateIsReadOnly(template, userId);
    // A shared template keeps Delete in the row, as Survey does, dimmed: a tap says why.
    return TEMPLATE_SWIPE.filter((action) => !readOnly || action === "duplicate" || action === "delete")
      .map((action) => {
        const reason = readOnly && action === "delete" ? READ_ONLY_REASONS.delete : undefined;
        return {
          key: action,
          label: SWIPE_LABELS[action],
          Icon: SWIPE_ICONS[action],
          danger: action === "delete",
          disabledReason: reason,
          run: () => (reason ? say(reason) : templateAction(template, action)),
        };
      });
  }

  function categorySwipe(template: TemplateView, category: CategoryView): SwipeAction[] {
    if (offline) return [];
    const moveOk = hasOtherOwnTemplate(template.id);
    return CATEGORY_SWIPE.filter((action) => moveOk || (action !== "move" && action !== "copy")).map((action) => ({
      key: action,
      label: SWIPE_LABELS[action],
      Icon: SWIPE_ICONS[action],
      danger: action === "delete",
      run: () => categoryAction(template, category, action),
    }));
  }

  // ------------------------------------------------------------- icons

  async function pickIcon(categoryId: string): Promise<Outcome | null> {
    if (offline) return { ok: false, reason: OFFLINE_REASON };
    try {
      // No system crop: on iOS it hands back a JPEG, which fills a transparent
      // logo's background. Adjust icon frames it instead, as on the web.
      const picked = await launchImageLibraryAsync({ mediaTypes: ["images"], allowsEditing: false, quality: 1 });
      const asset = picked.assets?.[0];
      if (picked.canceled || !asset) return null;
      // A square PNG of at most 512px keeps a transparent icon clear and well under 5 MB.
      const png = await manipulateAsync(asset.uri, [{ resize: { width: Math.min(512, asset.width || 512) } }], { format: SaveFormat.PNG });
      const bytes = await (await fetch(png.uri)).arrayBuffer();
      const result = await uploadCategoryIcon(userId, categoryId, bytes);
      if (!result.ok) return result;
      await refresh();
      return { ok: true };
    } catch (error) {
      return { ok: false, reason: error instanceof Error ? error.message : "Couldn’t upload the icon." };
    }
  }

  // ------------------------------------------------------------- render

  const shownTemplates = useMemo(() => filterTemplates(rows ?? [], search), [rows, search]);
  const searching = Boolean(search.trim());
  const lookTemplate = look ? rows?.find((row) => row.id === look.templateId) ?? null : null;
  const lookCategory = look ? lookTemplate?.categories.find((category) => category.id === look.categoryId) ?? null : null;

  function toggle(id: string) {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  const selectPool = select === "templates"
    ? shownTemplates.filter((row) => !templateIsReadOnly(row, userId)).map((row) => row.id)
    : filterCategories(openTemplate?.categories ?? [], detailSearch).map((category) => category.id);
  const allPicked = selectPool.length > 0 && selectPool.every((id) => selected.has(id));

  const headerRowTwo = select ? (
    <View style={styles.selectBar}>
      <Button size="compact" kind="quiet" label="Done" onPress={() => { setSelect(null); setSelected(new Set()); }} />
      <Text style={styles.selectCount}>{selected.size} selected</Text>
      <Button size="compact" kind="quiet" label={allPicked ? "None" : "All"}
        onPress={() => setSelected(allPicked ? new Set() : new Set(selectPool))} />
    </View>
  ) : openTemplate ? (
    <>
      <Pressable accessibilityRole="button" accessibilityLabel="Back to Templates" hitSlop={hitPad(28)} onPress={() => closeScreen()}
        style={({ pressed }) => [styles.back, pressed && styles.pressed]}>
        <ChevronLeft size={13} color={colors.ink} strokeWidth={ICON_STROKE} />
        <Text style={styles.backText}>Templates</Text>
      </Pressable>
      <SearchField value={detailSearch} onChangeText={setDetailSearch} placeholder="Search template" />
    </>
  ) : (
    <>
      <SearchField value={search} onChangeText={(text) => { setSearch(text); shutSwipeRows(); }} placeholder="Search templates" />
      {rows && rows.length > 0 ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Select templates" hitSlop={hitPad(28)}
          onPress={() => { setSelect("templates"); setSelected(new Set()); }} style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}>
          <ListChecks size={15} color={colors.inkSoft} strokeWidth={ICON_STROKE} />
        </Pressable>
      ) : null}
      {rows && rows.length === 0 ? null : (
        <Button size="compact" kind="primary" label="New template" icon={<Plus size={12} color={colors.onAccent} strokeWidth={2} />} onPress={newTemplate} />
      )}
    </>
  );

  const banner = notice ? (
    <Text accessibilityLiveRegion="polite" style={[styles.banner, notice.tone === "danger" && styles.bannerDanger]}>{notice.text}</Text>
  ) : offline ? (
    <Text style={styles.banner}>
      {rows ? "Offline. Showing the last saved copy. Pull to retry." : "Could not load templates. Pull to retry."}
    </Text>
  ) : loadError ? (
    <Text style={[styles.banner, styles.bannerDanger]}>
      {rows ? "Couldn’t refresh templates. Showing the last saved copy. Pull to retry." : "Could not load templates. Pull to retry."}
    </Text>
  ) : queue.length > 0 ? <Text style={styles.banner}>{QUEUED_NOTE}</Text> : null;

  const refreshControl = <RefreshControl refreshing={pulling} onRefresh={() => { setPulling(true); void refresh(); }} tintColor={colors.inkMuted} />;

  const list = (
    <ScrollView keyboardShouldPersistTaps="handled" refreshControl={refreshControl} onScrollBeginDrag={shutSwipeRows}>
      {shares.length > 0 && !select ? (
        <View style={styles.shares}>
          <Text style={styles.sectionLabel}>Shared with me</Text>
          {shares.map((share) => (
            <View key={share.id} style={styles.shareRow}>
              <View style={styles.grow}>
                <Text style={styles.shareTitle} numberOfLines={1}>{share.title}</Text>
                <Text style={styles.shareMeta} numberOfLines={1}>{share.kind === "template" ? "Template" : "Category"}{share.senderEmail ? ` - ${share.senderEmail}` : ""}</Text>
              </View>
              <Button size="compact" kind="primary" label="Accept" disabled={busy || offline}
                onPress={() => {
                  if (share.kind === "category") {
                    if (ownTemplates.length === 0) return say("Make a template first.", "danger");
                    return setDialog({ kind: "acceptCategory", share });
                  }
                  if (atLimit) return upgrade();
                  void run(() => acceptShare({ userId, userEmail: email, plan: accountPlan, shareId: share.id }),
                    () => say(`Added “${share.title}” to your templates.`));
                }} />
            </View>
          ))}
        </View>
      ) : null}
      {rows === null && !loadFailed ? (
        SKELETON_ROWS.map((row, index) => (
          <View key={index} accessibilityLabel={index === 0 ? "Loading templates" : undefined}
            style={[styles.templateRow, index < SKELETON_ROWS.length - 1 && styles.rowRule]}>
            <View style={styles.grow}>
              <View style={[styles.bar, { width: `${row.title * 100}%`, height: 11 }]} />
              <View style={[styles.bar, { width: `${row.meta * 100}%`, height: 8, marginTop: 8 }]} />
              <View style={styles.pins}>{[0, 1, 2].map((dot) => <View key={dot} style={styles.dotSkeleton} />)}</View>
            </View>
          </View>
        ))
      ) : rows && rows.length === 0 ? (
        <EmptyState Icon={LayoutTemplate} title="No templates yet" text="Make one, then add its Categories."
          action={<Button kind="primary" label="New template" icon={<Plus size={12} color={colors.onAccent} strokeWidth={2} />} onPress={newTemplate} />} />
      ) : rows && shownTemplates.length === 0 ? (
        <EmptyState Icon={Search} title={`No template matches “${search.trim()}”`} />
      ) : null}
      {shownTemplates.map((template, index) => {
        const readOnly = templateIsReadOnly(template, userId);
        const ticked = selected.has(template.id);
        const pins = template.categories.slice(0, 5);
        const row = (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${template.name}, ${countWords(template.categories.length, "category", "categories")}`}
            accessibilityState={select ? { selected: ticked } : undefined}
            onPress={() => {
              if (select === "templates") return readOnly ? say(SHARED_NOT_SELECTABLE) : toggle(template.id);
              openScreen(template.id);
            }}
            onLongPress={select ? undefined : () => {
              haptics.light();
              openMenu({ kind: "template", template });
            }}
            delayLongPress={500}
            style={({ pressed }) => [styles.templateRow, index < shownTemplates.length - 1 && styles.rowRule, ticked && styles.selected, pressed && styles.pressed]}
          >
            <View style={styles.grow}>
              <View style={styles.nameLine}>
                <Text style={styles.templateName} numberOfLines={1}>{template.name}</Text>
                {readOnly ? <SharedBadge onPress={() => say(SHARED_BADGE_REASON)} /> : null}
              </View>
              <Text style={styles.meta} numberOfLines={1}>
                {countWords(template.categories.length, "category", "categories")}{template.description ? ` · ${template.description}` : ""}
              </Text>
              {pins.length > 0 ? (
                <View style={styles.pins}>
                  {pins.map((category) => <NodePin key={category.id} look={lookOf(category)} size={14} />)}
                  {template.categories.length > pins.length ? <Text style={styles.more}>+{template.categories.length - pins.length}</Text> : null}
                </View>
              ) : null}
            </View>
            {select === "templates" ? (
              readOnly ? null : <Checkbox checked={ticked} />
            ) : (
              <Pressable accessibilityRole="button" accessibilityLabel={`More for ${template.name}`}
                onPress={() => openMenu({ kind: "template", template })}
                style={({ pressed }) => [styles.moreButton, pressed && styles.pressed]}>
                <Ellipsis size={14} color={colors.inkMuted} strokeWidth={ICON_STROKE} />
              </Pressable>
            )}
          </Pressable>
        );
        return select ? <View key={template.id}>{row}</View> : <SwipeRow key={template.id} actions={templateSwipe(template)}>{row}</SwipeRow>;
      })}
    </ScrollView>
  );

  const detailReadOnly = openTemplate ? templateIsReadOnly(openTemplate, userId) : true;
  const scrollerRef = useRef<EdgeScroller | null>(null);
  const [edgeScroller] = useState<EdgeScroller>(() => ({
    bounds: () => scrollerRef.current?.bounds() ?? null,
    scrollBy: (dy) => scrollerRef.current?.scrollBy(dy) ?? 0,
  }));
  const shownCategories = openTemplate ? filterCategories(openTemplate.categories, detailSearch) : [];
  const detail = openTemplate ? (
    <TemplateCard
      key={openTemplate.id}
      template={openTemplate}
      readOnly={detailReadOnly}
      offline={offline}
      selectMode={select === "categories"}
      onSaveName={(name) => saveEdit({ kind: "template", id: openTemplate.id, name })}
      onSaveDescription={(description) => saveEdit({ kind: "template", id: openTemplate.id, description })}
      onShared={() => say(SHARED_BADGE_REASON)}
      onAdd={() => setDialog({ kind: "newCategory", template: openTemplate })}
      onSelect={() => { setSelect("categories"); setSelected(new Set()); }}
      onTemplateMenu={() => openMenu({ kind: "template", template: openTemplate })}
      refreshControl={refreshControl}
      scrollEnabled={!dragging}
      scrollerRef={scrollerRef}
    >
      {shownCategories.length === 0 ? (
        <Text style={styles.emptyCategories}>{emptyCategoriesText({ readOnly: detailReadOnly, searching: Boolean(detailSearch.trim()) })}</Text>
      ) : (
        <CategoryList
          categories={shownCategories}
          readOnly={detailReadOnly}
          canReorder={!detailSearch.trim() && select === null}
          selectMode={select === "categories"}
          selectedIds={selected}
          onToggle={toggle}
          onOpen={(category) => setLook({ templateId: openTemplate.id, categoryId: category.id })}
          onMenu={(category) => openMenu({ kind: "category", template: openTemplate, category })}
          swipeActions={(category) => categorySwipe(openTemplate, category)}
          onReorder={(ids) => void saveEdit({ kind: "order", templateId: openTemplate.id, ids }).then((result) => {
            if (!result.ok) say(result.reason, "danger");
          })}
          onDragging={setDragging}
          scroller={edgeScroller}
        />
      )}
    </TemplateCard>
  ) : null;

  const selectedIds = [...selected];
  type BarAction = { key: string; label: string; Icon: typeof Copy; run: () => void; danger?: boolean };
  const barActions: BarAction[] = select === "templates"
    ? [
        { key: "duplicate", label: "Duplicate", Icon: Copy, run: () => duplicateTemplateIds(selectedIds) },
        { key: "share", label: "Share", Icon: Share2, run: () => setDialog({
          kind: "share",
          items: (rows ?? []).filter((row) => selected.has(row.id)).map((row) => ({ kind: "template" as const, id: row.id, name: row.name })),
        }) },
        { key: "delete", label: "Delete", Icon: Trash2, danger: true, run: () => void confirmDeleteTemplates(selectedIds) },
      ]
    : [
        { key: "duplicate", label: "Duplicate", Icon: Copy, run: () => void run(() => duplicateCategories(userId, selectedIds), () => { setSelect(null); setSelected(new Set()); }) },
        ...(openTemplate && hasOtherOwnTemplate(openTemplate.id) ? [
          { key: "move", label: "Move", Icon: FolderInput, run: () => setDialog({ kind: "destination", mode: "move", ids: selectedIds, fromTemplateId: openTemplate.id }) },
          { key: "copy", label: "Copy", Icon: FolderOutput, run: () => setDialog({ kind: "destination", mode: "copy", ids: selectedIds, fromTemplateId: openTemplate.id }) },
        ] satisfies BarAction[] : []),
        { key: "delete", label: "Delete", Icon: Trash2, danger: true, run: () => void confirmDeleteCategories(selectedIds) },
      ];
  const barOff = selected.size === 0 || busy || offline;
  const bottomBar = select ? (
    <View style={styles.actionBar}>
      {barActions.map(({ key, label, Icon, run: act, danger }) => (
        <Pressable key={key} accessibilityRole="button" accessibilityLabel={label} disabled={barOff}
          onPress={act} style={({ pressed }) => [styles.barButton, pressed && styles.pressed, barOff && styles.dim]}>
          <Icon size={16} color={danger ? colors.dangerText : colors.ink} strokeWidth={ICON_STROKE} />
          <Text style={[styles.barText, danger && styles.dangerText]}>{label}</Text>
        </Pressable>
      ))}
    </View>
  ) : null;

  const count = rows ? templatesCountLabel({ shown: shownTemplates.length, total: rows.length, searching, atLimit }) : undefined;

  return (
    <View style={styles.screen}>
      <HomeHeader title="Templates" count={count} avatar={avatar} onAvatar={onAvatar}>
        {headerRowTwo}
      </HomeHeader>
      {banner}
      <View style={styles.stage}>
        <ListPanel>{list}</ListPanel>
        {openTemplate ? (
          <Animated.View {...edge.panHandlers} style={[styles.detailLayer, { transform: [{ translateX: push }] }]}>
            <ListPanel>{detail}</ListPanel>
          </Animated.View>
        ) : null}
      </View>
      {bottomBar}

      <ActionMenu
        visible={menuOpen}
        title={menu ? (menu.kind === "template" ? menu.template.name : menu.category.name) : ""}
        items={menu
          ? menu.kind === "template"
            ? templateMenuItems({ readOnly: templateIsReadOnly(menu.template, userId), atTemplateLimit: atLimit, offline })
            : categoryMenuItems({ hasOtherOwnTemplate: hasOtherOwnTemplate(menu.template.id), offline })
          : []}
        onPick={pickFromMenu}
        onClose={() => { afterMenu.current = null; setMenuOpen(false); }}
        onExited={() => {
          const next = afterMenu.current;
          afterMenu.current = null;
          setMenu(null);
          next?.();
        }}
      />

      <TemplateDialogs
        dialog={dialog}
        userId={userId}
        plan={accountPlan}
        email={email}
        ownTemplates={ownTemplates}
        onClose={() => setDialog(null)}
        onCreated={(id) => { setDialog(null); void refresh().then(() => openScreen(id)); }}
        onDone={(text, tone) => { setDialog(null); if (text) say(text, tone); void refresh(); }}
        saveEdit={saveEdit}
      />

      <NodeLookSheet
        category={lookCategory}
        readOnly={lookTemplate ? templateIsReadOnly(lookTemplate, userId) : true}
        onDismiss={() => setLook(null)}
        onCommit={(patch: LookPatch) => (lookCategory && lookTemplate
          ? saveEdit({ kind: "category", id: lookCategory.id, templateId: lookTemplate.id, patch })
          : Promise.resolve({ ok: true }))}
        onRename={(name) => (lookCategory && lookTemplate
          ? saveEdit({ kind: "category", id: lookCategory.id, templateId: lookTemplate.id, patch: { name } })
          : Promise.resolve({ ok: true }))}
        onPickIcon={() => (lookCategory ? pickIcon(lookCategory.id) : Promise.resolve(null))}
        onRemoveIcon={async () => {
          if (!lookCategory) return { ok: true };
          // Back to an inset pin, so its ring and fill can be picked and saved again.
          const siblings = (lookTemplate?.categories ?? []).filter((category) => category.id !== lookCategory.id);
          const patch = removeIconPatch(lookCategory, siblings);
          const result = await updateCategory(userId, lookCategory.id, patch);
          if (result.ok) await refresh();
          return result.ok ? { ok: true, saved: patch } : { ok: false, reason: result.reason };
        }}
      />
    </View>
  );
}

/** The open template: one card, divided (Survey layout B), then its Categories. */
function TemplateCard({
  template,
  readOnly,
  offline,
  selectMode,
  onSaveName,
  onSaveDescription,
  onShared,
  onAdd,
  onSelect,
  onTemplateMenu,
  refreshControl,
  scrollEnabled,
  scrollerRef,
  children,
}: {
  template: TemplateView;
  readOnly: boolean;
  offline: boolean;
  selectMode: boolean;
  onSaveName: (name: string) => Promise<Outcome>;
  onSaveDescription: (description: string) => Promise<Outcome>;
  onShared: () => void;
  onAdd: () => void;
  onSelect: () => void;
  onTemplateMenu: () => void;
  refreshControl: ReactElement<ComponentProps<typeof RefreshControl>>;
  scrollEnabled: boolean;
  /** Filled with this screen's scroll view, so a dragged row can scroll it at its edges. */
  scrollerRef: { current: EdgeScroller | null };
  children: ReactNode;
}) {
  const { colors, theme } = useTheme();
  const styles = useStyles();
  const reduceMotion = useReduceMotion();
  const [name, setName] = useState(template.name);
  const [description, setDescription] = useState(template.description ?? "");
  const [error, setError] = useState<string | null>(null);
  const editingName = useRef(false);
  const editingDescription = useRef(false);
  const scrollView = useRef<ComponentRef<typeof ScrollView> | null>(null);
  const scrollState = useRef({ offset: 0, viewport: 0, content: 0, top: 0 });
  useEffect(() => {
    scrollerRef.current = {
      bounds: () => {
        const { top, viewport } = scrollState.current;
        return viewport > 0 ? { top, bottom: top + viewport } : null;
      },
      scrollBy: (dy) => {
        const state = scrollState.current;
        const next = Math.max(0, Math.min(Math.max(0, state.content - state.viewport), state.offset + dy));
        const moved = next - state.offset;
        if (moved === 0) return 0;
        state.offset = next;
        scrollView.current?.scrollTo({ y: next, animated: false });
        return moved;
      },
    };
    return () => {
      scrollerRef.current = null;
    };
  }, [scrollerRef]);
  useLayoutGlide(error ?? "", reduceMotion, template.id);
  useEffect(() => {
    if (!editingName.current) setName(template.name);
    if (!editingDescription.current) setDescription(template.description ?? "");
  }, [template.name, template.description]);

  async function commitName() {
    if (!editingName.current) return;
    editingName.current = false;
    const next = name.trim();
    if (!next || next === template.name) {
      setName(template.name);
      if (!next) setError("Template name cannot be blank.");
      return;
    }
    const result = await onSaveName(next);
    if (!result.ok) {
      setError(result.reason);
      setName(template.name);
    }
  }

  async function commitDescription() {
    if (!editingDescription.current) return;
    editingDescription.current = false;
    if (description.trim() === (template.description ?? "")) return;
    const result = await onSaveDescription(description);
    if (!result.ok) {
      setError(result.reason);
      setDescription(template.description ?? "");
    }
  }

  const tooLong = nameTooLongHint(name, "Template name");
  return (
    <ScrollView
      ref={scrollView}
      keyboardShouldPersistTaps="handled"
      refreshControl={refreshControl}
      scrollEnabled={scrollEnabled}
      onScrollBeginDrag={shutSwipeRows}
      scrollEventThrottle={16}
      onScroll={(event) => { scrollState.current.offset = event.nativeEvent.contentOffset.y; }}
      onContentSizeChange={(_width, height) => { scrollState.current.content = height; }}
      onLayout={(event) => {
        scrollState.current.viewport = event.nativeEvent.layout.height;
        scrollView.current?.measureInWindow?.((_x, y) => { scrollState.current.top = y; });
      }}
    >
      <View style={styles.templateCard}>
        <View style={styles.nameLine}>
          <TextInput
            value={name}
            editable={!readOnly}
            onFocus={() => { editingName.current = true; setError(null); }}
            onChangeText={setName}
            onSubmitEditing={() => void commitName()}
            onBlur={() => void commitName()}
            returnKeyType="done"
            accessibilityLabel="Template name"
            keyboardAppearance={theme}
            style={styles.titleInput}
          />
          {readOnly ? <SharedBadge onPress={onShared} /> : null}
          <Pressable accessibilityRole="button" accessibilityLabel={`More for ${template.name}`} onPress={onTemplateMenu}
            style={({ pressed }) => [styles.moreButton, pressed && styles.pressed]}>
            <Ellipsis size={14} color={colors.inkMuted} strokeWidth={ICON_STROKE} />
          </Pressable>
        </View>
        {tooLong ? <Text style={styles.fieldError}>{tooLong}</Text> : null}
        {readOnly && !template.description ? null : (
          <TextInput
            value={description}
            editable={!readOnly}
            placeholder="Add a description"
            placeholderTextColor={colors.inkMuted}
            maxLength={MAX_TEMPLATE_DESCRIPTION_LENGTH}
            onFocus={() => { editingDescription.current = true; setError(null); }}
            onChangeText={setDescription}
            onSubmitEditing={() => void commitDescription()}
            onBlur={() => void commitDescription()}
            returnKeyType="done"
            submitBehavior="blurAndSubmit"
            accessibilityLabel="Template description"
            keyboardAppearance={theme}
            style={styles.descriptionInput}
          />
        )}
        {error ? <Text style={styles.fieldError} accessibilityLiveRegion="polite">{error}</Text> : null}
      </View>
      <View style={styles.sectionHead}>
        <Text style={styles.sectionLabel}>Categories · {template.categories.length}</Text>
        {readOnly || selectMode ? null : (
          <View style={styles.headActions}>
            {template.categories.length > 0 ? (
              <Pressable accessibilityRole="button" accessibilityLabel="Select categories" hitSlop={hitPad(28)} onPress={onSelect}
                style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}>
                <ListChecks size={14} color={colors.inkSoft} strokeWidth={ICON_STROKE} />
              </Pressable>
            ) : null}
            <Pressable accessibilityRole="button" accessibilityLabel="Add category" hitSlop={hitPad(28)} disabled={offline}
              onPress={onAdd} style={({ pressed }) => [styles.addButton, pressed && styles.pressed, offline && styles.dim]}>
              <Plus size={13} color={colors.inkSoft} strokeWidth={ICON_STROKE} />
              <Text style={styles.addText}>Add category</Text>
            </Pressable>
          </View>
        )}
      </View>
      {children}
    </ScrollView>
  );
}

/** Every small sheet of the tab: new template, rename, new Category, share, destination. */
function TemplateDialogs({
  dialog,
  userId,
  plan,
  email,
  ownTemplates,
  onClose,
  onCreated,
  onDone,
  saveEdit,
}: {
  dialog: Dialog | null;
  userId: string;
  plan: string;
  email: string | null;
  ownTemplates: TemplateView[];
  onClose: () => void;
  onCreated: (id: string) => void;
  onDone: (notice?: string, tone?: "quiet" | "danger") => void;
  saveEdit: (edit: QueuedTemplateEdit) => Promise<Outcome>;
}) {
  const { colors, theme, type } = useTheme();
  const styles = useStyles();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [destination, setDestination] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [shown, setShown] = useState<Dialog | null>(null);
  const textDialog = Boolean(dialog && dialog.kind !== "destination" && dialog.kind !== "acceptCategory");
  const nameRef = useFocusWhenOpen(textDialog);

  // A new dialog starts from its own values (React's "reset on prop change" pattern).
  if (dialog !== shown) {
    setShown(dialog);
    if (dialog) {
      setName(dialog.kind === "renameTemplate" ? dialog.template.name : dialog.kind === "renameCategory" ? dialog.category.name : "");
      setDescription("");
      setDestination(null);
      setError(null);
    }
  }

  const title = !dialog ? "" : dialog.kind === "newTemplate" ? "New template"
    : dialog.kind === "renameTemplate" ? "Rename template"
    : dialog.kind === "newCategory" ? `Add category to ${dialog.template.name}`
    : dialog.kind === "renameCategory" ? "Rename category"
    : dialog.kind === "share" ? (dialog.items.length === 1 ? `Share “${dialog.items[0]!.name}”` : `Share ${dialog.items.length} templates`)
    : dialog.kind === "destination" ? (dialog.mode === "move" ? "Move to template" : "Copy to template")
    : "Add to which template?";

  const choices = dialog?.kind === "destination" ? ownTemplates.filter((row) => row.id !== dialog.fromTemplateId)
    : dialog?.kind === "acceptCategory" ? ownTemplates : [];

  async function submit() {
    if (!dialog || saving) return;
    setSaving(true);
    setError(null);
    try {
      if (dialog.kind === "newTemplate") {
        const result = await createTemplate(userId, plan, name, description);
        return result.ok ? onCreated(result.id) : setError(result.reason);
      }
      if (dialog.kind === "renameTemplate") {
        const result = await saveEdit({ kind: "template", id: dialog.template.id, name });
        return result.ok ? onDone() : setError(result.reason);
      }
      if (dialog.kind === "renameCategory") {
        const result = await saveEdit({ kind: "category", id: dialog.category.id, templateId: dialog.template.id, patch: { name } });
        return result.ok ? onDone() : setError(result.reason);
      }
      if (dialog.kind === "newCategory") {
        const result = await addCategory(userId, dialog.template.id, name);
        return result.ok ? onDone() : setError(result.reason);
      }
      if (dialog.kind === "share") {
        // Every one is tried; one that fails doesn't stop the rest, and the
        // note says which went and which didn't.
        const outcomes: Array<{ name: string; reason: string | null }> = [];
        for (const item of dialog.items) {
          const result = await shareTemplateItem({ userId, userEmail: email, kind: item.kind, id: item.id, recipientEmail: name });
          outcomes.push({ name: item.name, reason: result.ok ? null : result.reason });
        }
        const text = shareOutcomeText(outcomes, name.trim().toLowerCase());
        return text.ok ? onDone(text.text, text.partial ? "danger" : "quiet") : setError(text.text);
      }
      if (!destination) return setError("Choose a destination template.");
      if (dialog.kind === "destination") {
        const result = await sendCategories(userId, dialog.mode, dialog.ids, destination);
        return result.ok ? onDone(dialog.mode === "move" ? "Moved." : "Copied.") : setError(result.reason);
      }
      const result = await acceptShare({ userId, userEmail: email, plan, shareId: dialog.share.id, destinationTemplateId: destination });
      return result.ok ? onDone(`Added “${dialog.share.title}”.`) : setError(result.reason);
    } finally {
      setSaving(false);
    }
  }

  const isShare = dialog?.kind === "share";
  const label = !dialog ? "" : dialog.kind === "newTemplate" ? "Create" : dialog.kind === "newCategory" ? "Add"
    : dialog.kind === "share" ? "Share" : dialog.kind === "destination" ? (dialog.mode === "move" ? "Move" : "Copy")
    : dialog.kind === "acceptCategory" ? "Accept" : "Save";
  const nameLabel = dialog?.kind === "newCategory" || dialog?.kind === "renameCategory" ? "Category name" : "Template name";
  const tooLong = textDialog && !isShare ? nameTooLongHint(name, nameLabel) : null;
  const blocked = saving || (isShare && !name.trim()) || (!textDialog && !destination);

  return (
    <SheetModal
      visible={dialog !== null}
      title={title}
      hideDone
      onClose={() => { if (!saving) onClose(); }}
      footer={<View style={styles.sheetActions}>
        <Button label="Cancel" kind="quiet" disabled={saving} onPress={onClose} />
        <Button label={saving ? "Saving…" : label} kind="primary" disabled={blocked} onPress={() => void submit()} />
      </View>}
    >
      {textDialog ? (
        <>
          <TextInput
            ref={nameRef}
            selectTextOnFocus={dialog?.kind === "renameTemplate" || dialog?.kind === "renameCategory"}
            accessibilityLabel={isShare ? "Email" : nameLabel}
            placeholder={isShare ? "name@example.com" : dialog?.kind === "newCategory" ? "Category name, such as Camera" : "e.g. Lighting plan"}
            placeholderTextColor={colors.inkMuted}
            value={name}
            onChangeText={(text) => { setName(text); setError(null); }}
            editable={!saving}
            keyboardType={isShare ? "email-address" : "default"}
            autoCapitalize={isShare ? "none" : "sentences"}
            autoCorrect={!isShare}
            returnKeyType={dialog?.kind === "newTemplate" ? "next" : "done"}
            onSubmitEditing={() => { if (dialog?.kind !== "newTemplate") void submit(); }}
            keyboardAppearance={theme}
            style={styles.nameInput}
          />
          {tooLong ? <Text style={styles.fieldError}>{tooLong}</Text> : null}
          {dialog?.kind === "newTemplate" ? (
            <>
              <TextInput
                accessibilityLabel="Description"
                placeholder="Description (optional)"
                placeholderTextColor={colors.inkMuted}
                value={description}
                maxLength={MAX_TEMPLATE_DESCRIPTION_LENGTH}
                onChangeText={setDescription}
                editable={!saving}
                multiline
                keyboardAppearance={theme}
                style={[styles.nameInput, styles.descriptionField]}
              />
              <Text style={type.meta}>Add its Categories next.</Text>
            </>
          ) : null}
        </>
      ) : (
        <View style={styles.choices}>
          {choices.length === 0 ? <Text style={type.meta}>Make another template first.</Text> : choices.map((row) => (
            <Pressable key={row.id} accessibilityRole="radio" accessibilityState={{ selected: destination === row.id }}
              onPress={() => { setDestination(row.id); setError(null); }}
              style={({ pressed }) => [styles.choice, destination === row.id && styles.selected, pressed && styles.pressed]}>
              <Text style={styles.choiceText} numberOfLines={1}>{row.name}</Text>
              <Text style={styles.meta}>{countWords(row.categories.length, "category", "categories")}</Text>
            </Pressable>
          ))}
        </View>
      )}
      {error ? <Text accessibilityLiveRegion="polite" style={styles.fieldError}>{error}</Text> : null}
    </SheetModal>
  );
}

const useStyles = makeStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.paperDeep },
  stage: { flex: 1 },
  detailLayer: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, backgroundColor: colors.paperDeep },
  banner: { marginHorizontal: LIST_PANEL.marginHorizontal + 2, marginTop: 6, fontFamily: fonts.medium, fontSize: 12, lineHeight: 16, color: colors.inkMuted },
  bannerDanger: { color: colors.dangerText },
  grow: { flex: 1, minWidth: 0 },
  // Survey's template row: 64px, name 13/700, an 11px meta line, a strip of 14px pins.
  templateRow: {
    minHeight: LIST_PANEL.rowMinHeight,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingLeft: 10,
    paddingRight: 4,
    paddingVertical: 10,
    backgroundColor: colors.paper,
  },
  rowRule: { borderBottomWidth: 1, borderColor: colors.rule },
  selected: { backgroundColor: colors.paperRaised2 },
  pressed: { backgroundColor: colors.pressed },
  dim: { opacity: 0.45 },
  nameLine: { flexDirection: "row", alignItems: "center", gap: 6 },
  templateName: { flexShrink: 1, fontFamily: fonts.bold, fontSize: LIST_PANEL.title, color: colors.ink },
  meta: { marginTop: 3, fontFamily: fonts.medium, fontSize: LIST_PANEL.meta, color: colors.inkMuted },
  pins: { flexDirection: "row", alignItems: "center", gap: 3, marginTop: 6 },
  more: { marginLeft: 2, fontFamily: fonts.semibold, fontSize: 12, color: colors.inkMuted },
  moreButton: { width: 44, height: 44, alignItems: "center", justifyContent: "center", borderRadius: 6 },
  badge: { height: 18, paddingHorizontal: 6, borderRadius: 9, borderWidth: 1, borderColor: colors.ruleStrong, justifyContent: "center" },
  badgeText: { fontFamily: fonts.semibold, fontSize: 11, color: colors.inkMuted },
  check: { width: 17, height: 17, marginRight: 12, borderRadius: 4, borderWidth: 1.4, borderColor: colors.edge, alignItems: "center", justifyContent: "center" },
  checked: { backgroundColor: colors.accent, borderColor: colors.accent },
  bar: { borderRadius: 4, backgroundColor: colors.paperRaised2 },
  dotSkeleton: { width: 14, height: 14, borderRadius: 7, backgroundColor: colors.paperRaised2 },
  back: { height: 28, flexDirection: "row", alignItems: "center", gap: 2, paddingHorizontal: 6, borderRadius: radius },
  backText: { fontFamily: fonts.semibold, fontSize: 13, color: colors.ink },
  iconButton: { width: 28, height: 28, alignItems: "center", justifyContent: "center", borderRadius: radius },
  selectBar: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  selectCount: { fontFamily: fonts.semibold, fontSize: 13, color: colors.ink },
  actionBar: {
    flexDirection: "row",
    justifyContent: "space-around",
    borderTopWidth: 1,
    borderColor: colors.rule,
    backgroundColor: colors.paper,
    paddingVertical: 4,
  },
  barButton: { minWidth: 64, minHeight: 48, alignItems: "center", justifyContent: "center", gap: 3, borderRadius: radius },
  barText: { fontFamily: fonts.semibold, fontSize: 11, color: colors.ink },
  dangerText: { color: colors.dangerText },
  shares: { paddingHorizontal: 10, paddingTop: 10, paddingBottom: 4, gap: 6, borderBottomWidth: 1, borderColor: colors.rule },
  shareRow: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 44 },
  shareTitle: { fontFamily: fonts.medium, fontSize: 13, color: colors.ink },
  shareMeta: { fontFamily: fonts.semibold, fontSize: 12, color: colors.inkMuted },
  sectionLabel: { fontFamily: fonts.semibold, fontSize: 11, color: colors.inkMuted },
  templateCard: { paddingLeft: 10, paddingRight: 4, paddingVertical: 8, gap: 2, borderBottomWidth: 1, borderColor: colors.rule },
  titleInput: { flex: 1, minWidth: 0, paddingVertical: 4, fontFamily: fonts.bold, fontSize: 16, color: colors.ink },
  descriptionInput: { paddingVertical: 2, fontFamily: fonts.regular, fontSize: 13, color: colors.inkSoft },
  sectionHead: {
    minHeight: 44,
    paddingLeft: 10,
    paddingRight: 4,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderBottomWidth: 1,
    borderColor: colors.rule,
  },
  headActions: { flexDirection: "row", alignItems: "center", gap: 6 },
  addButton: { height: 28, flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 8, borderRadius: radius },
  addText: { fontFamily: fonts.semibold, fontSize: 12, color: colors.inkSoft },
  emptyCategories: {
    margin: 10,
    minHeight: 56,
    paddingHorizontal: 12,
    paddingVertical: 18,
    textAlign: "center",
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: colors.rule,
    borderRadius: 7,
    fontFamily: fonts.medium,
    fontSize: 12,
    color: colors.inkMuted,
  },
  nameInput: {
    minHeight: 44,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: colors.edge,
    borderRadius: radius,
    backgroundColor: colors.paperDeep,
    fontFamily: fonts.regular,
    fontSize: 16,
    color: colors.ink,
  },
  descriptionField: { minHeight: 72, paddingTop: 10, textAlignVertical: "top" },
  fieldError: { fontFamily: fonts.regular, fontSize: 13, color: colors.dangerText },
  sheetActions: { flex: 1, flexDirection: "row", justifyContent: "flex-end", gap: 8 },
  choices: { marginHorizontal: -SHEET.inset },
  choice: { minHeight: SHEET.row, paddingHorizontal: SHEET.inset, paddingVertical: 8, justifyContent: "center" },
  choiceText: { fontFamily: fonts.medium, fontSize: 13, color: colors.ink },
}));
