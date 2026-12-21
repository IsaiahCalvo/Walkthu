import { SurveyIcon, type SurveyIconName } from "@/components/SurveyIcon";
import { haptics } from "@/lib/haptics";
import { PlanDrawer } from "./PlanDrawer";
import { PinnedTools, preset, usePins, type Pin } from "./PinnedTools";
import { DrawingPalette, EraserStrip, PaintStrip, PINNED_BAR_HEIGHT } from "./DrawingPalette";
import { paintFor, type ToolPaint, type ToolPaints } from "./toolPaint";
import { validVertices } from "./vertexPath";
import { HubMedia } from "./HubMedia";
import { PlanBookmarks } from "./PlanBookmarks";
import { RecordingPanel } from "./RecordingPanel";
import { PdfPageSearch, type SearchMemory } from "./PdfPageSearch";
import { SavedPdfPage } from "./SavedPdfPage";
import { PdfSheetEditor } from "./PdfSheetEditor";
import { MarkComments } from "./MarkComments";
import type { CommentTarget } from "./pdfDocument";
import { WebToolsActions } from "./WebToolsActions";
import { ShareExportActions } from "../dashboard/ShareExportActions";
import { PdfPlanPreview } from "./PdfPlanPreview";
import { pickPlan, uploadPlan, type SelectedPlan } from "./planUpload";
import { afterExit } from "./modalExit";
import { paintChange, repaintedStroke, selectionPaint } from "./selectionPaint";
import { usePlanMarks } from "./usePlanMarks";
import { supabase } from "@/lib/supabase";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { displayPages, readOrder, type FloorLayout } from "@/lib/planLayout";
import { MAX_MARK_POINTS, type DrawTool, type EraserMode, type EraserRadius, type MarkPoint, type MarkStroke, type PlanMark } from "./marks";
import { MeasurePageSize } from "./MeasurePageSize";
import { measurePage, calibratedScale, savedPageScale, measurementStroke, measurementLabel, type PaperSize, type MeasureKind, type PageScale } from "./pageMeasure";
import { useBatchSelection } from "./BatchSelection";
import { MarkTextSheet } from "./MarkTextSheet";
import { MarkList } from "./MarkList";
import { sameStroke } from "./markSelection";
import { saveStatus } from "./captureSyncStatus";
import { launchImageLibraryAsync } from "expo-image-picker";
import { manipulateAsync, SaveFormat } from "expo-image-manipulator";
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentRef } from "react";
import {
  AppState,
  Keyboard,
  PermissionsAndroid,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from "react-native";
import { AudioModule, setAudioModeAsync } from "expo-audio";
import * as Clipboard from "expo-clipboard";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import {
  BringToFront,
  Camera,
  ChevronRight,
  Images,
  ClipboardPaste,
  Copy,
  MessageSquare,
  RotateCw,
  SendToBack,
  StickyNote,
  Trash2,
} from "lucide-react-native";
import { batchEligible } from "./markBatch";
import { Button, IconButton, SectionLabel, Sheet, useFocusWhenOpen } from "@/components/ui";
import { toast } from "@/components/toastStore";
import { confirm } from "@/components/dialogStore";
import { railGroupGlideConfig, useLayoutGlide, useReduceMotion } from "@/lib/motion";
import { fonts, radii, radius } from "@/theme";
import { ICON_STROKE, SHEET, VIEWER, avatarInitials, pagePillParts, viewerToastChrome } from "@/phoneLayout";
import { makeStyles, useTheme } from "@/appearance";
import type { Session } from "@supabase/supabase-js";
import {
  buildAudioRange,
  captureWindowForTimestamp,
  levelFromDbfs,
  levelProfileFromSamples,
  nextDefaultNodeTitle,
} from "@walkthrough/shared";
import { createUuid } from "@/lib/ids";
import type {
  LocalWalkthrough,
  LocalNode,
  LocalNodeType,
  LocalNote,
  LocalMediaAsset,
} from "@/storage/localDatabase";
import {
  countPendingUploads,
  createAudioRange,
  createMediaAsset,
  createNode,
  createNote,
  deleteNode,
  deleteNote,
  getLocalAudioRecording,
  listMediaAssets,
  listNodeTypes,
  listNodes,
  listNotes,
  updateNode,
  updateNote,
  cacheFirstFloor,
  applyAnnotationMutation,
  restoreDeletedNode,
} from "@/storage/localDatabase";
import {
  copyIntoWalkthroughMedia,
  ensureWalkthroughFolders,
  writeWalkthroughManifest,
} from "@/storage/walkthroughFiles";
import { refreshWalkthroughNodes, refreshWalkthroughPhotos, syncOutbox } from "@/sync/syncQueue";
import {
  keepRecordingTrace,
  mobileDeviceLabel,
  mobileRecordingDeviceId,
} from "@/sync/recordingTraces";
import { isMobileFeatureOn } from "@/lib/releaseChannel";
import { planIsPhoto, planPageCount, savePlanPagesForOffline } from "@/lib/planImage";
import { capturePage, NodeEditConflict, nodeFieldWriter, noteSwitch, pageFieldTarget } from "./captureEditing";
import { TrackerCard } from "@/features/tracker/TrackerCard";
import { CameraCapture } from "./CameraCapture";
import { CategoryChips, DEFAULT_NODE_RING, nodeTypeLook } from "./CategoryChips";
import { NodePin } from "../templates/NodePin";
import { useIconUrls } from "../templates/useIconUrls";
import type { PaperGuide } from "./PlanPaper";
import { PlanView, type PlanColumn, type PlanZoomControls } from "./PlanView";
import { ENGINE_ADDS_KEPT, EnginePlanView, type EngineMarkAdd } from "./EnginePlanView";
import { bridgePaperOf, bridgeStylesOf, bridgeToolOf, engineCommentTarget, engineCountStep, saveEngineMarks } from "./phonePlanData";
import { counterStroke, engineCounterNumber, type HeldCount } from "./counterMark";
import { PageCard } from "./PageCard";
import { measureAnchor, MenuHeading, MenuRow, MenuRule, Popover, type PopoverAnchor } from "./PlanPopover";
import { ViewCard, viewCardWidth, type FitChoice } from "./ViewCard";
import { photoPlanKnown, usePageLook } from "./pageLook";
import { marksHiddenBottom } from "./viewCardLayout";
import { MarksHiddenChip } from "./MarksHiddenChip";
import { ToolSettingsSheet, type ToolSheetPanel } from "./ToolSettingsSheet";
import { FadeSwap } from "./PlanControls";
import { PageGlide } from "./PageGlide";
import { setToastChrome } from "@/components/toastChrome";
import { Segmented } from "./Segmented";
import { MediaStrip } from "./MediaStrip";
import { nodeCategoryCounts, nodeListRows, nodePlaceLine, nodeSpot, nodesOnPage, type CategoryFilter } from "./nodeList";
import {
  activeAudioCapture,
  type StopAndKeepResult,
} from "./activeAudioCapture";
import { MAX_NOTE_LENGTH, noteHasFormatting, notePreview, noteShownText } from "@/lib/noteText";
import { audioSyncMessage } from "./audioSyncMessage";
import { masterAudioCaptureFailureCopy } from "./masterAudioCapture";
import { runBack, type BackLayer } from "./backLayers";
import { useScreenBack } from "@/lib/backStack";
import { dockHeight } from "./sheetMotion";
import { canLeaveForTouch } from "./pageColumn";

function chooseBackgroundRecording(): Promise<boolean> {
  // A choice, not a loss: the action is the plain (not red) button.
  return confirm({
    title: "Allow background recording?",
    message: "Background recording needs notification access. You can keep Walkthrough open instead.",
    cancelLabel: "Keep app open",
    confirmLabel: "Allow background",
  });
}

// Several devices can record one walk (flag multi-device-recording).
// The phone notes how loud the voice is each second, so the clearest device
// can be picked for each stretch with no audio work in the cloud.
const MULTI_DEVICE_RECORDING = isMobileFeatureOn("multi-device-recording");
/** Category discs shown on the rail before "All" (Survey fits what the rail holds). */
const RAIL_CATEGORIES = 6;

export function CaptureScreen({
  session,
  walkthrough,
  onClose,
}: {
  session: Session;
  walkthrough: LocalWalkthrough;
  onClose: () => void;
}) {
  const { colors, theme } = useTheme();
  const styles = useStyles();
  const { width: screenWidth, height: screenHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  // Plan sheets stand on the dock (Survey), so the record pill and tools stay in view.
  const sheetDock = dockHeight(insets.bottom);
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);
  const [captureSnapshot, setCaptureSnapshot] = useState(() =>
    activeAudioCapture.getSnapshot(),
  );
  useEffect(
    () =>
      activeAudioCapture.subscribe(() => {
        setCaptureSnapshot(activeAudioCapture.getSnapshot());
      }),
    [],
  );
  const activeRecording =
    captureSnapshot.active &&
    captureSnapshot.active.walkthroughId === walkthrough.id &&
    captureSnapshot.active.ownerId === session.user.id
      ? captureSnapshot.active
      : null;
  const startedAt = activeRecording?.startedAtMs ?? null;
  const [elapsedMs, setElapsedMs] = useState(() =>
    startedAt !== null ? Math.max(0, Date.now() - startedAt) : 0,
  );
  const [nodes, setNodes] = useState<LocalNode[]>([]);
  const latestNotes = useRef<LocalNote[]>([]);
  const savingMedia = useRef(false);
  const latestNodes = useRef<LocalNode[]>([]);
  const openedNode = useRef<LocalNode | null>(null);
  const [nodeTypes, setNodeTypes] = useState<LocalNodeType[]>([]);
  const [newNodeTypeId, setNewNodeTypeId] = useState<string | null>(null);
  const [notes, setNotes] = useState<LocalNote[]>([]);
  const [media, setMedia] = useState<LocalMediaAsset[]>([]);
  const [pickedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [notesNodeId, setNotesNodeId] = useState<string | null>(null);
  const [cameraNodeId, setCameraNodeId] = useState<string | null>(null);
  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(null);
  const [nodeTitle, setNodeTitle] = useState("");
  const [nodeLocation, setNodeLocation] = useState("");
  const suiteOn = isMobileFeatureOn("suite");
  const trackerOn = isMobileFeatureOn("you-are-here");
  const tabs = ["Pages", "Search", "Bookmarks", "Annotations", "Notes", "Media", "Audio", "Summary"] as const;
  const tabIcon: Record<typeof tabs[number], SurveyIconName> = {
    Pages: "pages", Search: "search", Bookmarks: "bookmarks", Annotations: "annotations", Notes: "notes", Media: "media", Audio: "audio", Summary: "summary",
  };
  const searchMemory = useRef<SearchMemory | null>(null);
  const [tab, setTab] = useState<typeof tabs[number]>("Pages");
  const zoomControls = useRef<PlanZoomControls | null>(null);
  const [paper, setPaper] = useState<PaperGuide>("Plain");
  const [zoomPercent, setZoomPercent] = useState<number | null>(null);
  // How far out the plan zooms (the column: its whole tallest page, under fit width's 100%).
  const [zoomMin, setZoomMin] = useState(100);
  const [fit, setFit] = useState<FitChoice | null>("page");
  // Survey's View card "Hide marks": the plan without its drawn marks.
  const [hideMarks, setHideMarks] = useState(false);
  // Survey's Dark pages and Thin PDF lines, saved on this phone as on the web.
  const pageLook = usePageLook();
  const darkPagesOn = isMobileFeatureOn("dark-pages");
  const thinLinesOn = isMobileFeatureOn("suite-match");
  // A picture plan (not a PDF) is shown as it is, as on the web. Read per
  // floor: until this floor's answer is in (or when it can't be read), the
  // plan counts as not known and neither page look is drawn (photoPlanKnown).
  const [photoLookup, setPhotoLookup] = useState<{ floorId: string; photo: boolean | null } | null>(null);
  // Survey's popovers: More at the rail foot, the View card under the page
  // pill, and the save status on your picture. One is open at a time.
  const [popover, setPopover] = useState<{ kind: "more" | "view" | "status"; anchor: PopoverAnchor } | null>(null);
  const moreButton = useRef<ComponentRef<typeof View>>(null);
  const viewButton = useRef<ComponentRef<typeof View>>(null);
  const statusButton = useRef<ComponentRef<typeof View>>(null);
  function openPopover(kind: "more" | "view" | "status", ref: typeof moreButton) {
    // The last menu is still leaving (its row action, such as Upload, waits
    // for it): opening now would show a Modal mid-dismissal on iOS and drop
    // that action. The press is ignored; the menu opens on the next one.
    if (popoverExit.waiting()) return;
    if (kind === "view") {
      setZoomPercent(zoomControls.current?.percent() ?? null);
      setZoomMin(zoomControls.current?.minPercent?.() ?? 100);
      if (zoomControls.current?.fit) { const controls = zoomControls.current; setFit(current => controls.fit(current)); }
    }
    popoverExit.drop();
    measureAnchor(ref, anchor => setPopover({ kind, anchor }));
  }
  const closePopover = () => {
    if (popover) popoverExit.closing();
    setPopover(null);
  };
  // A row that opens a sheet, a native Modal, a picker or a dialog runs only
  // once the popover's own Modal is gone (modalExit.ts): iOS will not present
  // one Modal while another is still dismissing.
  const [popoverExit] = useState(afterExit);
  const railIcons = useIconUrls(nodeTypes.map(nodeType => nodeType.icon_storage_path));
  function closePopoverThen(action: () => void) {
    popoverExit.hold(action);
    setPopover(null);
  }
  // A tap on the number swaps it for a page field (Survey's inline page jump).
  const [pageField, setPageField] = useState<string | null>(null);
  // Return and the blur that follows it arrive together; the first commits.
  const pageFieldOpen = useRef(false);
  function openPageField() {
    pageFieldOpen.current = true;
    setPageField(String(viewPosition + 1));
  }
  function commitPageField(text: string) {
    if (!pageFieldOpen.current) return;
    pageFieldOpen.current = false;
    setPageField(null);
    const target = pageFieldTarget(text, pageCount, viewPosition);
    if (target !== null) goToPage(pages[target]!.pageIndex);
  }
  // "Annotate with": a finger draws, or only a stylus draws and a finger pans.
  const [drawMode, setDrawMode] = useState<"touch" | "pen">("touch");
  const drawModeKey = `walkthru.drawMode.${session.user.id}`;
  useEffect(() => {
    void (async () => {
      try { if (await AsyncStorage.getItem(drawModeKey) === "pen" && mountedRef.current) setDrawMode("pen"); }
      catch { /* An unreadable setting keeps Pencil or Touch. */ }
    })();
  }, [drawModeKey]);
  function chooseDrawMode(mode: "touch" | "pen") {
    setDrawMode(mode);
    void (async () => { try { await AsyncStorage.setItem(drawModeKey, mode); } catch { /* The choice still holds for this visit. */ } })();
  }
  // The tool settings sheet behind the strip's "…", and the colour sheet
  // inside it. `entry` is where it opened, so Done on the colour goes back there.
  // The "<Tool>" settings sheet: for the armed tool, or (Survey) for the picked mark.
  const [toolSheet, setToolSheet] = useState<{ panel: ToolSheetPanel; entry: ToolSheetPanel; target?: "selection" } | null>(null);
  const [pickedPage, setPickedPage] = useState<number | null>(null);
  const [pictureCount, setPictureCount] = useState(0);
  const [planRevision, setPlanRevision] = useState(0);
  const [planCoverage, setPlanCoverage] = useState<{ cached: number; total: number } | null>(null);
  const [pendingUploads, setPendingUploads] = useState<number | null>(null);
  const [floorId, setFloorId] = useState(walkthrough.default_floor_id);
  const [layout, setLayout] = useState<FloorLayout>({ floors: [], order: [] });
  const floors = layout.floors;
  const hasOtherFloor = floors.some(floor => floor.id !== floorId);
  const layoutRequest = useRef(0);
  const pages = useMemo(() => displayPages(layout, floorId, pictureCount, nodes), [layout, floorId, pictureCount, nodes]);
  const positions = useMemo(() => new Map(pages.map((entry, index) => [entry.pageIndex, index])), [pages]);
  const visibleNodes = useMemo(() => nodes.filter(node => positions.has(node.page_index)), [nodes, positions]);
  const position = pickedPage === null ? 0 : positions.get(pickedPage) ?? 0;
  const activePage = pages[position];
  const pageIndex = activePage?.pageIndex ?? 0;
  const pageCount = pages.length;
  // Survey's phone pages scroll in one column (PlanView `column`): the header
  // counts the page with the largest share on screen (`viewPage`), while the
  // page in use (`pickedPage`: live marks, Nodes, selection) follows it when
  // nothing is held, or moves to a page a touch begins on.
  const [viewPage, setViewPage] = useState<number | null>(null);
  const viewPosition = viewPage === null ? position : positions.get(viewPage) ?? position;
  const [pageJump, setPageJump] = useState<PlanColumn["jump"]>(null);
  const followedPage = useRef<number | null>(null);
  const centerWidth = screenWidth - insets.left - insets.right - 176;
  // Survey grows the pill with the page count, max(90, 60 + digits x 16), so
  // its words stay at 11pt instead of shrinking.
  const pillWidth = Math.min(Math.max(68, centerWidth - 64), Math.max(VIEWER.pagePillWidth, 60 + String(pageCount).length * 16));
  const arrowWidth = Math.max(28, Math.min(44, (centerWidth - pillWidth) / 2));
  const [thread, setThread] = useState<CommentTarget | null>(null);
  const lastThread = useRef<CommentTarget | null>(null);
  if (thread) lastThread.current = thread;
  const [previews, setPreviews] = useState<Record<string, string>>({});
  const [uploading, setUploading] = useState(false);
  const [readText, setReadText] = useState(false);
  const [pdfPlan, setPdfPlan] = useState<SelectedPlan | null>(null);
  // KAL-953 step 2 (Nightly "phone-plan-engine"): the plan on Survey's page
  // engine in a WebView. A floor it can't show here goes back to PlanView
  // for the rest of the visit (engineOff names why).
  const phonePlanEngine = isMobileFeatureOn("phone-plan-engine");
  const [engineOff, setEngineOff] = useState<string | null>(null);
  const [engineHistory, setEngineHistory] = useState({ canUndo: false, canRedo: false });
  const [engineHistoryAsk, setEngineHistoryAsk] = useState<{ direction: "undo" | "redo"; key: number } | null>(null);
  // The engine plan's mark pick from the Annotations list, and Measure's Page scale.
  const [engineMarkFocus, setEngineMarkFocus] = useState<{ annotationId: string; key: number } | null>(null);
  const [engineScaleAsk, setEngineScaleAsk] = useState<{ key: number } | null>(null);
  const [engineLassoAsk, setEngineLassoAsk] = useState<{ key: number } | null>(null);
  // The one mark picked on the engine page (its strip is that mark's), and its look's change for the page to save.
  const [enginePickId, setEnginePickId] = useState<string | null>(null);
  const [engineRestyle, setEngineRestyle] = useState<{ annotationId: string; stroke: unknown; key: number } | null>(null);
  const uploadLock = useRef(false);
  const pendingPreview = useRef<SelectedPlan | null>(null);
  const [callout, setCallout] = useState("");
  const pinStore = usePins(session.user.id);
  const [paints, setPaints] = useState<ToolPaints>({});
  // The Measure strip's line (Survey's: colours, width, line style), one for every measure kind.
  const [measurePaint, setMeasurePaint] = useState<ToolPaint>(() => paintFor("line", {}));
  const annotations = usePlanMarks(session.user.id, walkthrough.id, floorId, pageIndex, (error) => {
    setSyncMessage(error instanceof Error ? error.message : "Couldn’t save the mark.");
  }, walkthrough.owner_id, paints);

  function finishUpload() {
    pendingPreview.current = null;
    uploadLock.current = false;
    setUploading(false);
    setPdfPlan(null);
  }

  async function loadFloors() {
    const request = ++layoutRequest.current;
    const key = `walkthrough.pages.${session.user.id}.${walkthrough.id}`;
    let cached: FloorLayout | undefined;
    try {
      const value = JSON.parse(await AsyncStorage.getItem(key) ?? "null");
      if (Array.isArray(value?.floors) && value.floors.every((row: { id: unknown; name: unknown }) =>
        typeof row?.id === "string" && typeof row.name === "string")) {
        cached = { floors: value.floors, order: readOrder(value.order) };
        if (request === layoutRequest.current && mountedRef.current) setLayout(cached);
      }
    } catch { /* An unreadable cache must not prevent the next refresh. */ }
    const [plans, order] = await Promise.allSettled([
      supabase.from("floors").select("id,name,active_asset_id")
        .eq("walkthrough_id", walkthrough.id).is("deleted_at", null).order("level_index").order("id"),
      supabase.from("walkthroughs").select("page_order").eq("id", walkthrough.id).maybeSingle(),
    ]);
    if (request !== layoutRequest.current || !mountedRef.current || plans.status !== "fulfilled" || plans.value.error) return;
    const raw = order.status === "fulfilled" && !order.value.error && order.value.data
      ? order.value.data.page_order : undefined;
    const floors = plans.value.data ?? [];
    setLayout({ floors, order: raw === undefined ? cached?.order ?? [] : readOrder(raw) });
    if (raw !== undefined) void AsyncStorage.setItem(key, JSON.stringify({ floors, order: raw })).catch(() => {});

  }

  async function completePlanUpload(plan: SelectedPlan, preview?: string) {
    try {
      await syncOutbox(session.user.id, { afterWrite: true });
      const id = await uploadPlan(walkthrough.id, session.user.id, plan, preview);
      await cacheFirstFloor(walkthrough.id, session.user.id, id);
      switchFloor(id);
      void loadFloors();
      setPlanRevision((revision) => revision + 1);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn’t upload the floor plan.");
    } finally {
      finishUpload();
    }
  }

  async function startPlanUpload() {
    if (uploadLock.current) return;
    uploadLock.current = true;
    setUploading(true);
    setSheet(null);
    try {
      const plan = await pickPlan();
      if (!plan) return finishUpload();
      if (plan.mediaType === "application/pdf") {
        pendingPreview.current = plan;
        setPdfPlan(plan);
      } else {
        await completePlanUpload(plan);
      }
    } catch (error) {
      finishUpload();
      toast.error(error instanceof Error ? error.message : "Couldn’t open the floor plan.");
    }
  }
  useEffect(() => {
    if (!floorId) return;
    let live = true;
    void planIsPhoto(floorId).then(
      photo => { if (live) setPhotoLookup({ floorId, photo }); },
      () => { if (live) setPhotoLookup({ floorId, photo: null }); });
    void planPageCount(floorId).then((count) => {
      if (live) setPictureCount(count);
      // Bring the other pages down now, so they are here when the signal is gone.
      void savePlanPagesForOffline(floorId).then((coverage) => {
        if (live) setPlanCoverage(coverage);
      });
    });
    return () => {
      live = false;
    };
  }, [floorId, planRevision]);
  const [noteText, setNoteText] = useState("");
  const [originalNote, setOriginalNote] = useState("");
  // A web note with formatting: shown, not edited, so a save never flattens it.
  const formattedNote = selectedNoteId !== null && noteHasFormatting(originalNote);
  const noteRevision = useRef(0);
  const nodeWrite = useRef<ReturnType<typeof nodeFieldWriter> | null>(null);
  const [closingNode, setClosingNode] = useState(false);
  const leavingNode = useRef(false);
  const noteWriteInFlight = useRef(false);
  const [savingNote, setSavingNote] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  // Add media's two sources, as a sheet of rows (was the system's action sheet).
  const [mediaChooser, setMediaChooser] = useState(false);
  // One discard question at a time, however many taps ask for it.
  const askingDiscard = useRef(false);
  const [pullFailures, setPullFailures] = useState<string[]>([]);
  const syncing = useRef(false);
  const [syncBusy, setSyncBusy] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [lastMove, setLastMove] = useState<{ nodeId: string; tag: string; xPct: number; yPct: number; at: number } | null>(null);

  useEffect(() => {
    if (!lastMove) return;
    const timer = setTimeout(() => setLastMove(null), 6000);
    return () => clearTimeout(timer);
  }, [lastMove]);
  const recordingNotice = activeRecording?.notice ?? null;
  const [lastRecordingId, setLastRecordingId] = useState<string | null>(null);
  const startingRecording = captureSnapshot.starting;
  // A quick double tap on Stop must not keep the take twice (#602).
  const stoppingRecording = captureSnapshot.stopping;
  const [tool, setTool] = useState<"pan" | "select" | "node" | "counter" | "measure" | DrawTool>("pan");
  // Survey's Measure row opens on Length (KAL-959); with no scale yet the native
  // path still falls back to Page scale through `mode` below.
  const [measureKind, setMeasureKind] = useState<MeasureKind>("Length");
  const [scaleByPage, setScaleByPage] = useState<Record<string, PageScale>>({});
  const [aspect, setAspect] = useState(0);
  const [distance, setDistance] = useState("");
  const [unit, setUnit] = useState<PageScale["unit"]>("ft");
  const [calibrating, setCalibrating] = useState(false);
  const measuring = tool === "measure";
  const counting = tool === "counter";
  const [drawTray, setDrawTray] = useState(false);
  const [eraserRadius, setEraserRadius] = useState<EraserRadius>(10);
  const [eraserMode, setEraserMode] = useState<EraserMode>("entire");

  const [sheet, setSheet] = useState<"pins" | "node" | "notes" | "category" | "nodes" | "pages" | "share" | "webTools" | "mark" | "pdf" | null>(null);
  type MarkPick = { scope: string; mark: PlanMark };
  // The mark selected in place (Survey's selection): handles at once, a small
  // quick bar, and the full mark menu from More, a long press or a double tap.
  const [pickedMark, setPickedMark] = useState<MarkPick | null>(null);
  // After our own write the mark has a new version: the selection follows it.
  const followSelection = useRef<string | null>(null);
  const [rotating, setRotating] = useState(false);
  const lastMarkTap = useRef<{ id: string; at: number } | null>(null);
  // A floor can replace its PDF without changing its page numbers.
  const currentFloor = floors.find(floor => floor.id === floorId);
  const markScope = JSON.stringify([session.user.id, currentFloor?.active_asset_id,
    activePage?.sourcePageIndex, activePage?.rotation, activePage?.blank]);
  function liveMark(pick: MarkPick | null) {
    if (!pick || pick.scope !== markScope || !activePage || (tool !== "select" && tool !== "pan")) return null;
    const picked = pick.mark;
    if (picked.walkthrough_id !== walkthrough.id || picked.floor_id !== floorId || picked.page_index !== pageIndex) return null;
    return annotations.visible.find(mark => mark.id === picked.id && mark.version === picked.version &&
      mark.walkthrough_id === walkthrough.id && mark.floor_id === floorId && mark.page_index === pageIndex &&
      !mark.deleted_at && mark.kind === picked.kind && sameStroke(mark.stroke, picked.stroke)) ?? null;
  }
  const pdfScope = JSON.stringify([session.user.id, walkthrough.id, floorId, currentFloor?.active_asset_id, planRevision]);
  function showPreview(index: number, uri?: string) {
    const key = pdfScope + ":" + index;
    setPreviews(previous => {
      if (previous[key] === uri) return previous;
      const recent = Object.entries(previous).filter(([id]) => id !== key && id.startsWith(pdfScope)).slice(-5);
      return uri ? { ...Object.fromEntries(recent), [key]: uri } : Object.fromEntries(recent);
    });
  }
  const pdfPages = useMemo(() => pages.filter(page => !page.blank), [pages]);
  const pdfStart = pdfPages.findIndex(page => page.pageIndex === pageIndex);
  const pickedLive = liveMark(pickedMark);
  const selectedMark = sheet === "mark" ? pickedLive : null;
  // Zoom lives in the View card, a popover, so the sheet stays closed. Keep the
  // same mark object while it is open: PlanView uses that identity to keep the
  // unsaved drag preview.
  const selection = pickedLive && sheet === null ? pickedMark : null;
  const adjusting = selection && annotations.canUpdate(selection.mark) ? selection : null;
  // Page arrows still work on an untouched selection. Once a drag changes
  // it, protect that exact preview until Done or Cancel, including on retry.
  const [changedAdjustment, setChangedAdjustment] = useState<MarkPick | null>(null);
  const dirtyAdjustment = Boolean(adjusting && changedAdjustment === adjusting);
  // One write for the selected mark, from a drag on the plan or the strip.
  async function saveSelected(stroke: MarkStroke) {
    if (!adjusting || activeAdjustment.current !== adjusting) throw new Error("Select the markup again.");
    followSelection.current = adjusting.mark.id;
    setRotating(false);
    try {
      await annotations.update(adjusting.mark, stroke);
    } catch (error) {
      followSelection.current = null;
      throw error;
    }
  }
  // Survey: with a mark selected, the strip is that mark's (review 2, item 7).
  const markPaint = adjusting && !adjusting.mark.stroke.locked && annotations.canEdit(adjusting.mark) && !rotating
    ? selectionPaint(adjusting.mark) : null;
  // While our own write lands, the picked mark is for a moment an older
  // version: the settings sheet keeps showing the newest one rather than
  // closing and sliding up again after every change.
  const followed = !pickedLive && pickedMark && followSelection.current === pickedMark.mark.id
    ? annotations.visible.find(mark => mark.id === pickedMark.mark.id && !mark.deleted_at && mark.version >= pickedMark.mark.version) ?? null
    : null;
  const sheetPaint = markPaint ?? (followed && annotations.canEdit(followed) && !followed.stroke.locked ? selectionPaint(followed) : null);
  // Each strip or sheet change is applied to the newest version of the mark
  // inside the write queue, so a second change while the first still saves
  // neither fails nor undoes it, and a change while the sheet follows our own
  // write (adjusting is null for a moment) is not dropped.
  const paintWrites = useRef(0);
  function paintSelected(paint: ToolPaint) {
    const target = adjusting?.mark ?? followed;
    const shown = sheetPaint?.paint ?? (target ? selectionPaint(target)?.paint : undefined);
    if (!target || !shown) return;
    const change = paintChange(shown, paint);
    if (!Object.keys(change).length) return;
    followSelection.current = target.id;
    setRotating(false);
    paintWrites.current += 1;
    void annotations.updateLatest(target, row => repaintedStroke(row, change))
      .catch(() => {
        if (paintWrites.current === 1) followSelection.current = null;
        toast.error("Couldn’t change this markup. Try again.");
      })
      .finally(() => { paintWrites.current -= 1; });
  }
  const activeAdjustment = useRef<MarkPick | null>(null);
  useLayoutEffect(() => {
    activeAdjustment.current = adjusting;
    return () => { activeAdjustment.current = null; };
  }, [adjusting]);
  // A selection that went stale (another device, another page, another tool)
  // is dropped, unless it is our own write that is still landing.
  useEffect(() => {
    if (!pickedMark || pickedLive) return;
    const follow = followSelection.current;
    if (follow === pickedMark.mark.id) {
      const next = annotations.visible.find(mark => mark.id === follow && mark.version > pickedMark.mark.version && !mark.deleted_at);
      if (next && pickedMark.scope === markScope) {
        // More strip changes are still saving: keep following them.
        if (!paintWrites.current) followSelection.current = null;
        setPickedMark({ scope: markScope, mark: next });
      }
      return;
    }
    setRotating(false);
    setPickedMark(current => current === pickedMark ? null : current);
  }, [pickedMark, pickedLive, annotations.visible, markScope]);
  // Survey's mark menu: a list of 44pt rows from the quick bar's More or a
  // 380ms hold, never a sheet. Edit text is the one sheet it opens.
  const [markMenu, setMarkMenu] = useState<PopoverAnchor | null>(null);
  const [markMenuExit] = useState(afterExit);
  function openMarkMenu(edit: boolean, at?: PopoverAnchor) {
    if (edit) {
      setSheet("mark");
      return;
    }
    if (markMenuExit.waiting()) return;
    markMenuExit.drop();
    setMarkMenu(at ?? { x: screenWidth / 2, y: screenHeight / 2, width: 0, height: 0 });
  }
  function markMenuThen(action: () => void) {
    markMenuExit.hold(action);
    setMarkMenu(null);
  }
  /** A second tap on a selected text mark within 350ms opens its editor (Survey's L2). */
  function tapMark(mark: PlanMark, selected: boolean) {
    const now = Date.now();
    const again = selected && lastMarkTap.current?.id === mark.id && now - lastMarkTap.current.at < 350;
    lastMarkTap.current = { id: mark.id, at: now };
    if (again && mark.stroke.text && annotations.canUpdate(mark)) openMarkMenu(true);
  }
  // Survey's Annotations list: a tap goes to the mark's page and picks it.
  const pendingPick = useRef<string | null>(null);
  function openListedMark(mark: PlanMark) {
    if (engineOn) {
      // The page glides to the mark and picks it with the web's Select tool.
      setSheet(null);
      setDrawTray(false);
      setTool("select");
      setEngineMarkFocus(current => ({ annotationId: mark.id, key: (current?.key ?? 0) + 1 }));
      return;
    }
    setSheet(null);
    if (tool !== "select" && tool !== "pan") { setTool("pan"); setDrawTray(false); }
    pendingPick.current = mark.id;
    if (mark.page_index !== pageIndex) goToPage(mark.page_index);
    else {
      pendingPick.current = null;
      setPickedMark({ scope: markScope, mark });
    }
  }
  useEffect(() => {
    const id = pendingPick.current;
    if (!id) return;
    const found = annotations.visible.find(mark => mark.id === id);
    if (!found) return;
    pendingPick.current = null;
    setPickedMark({ scope: markScope, mark: found });
  }, [annotations.visible, markScope]);
  /** Start a comment thread on a mark (Survey's quick bar and menu Comment). */
  function commentOn(mark: PlanMark) {
    setThread({ userId: session.user.id, walkthroughId: mark.walkthrough_id, floorId: mark.floor_id,
      pageIndex: mark.page_index, annotationId: mark.id });
    setPickedMark(null);
    setSheet(null);
  }
  // One mark action at a time: a second tap on Duplicate while the first is
  // still writing would copy the mark twice.
  const markActionBusy = useRef(false);
  async function runMarkAction(action: () => Promise<void>) {
    if (markActionBusy.current) return;
    markActionBusy.current = true;
    try { await action(); }
    catch (error) { setSyncMessage(error instanceof Error ? error.message : "Couldn’t change the mark. Try again."); }
    finally { markActionBusy.current = false; }
  }
  // The picked mark's settings sheet goes with its selection.
  useEffect(() => {
    if (toolSheet?.target && !pickedMark && !enginePickId) setToolSheet(null);
  }, [toolSheet, pickedMark, enginePickId]);
  // The menu belongs to its mark: a new revision, another page or another tool closes it.
  useEffect(() => {
    if (markMenu && !pickedLive) setMarkMenu(null);
  }, [markMenu, pickedLive]);
  useEffect(() => {
    if (sheet === "mark" && !selectedMark) {
      setPickedMark(null);
      setSheet(null);
    }
  }, [sheet, selectedMark]);
  const batchScope = JSON.stringify([markScope, walkthrough.id, floorId, pageIndex]);
  const paperKey = batchScope;
  const [paperSizes, setPaperSizes] = useState<Record<string, PaperSize | null>>({});
  const paperSize = paperSizes[paperKey];
  const savedScale = savedPageScale(annotations.visible);
  const localScale = scaleByPage[paperKey];
  const calibration = localScale?.calibration;
  const pdfScale = paperSize && calibration
    ? calibratedScale(calibration.points, paperSize, calibration.dimension, localScale.unit)
    : savedScale;
  const scale = localScale ?? (paperSize && savedScale
    ? { unit: savedScale.unit, unitsPerWidth: paperSize.width / savedScale.ptPerUnit } : null);
  const mode = scale || measureKind === "Angle" ? measureKind : "Page scale";
  const boundary = mode === "Perimeter" || mode === "Area";
  const drawTool = tool === "pan" || tool === "select" || tool === "node" ? undefined
    : measuring ? boundary ? "polygon" : "polyline" : counting ? "text" : tool;
  const multiPoint = tool === "polygon" || tool === "polyline";
  const textTool = tool === "text" || tool === "callout";
  const [corners, setCorners] = useState<MarkPoint[]>([]);
  useLayoutEffect(() => {
    setCorners([]);
    setCalibrating(false);
    setDistance("");
  }, [paperKey, tool, mode]);
  const raw = measuring ? measurePage(mode, corners, aspect, mode === "Page scale" ? 1 : scale?.unitsPerWidth) : null;
  const dimension = Number(distance.trim().replace(",", "."));
  const validScale = raw !== null && dimension > 0 && Number.isFinite(dimension / raw);
  const measureDraft = measuring && paperSize ? measurementStroke(mode, corners, pdfScale ?? undefined) : null;
  const exact = measureDraft && paperSize ? measurementLabel(measureDraft, paperSize) : null;
  const preview = exact?.text ?? (mode === "Angle" ? (raw === null ? "Tap start, vertex, end" : raw.toFixed(1) + "°") : !raw ? (boundary ? "Tap corners" : "Tap two points") : mode === "Page scale" ? "Set scale"
    : raw.toLocaleString(undefined, { maximumSignificantDigits: 5 }) + " " + scale?.unit + (mode === "Area" ? "²" : ""));
  const savingMeasure = useRef(false);
  const currentMeasure = useRef({ paperKey, tool, corners });
  currentMeasure.current = { paperKey, tool, corners };
  async function saveMeasure() {
    if ((!pdfScale && mode !== "Angle") || !exact || savingMeasure.current) return;
    const write = annotations.saveMeasurement(mode, corners, mode === "Angle" ? undefined : pdfScale ?? undefined);
    if (!write) return;
    savingMeasure.current = true;
    try {
      await write;
      if (currentMeasure.current.paperKey === paperKey && currentMeasure.current.tool === tool &&
          currentMeasure.current.corners === corners) setCorners([]);
    } catch {
      toast.error("Couldn’t save measurement. Your preview is still available. Try saving again.");
    } finally {
      savingMeasure.current = false;
    }
  }
  const canFinish = multiPoint && validVertices(tool, corners);
  const shapeTool = Boolean(drawTool && !measuring && !counting && !textTool && !["pen", "highlighter", "eraser"].includes(drawTool));
  const inkTool = Boolean(drawTool && !measuring && !counting && !textTool && !shapeTool);
  const ink = ["pen", "highlighter", "eraser"] as const;
  const shapes = ["rectangle", "ellipse", "polygon", "cloud", "polyline", "line", "arrow"] as const;
  const labels = ["text", "callout"] as const;
  const reduceMotion = useReduceMotion();
  const group = inkTool ? ink : shapeTool ? shapes : textTool ? labels : null;
  const measures = [
    ["Page scale", "measureScale"], ["Length", "measureLength"], ["Polylength", "measurePolylength"],
    ["Perimeter", "measurePerimeter"], ["Area", "measureArea"], ["Angle", "measureAngle"],
  ] as const;
  // Survey's rail group: 200ms ease in out, each tool growing in from its slot.
  useLayoutGlide(drawTray ? group?.[0] ?? "measure" : "", reduceMotion, "", railGroupGlideConfig);
  function railChoice(label: string, icon: SurveyIconName, active: boolean, pick: () => void, disabled = false) {
    return <IconButton key={label} label={label} active={active} disabled={disabled || dirtyAdjustment}
      style={styles.railButton} onPress={pick}>
      <SurveyIcon name={icon} size={VIEWER.railGlyph} color={active ? colors.accent : colors.inkSoft} />
    </IconButton>;
  }
  function choosePin(pin: Pin) {
    if (pin.tool === "eraser") setEraserRadius(pin.radius);
    else setPaints(prev => ({ ...prev, [pin.tool]: pin.paint }));
    setTool(pin.tool);
    setDrawTray(true);
    setSheet(null);
  }
  const recentTools = useRef<Partial<Record<DrawTool, DrawTool>>>({});
  useLayoutEffect(() => {
    if (drawTool && !measuring && !counting) {
      recentTools.current[inkTool ? "pen" : textTool ? "text" : "rectangle"] = drawTool;
    }
  }, [drawTool, measuring, counting, inkTool, textTool]);
  function openTools(active: boolean, next: DrawTool | "measure" | "counter") {
    setDrawTray(!active);
    setTool(active ? "pan" : next === "measure" || next === "counter" ? next : recentTools.current[next] ?? next);
  }
  const canStartBatch = Boolean(activePage && floorId && walkthrough.owner_id === session.user.id &&
    !adjusting && !uploading && !cameraOpen);
  const recording = activeRecording !== null;
  const savingForWeb = uploading || savingNote || closingNode || syncBusy || annotations.draft !== null;
  const batch = useBatchSelection(canStartBatch && tool === "select" && sheet === null ? batchScope : null,
    annotations.visible, annotations.duplicateSelection, true,
    currentFloor?.active_asset_id && pdfStart >= 0 && !recording && !savingForWeb
      ? () => { setReadText(true); setSheet("pdf"); } : undefined);
  function beginBatch(first?: PlanMark, mode: "Box" | "Tap" = "Tap") {
    if (!canStartBatch) return;
    setPickedMark(null);
    setSheet(null);
    setDrawTray(false);
    setTool("select");
    batch.start(batchScope, first, mode);
  }
  const [nodeSearch, setNodeSearch] = useState("");
  const [nodeCategory, setNodeCategory] = useState<CategoryFilter>("all");
  const [planFocus, setPlanFocus] = useState<{ nodeId: string; key: number } | null>(null);

  const activeRecordingId = activeRecording?.recordingId ?? null;
  // This screen's Stop pill covers its own take; any other live take gets
  // the app-wide Stop bar.
  useEffect(() => {
    if (!activeRecordingId) return;
    return activeAudioCapture.claimStopControl(activeRecordingId);
  }, [activeRecordingId]);

  useEffect(() => {
    void bootstrap();
  }, [walkthrough.id]);

  useEffect(() => {
    if (!activeRecording) return;
    setElapsedMs(Math.max(0, Date.now() - activeRecording.startedAtMs));
    const timer = setInterval(() => {
      setElapsedMs(Math.max(0, Date.now() - activeRecording.startedAtMs));
      if (MULTI_DEVICE_RECORDING) {
        let status;
        try { status = activeRecording.recorder.getStatus(); }
        catch { return; } // An interruption may invalidate the native recorder.
        if (typeof status.metering === "number") {
          activeAudioCapture.recordMeteringSample({
            atMs: status.durationMillis,
            level: levelFromDbfs(status.metering),
          });
        }
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [activeRecording]);

  useEffect(() => {
    if (!recording) return;
    const subscription = AppState.addEventListener("change", (nextState) => {
      void activeAudioCapture
        .handleAppStateChange(nextState)
        .then(async (outcome) => {
          if (!outcome) return;
          if (!outcome.ok) {
            reportStopFailure(outcome);
            return;
          }
          if (mountedRef.current) setElapsedMs(outcome.durationMs);
          await finishKeptRecording(outcome, { waitForSync: false });
        });
    });
    return () => subscription.remove();
  }, [recording]);

  const { selectedNode: pageSelection, pageNodes } = useMemo(
    () => capturePage(visibleNodes, floorId, pageIndex, pictureCount, pickedNodeId),
    [visibleNodes, floorId, pageIndex, pictureCount, pickedNodeId],
  );
  // An editor opened from All notes may belong to a different page.
  // Editing that record must never retarget the next photo or new note.
  const liveNode = nodes.find(node => node.id === pickedNodeId && !node.deleted_at);
  const selectedNode = sheet === "node"
    ? liveNode ?? (openedNode.current?.id === pickedNodeId ? openedNode.current : null)
    : pageSelection;
  const selectedNodeId = selectedNode?.id ?? null;

  // The page column: every page's marks and Nodes as drawn, and its pictures.
  const marksByPage = useMemo(() => {
    const byPage = new Map<number, PlanMark[]>();
    if (hideMarks) return byPage;
    for (const mark of annotations.all) {
      if (mark.deleted_at || mark.walkthrough_id !== walkthrough.id || mark.floor_id !== floorId) continue;
      const list = byPage.get(mark.page_index);
      if (list) list.push(mark);
      else byPage.set(mark.page_index, [mark]);
    }
    return byPage;
  }, [annotations.all, hideMarks, walkthrough.id, floorId]);
  const nodesByPage = useMemo(() => {
    const byPage = new Map<number, LocalNode[]>();
    for (const node of visibleNodes) {
      if (node.deleted_at || (node.floor_id && node.floor_id !== floorId)) continue;
      const list = byPage.get(node.page_index);
      if (list) list.push(node);
      else byPage.set(node.page_index, [node]);
    }
    return byPage;
  }, [visibleNodes, floorId]);
  const pagePreviews = useMemo(() => {
    const byPage: Record<number, string> = {};
    const prefix = pdfScope + ":";
    for (const [key, uri] of Object.entries(previews)) {
      if (!key.startsWith(prefix)) continue;
      const page = Number(key.slice(prefix.length));
      if (Number.isSafeInteger(page)) byPage[page] = uri;
    }
    return byPage;
  }, [previews, pdfScope]);
  const planColumn: PlanColumn = {
    pages,
    previews: pagePreviews,
    marksFor: page => marksByPage.get(page) ?? NO_MARKS,
    nodesFor: page => nodesByPage.get(page) ?? NO_NODES,
    onCurrentPage: setViewPage,
    onActivatePage: activatePage,
    jump: pageJump,
  };
  // The page in use follows the page counted on screen whenever nothing is
  // held on it: no selection, open sheet, corners, text or unsaved change.
  const pageIdle = !pickedMark && !selectedNodeId && sheet === null && !corners.length && annotations.draft === null
    && !dirtyAdjustment && !batch.gesture?.selected.length;
  useEffect(() => {
    if (viewPage === null || !pageIdle || followedPage.current === viewPage) return;
    followedPage.current = viewPage;
    if (viewPage !== pageIndex && positions.has(viewPage)) leavePage(viewPage, true);
  }, [viewPage, pageIdle]); // eslint-disable-line react-hooks/exhaustive-deps
  const editedNote = notes.find(note => note.id === selectedNoteId);
  // A sync can move a node to another floor while the keyboard is up.
  // Keep the draft attached to the node the user chose when opening Notes.
  const noteTarget = selectedNoteId ? editedNote?.node_id : notesNodeId;
  const noteNode = nodes.find(node => node.id === noteTarget && !node.deleted_at);
  const noteTargetMissing = Boolean(noteTarget && !noteNode) || Boolean(selectedNoteId && (!editedNote || editedNote.deleted_at));

  async function bootstrap() {
    void loadFloors();
    await ensureWalkthroughFolders(walkthrough.id);
    await writeWalkthroughManifest(walkthrough.id, walkthrough);
    await reloadLocalContent();
    await refreshFromServer();
  }

  async function reloadLocalContent() {
    latestNodes.current = await listNodes(walkthrough.id, session.user.id);
    setNodes(latestNodes.current);
    setNodeTypes(await listNodeTypes(walkthrough.id, session.user.id));
    latestNotes.current = await listNotes(walkthrough.id, session.user.id);
    setNotes(latestNotes.current);
    setMedia(await listMediaAssets(walkthrough.id, session.user.id));
    setPendingUploads(await countPendingUploads(session.user.id));
  }

  /** Pulls Categories and web edits down; offline, the phone copy stands. */
  async function refreshFromServer() {
    const identity = { userId: session.user.id, walkthroughId: walkthrough.id };
    const [nodesResult, photosResult, marksResult] = await Promise.allSettled([
      refreshWalkthroughNodes(identity),
      refreshWalkthroughPhotos(identity),
      annotations.refresh(),
    ]);
    if (!mountedRef.current) return;
    setPullFailures([
      ...(nodesResult.status === "rejected" ? ["nodes"] : []),
      ...(marksResult.status === "rejected" ? ["marks"] : []),
      ...(photosResult.status === "rejected" ? ["photos"] : []),
    ]);
    await reloadLocalContent();
  }

  function reportStopFailure(outcome: Extract<StopAndKeepResult, { ok: false }>) {
    if (outcome.reason === "missing_uri") {
      toast.error(outcome.alert ?? "The recorder did not produce a master audio file.");
      return;
    }
    if (outcome.reason === "stop_failed") {
      toast.error(outcome.alert ?? "Recording could not be stopped. Try tapping Stop again.");
      return;
    }
    if (outcome.reason === "persist_failed") {
      const failure = masterAudioCaptureFailureCopy(outcome.error);
      if (mountedRef.current) setSyncMessage(failure.status);
      toast.error(failure.alert);
    }
  }

  async function finishKeptRecording(
    outcome: Extract<StopAndKeepResult, { ok: true }>,
    options: { waitForSync: boolean },
  ) {
    const { capture, durationMs, levelSamples, ownerId, walkthroughId } = outcome;
    if (mountedRef.current) {
      setLastRecordingId(capture.recordingId);
    }
    if (MULTI_DEVICE_RECORDING) {
      await keepRecordingTrace({
        recordingId: capture.recordingId,
        walkthroughId,
        deviceId: await mobileRecordingDeviceId(),
        deviceLabel: mobileDeviceLabel({
          os: Platform.OS,
          isPad: Platform.OS === "ios" && Platform.isPad,
        }),
        levelProfile: levelProfileFromSamples(levelSamples, durationMs),
        keptAt: new Date().toISOString(),
      }).catch(() => undefined);
    }
    if (mountedRef.current) {
      setSyncMessage(
        audioSyncMessage(await getLocalAudioRecording(capture.recordingId).catch(() => null)),
      );
    }
    const syncPromise = syncOutbox(ownerId, { afterWrite: true }).catch(() => undefined);
    if (!options.waitForSync) {
      void syncPromise;
      return;
    }
    await syncPromise;
    if (mountedRef.current) {
      setSyncMessage(
        audioSyncMessage(await getLocalAudioRecording(capture.recordingId).catch(() => null)),
      );
    }
  }

  async function startRecording() {
    const started = await activeAudioCapture.start({
      ownerId: session.user.id,
      walkthroughId: walkthrough.id,
      platform: Platform.OS === "android" ? "android" : "ios",
      androidApiLevel: Platform.OS === "android" ? Platform.Version : 0,
      requestMicrophonePermission: () =>
        AudioModule.requestRecordingPermissionsAsync(),
      chooseBackgroundRecording,
      requestNotificationPermission: () =>
        PermissionsAndroid.request(
          PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS,
        ),
      configureAudioMode: ({ allowsBackgroundRecording }) =>
        setAudioModeAsync({
          allowsRecording: true,
          playsInSilentMode: true,
          allowsBackgroundRecording,
        }),
    });
    if (!started.executed) return;
    if (!started.result.ok) {
      toast.error(started.result.alert);
      return;
    }
    setElapsedMs(0);
  }

  async function stopRecording() {
    // Only the stop and the local keep sit behind the guard; the upload
    // below can wait on the network and must not hold the button.
    const kept = await stopAndKeepRecording();
    if (!kept) return;
    await finishKeptRecording(kept, { waitForSync: true });
  }

  async function stopAndKeepRecording(): Promise<
    Extract<StopAndKeepResult, { ok: true }> | null
  > {
    const stopped = await activeAudioCapture.stopAndKeep();
    if (!stopped.executed) return null;
    if (!stopped.result.ok) {
      reportStopFailure(stopped.result);
      return null;
    }
    if (mountedRef.current) {
      setElapsedMs(stopped.result.durationMs);
    }
    return stopped.result;
  }

  async function handleBack() {
    const outcome = await activeAudioCapture.handleBack(onClose);
    if (!outcome) return;
    if (!outcome.ok) {
      reportStopFailure(outcome);
      return;
    }
    await finishKeptRecording(outcome, { waitForSync: false });
  }

  async function addNodeAt(xPct: number, yPct: number) {
    if (!floorId) {
      toast.info("This walkthrough has no plan yet. Add one on the web, then pull down on the list.");
      return;
    }
    const targetView = viewId.current;
    const id = await createNode({
      ownerId: session.user.id,
      walkthroughId: walkthrough.id,
      floorId: floorId,
      title: nextNodeTitle(nodes),
      pageIndex,
      xPct,
      yPct,
      recordingMs: elapsedMs,
      nodeTypeId: newNodeTypeId,
    });
    await reloadLocalContent();
    if (viewId.current === targetView) setSelectedNodeId(id);
  }

  /** `after` runs once the note is written (a close, or a dock action). */
  async function saveNote(after?: () => void) {
    const text = noteText.trim();
    if (!text || noteWriteInFlight.current || formattedNote) return;
    if (text.length > MAX_NOTE_LENGTH) {
      toast.error("Note is too long. Shorten the note to 1,000,000 characters or split it into smaller notes. Your draft is still here.");
      return;
    }
    if (noteTargetMissing) {
      toast.error("Couldn’t save note. This node or note is no longer available. Copy your draft before closing it.");
      return;
    }
    if (editedNote && editedNote.text !== originalNote) {
      toast.warn("Note changed on another device. Copy your draft, then reopen this note to review the latest text.");
      return;
    }
    noteRevision.current++;
    noteWriteInFlight.current = true;
    setSavingNote(true);
    try {
      if (selectedNoteId) {
        await updateNote({ id: selectedNoteId, ownerId: session.user.id, walkthroughId: walkthrough.id, text });
        latestNotes.current = latestNotes.current.map(note =>
          note.id === selectedNoteId ? { ...note, text, synced: 0 } : note);
      } else {
        const id = await createNote({ ownerId: session.user.id, walkthroughId: walkthrough.id, nodeId: notesNodeId, text });
        latestNotes.current = [{
          id, walkthrough_id: walkthrough.id, node_id: notesNodeId, text,
          synced: 0, base_updated_at: null, deleted_at: null,
        }, ...latestNotes.current.filter(note => note.id !== id)];
      }
      setNotes(latestNotes.current);
      cancelNoteEditing();
      Keyboard.dismiss();
      after?.();
    } catch {
      toast.error("Couldn’t save note. Your draft is still here. Try saving it again.");
      return;
    } finally {
      noteWriteInFlight.current = false;
      setSavingNote(false);
    }
    try {
      await reloadLocalContent();
    } catch {
      setSyncMessage("Note saved on this device. Tap your picture and choose Retry now.");
    }
  }

  /**
   * Any close of Notes (a tap outside, a swipe, Done, Back) keeps what was
   * typed: a changed note is saved, as Survey's sheets never lose typing.
   */
  function closeNotesSaving() {
    leaveNotesSaving(() => setSheet(null));
  }

  /** Leaves Notes the way a close does (a changed note is saved), then runs `proceed`. */
  function leaveNotesSaving(proceed: () => void) {
    if (noteText.trim() && noteText.trim() !== noteShownText(originalNote).trim()) void saveNote(proceed);
    else leaveNote(null, () => {
      if (noteWriteInFlight.current) return;
      cancelNoteEditing();
      Keyboard.dismiss();
      proceed();
    });
  }

  function leaveNote(nextId: string | null, proceed: () => void) {
    const action = noteSwitch(selectedNoteId, nextId, noteText, noteShownText(originalNote), noteWriteInFlight.current);
    if (action === "stay") return;
    if (action === "switch") return proceed();
    if (askingDiscard.current) return;
    askingDiscard.current = true;
    void confirm({ title: "Discard draft?", message: "Your changes to this note will be lost.", cancelLabel: "Keep editing", confirmLabel: "Discard", danger: true })
      .then(ok => { if (ok) proceed(); })
      .finally(() => { askingDiscard.current = false; });
  }

  async function setSelectedNodeCategory(nodeTypeId: string | null) {
    if (!selectedNode || selectedNode.node_type_id === nodeTypeId) return;
    await updateNode({
      id: selectedNode.id,
      ownerId: session.user.id,
      walkthroughId: walkthrough.id,
      nodeTypeId,
    });
    await reloadLocalContent();
  }

  async function moveNode(node: LocalNode, xPct: number, yPct: number) {
    const before = nodeSpot(node);
    await updateNode({
      id: node.id,
      ownerId: session.user.id,
      walkthroughId: walkthrough.id,
      xPct,
      yPct,
    });
    await reloadLocalContent();
    setLastMove({ nodeId: node.id, tag: node.title, ...before, at: Date.now() });
  }

  // Undo puts the Node back with a new edit; it never rewinds the sync queue.
  async function undoLastMove() {
    const move = lastMove;
    if (!move) return;
    setLastMove(null);
    await updateNode({
      id: move.nodeId,
      ownerId: session.user.id,
      walkthroughId: walkthrough.id,
      xPct: move.xPct,
      yPct: move.yPct,
    });
    await reloadLocalContent();
  }

  // Blur, submit and Done can arrive together. One write saves both
  // fields, and a failed write leaves the sheet and typed values intact.
  async function saveNodeFields() {
    if (!selectedNode || !nodeWrite.current) return true;
    return nodeWrite.current(nodeTitle, nodeLocation, async changes => {
      await updateNode({
        id: selectedNode.id, ownerId: session.user.id, walkthroughId: walkthrough.id, ...changes,
      });
      latestNodes.current = latestNodes.current.map(node =>
        node.id === selectedNode.id ? { ...node, ...changes } : node);
      setNodes(latestNodes.current);
      try { await reloadLocalContent(); }
      catch { setSyncMessage("Node saved on this device. Tap your picture and choose Retry now."); }
    }, error => {
      if (error instanceof NodeEditConflict) {
        if (askingDiscard.current) return;
        askingDiscard.current = true;
        void confirm({ title: "Node changed", message: error.message + " Copy your edits before discarding them.", cancelLabel: "Keep editing", confirmLabel: "Discard edits", danger: true })
          .then(ok => { if (ok) { setSheet(null); setSelectedNodeId(null); } })
          .finally(() => { askingDiscard.current = false; });
        return;
      }
      toast.error("Couldn’t save node. " + (error instanceof Error ? error.message : "Check the tag and location, then retry."));
    });
  }

  async function leaveNode(proceed: () => void) {
    if (leavingNode.current) return;
    leavingNode.current = true;
    setClosingNode(true);
    try {
      if (await saveNodeFields()) proceed();
    } finally { leavingNode.current = false; setClosingNode(false); }
  }

  async function confirmDeleteSelectedNode() {
    if (!selectedNode) return;
    const nodeId = selectedNode.id;
    const ok = await confirm({
      title: "Delete node?",
      message: "Its linked notes and media will also be removed when this change syncs.",
      confirmLabel: "Delete",
      danger: true,
    });
    if (ok) void removeSelectedNode(nodeId);
  }

  async function removeSelectedNode(nodeId: string) {
    const latest = latestNodes.current.find(node => node.id === nodeId && !node.deleted_at);
    if (!latest || !selectedNode || latest.title !== selectedNode.title ||
      latest.location !== selectedNode.location || latest.base_updated_at !== selectedNode.base_updated_at) {
      toast.warn("Node changed. Review the latest version before deleting this node.");
      return;
    }
    try {
      await deleteNode({ id: nodeId, ownerId: session.user.id, walkthroughId: walkthrough.id });
    } catch {
      toast.error("Couldn’t delete node. Your node is still here. Try again.");
      return;
    }
    setSelectedNodeId(null);
    setSheet(null);
    cancelNoteEditing();
    latestNodes.current = latestNodes.current.filter(node => node.id !== nodeId);
    setNodes(latestNodes.current);
    try { await reloadLocalContent(); }
    catch { setSyncMessage("Node deleted on this device. Tap your picture and choose Retry now."); }
  }

  function selectNoteForEditing(note: LocalNote) {
    leaveNote(note.id, () => {
      noteRevision.current++;
      setSelectedNoteId(note.id);
      // originalNote stays the stored text (the changed-elsewhere checks);
      // the field shows a web note's words (KAL-959).
      setOriginalNote(note.text);
      setNoteText(noteShownText(note.text));
    });
  }

  function cancelNoteEditing() {
    noteRevision.current++;
    setSelectedNoteId(null);
    setOriginalNote("");
    setNoteText("");
  }

  async function confirmDeleteSelectedNote() {
    if (!selectedNoteId) return;
    if (noteTargetMissing || editedNote?.text !== originalNote) {
      toast.warn("Note changed. Reopen the note to check the latest version before deleting it.");
      return;
    }
    const noteId = selectedNoteId;
    if (await confirm({ title: "Delete note?", message: "This note will be removed when changes sync.", confirmLabel: "Delete", danger: true })) {
      void removeSelectedNote(noteId);
    }
  }

  async function removeSelectedNote(noteId: string) {
    const latest = latestNotes.current.find(note => note.id === noteId && !note.deleted_at);
    if (!latest || latest.text !== originalNote || latest.node_id !== editedNote?.node_id) {
      toast.warn("Note changed. Reopen the note to check the latest version before deleting it.");
      return;
    }
    if (noteWriteInFlight.current) return;
    noteWriteInFlight.current = true;
    setSavingNote(true);
    try {
      await deleteNote({ id: noteId, ownerId: session.user.id, walkthroughId: walkthrough.id });
      latestNotes.current = latestNotes.current.filter(note => note.id !== noteId);
      setNotes(latestNotes.current);
      cancelNoteEditing();
    } catch {
      toast.error("Couldn’t delete note. Your note is still here. Try again.");
      return;
    } finally {
      noteWriteInFlight.current = false;
      setSavingNote(false);
    }
    try { await reloadLocalContent(); }
    catch { setSyncMessage("Note deleted on this device. Tap your picture and choose Retry now."); }
  }

  async function copySelectedNote() {
    if (!noteText.trim()) return;
    try { await Clipboard.setStringAsync(noteText); }
    catch { toast.error("Couldn’t copy the note. Select the text and try copying it again."); }
  }

  async function pasteNoteText() {
    if (noteWriteInFlight.current) return;
    const revision = ++noteRevision.current;
    try {
      const text = await Clipboard.getStringAsync();
      if (revision !== noteRevision.current || noteWriteInFlight.current) return;
      if (!text) { toast.info("No text to paste"); return; }
      if (text.length + noteText.length + (noteText ? 1 : 0) > MAX_NOTE_LENGTH) {
        toast.error("Note is too long. Paste a smaller section. Each note can contain up to 1,000,000 characters.");
        return;
      }
      setNoteText(current => current ? current + "\n" + text : text);
    } catch {
      if (revision === noteRevision.current) toast.error("Couldn’t read the clipboard");
    }
  }

  function chooseMediaSource(target = selectedNodeId) {
    setCameraNodeId(target);
    setMediaChooser(true);
  }

  async function pickPhoto(target: string | null) {
    try {
      const result = await launchImageLibraryAsync({ mediaTypes: ["images"] });
      const photo = result.assets?.[0];
      if (!photo) return;
      const jpeg = await manipulateAsync(photo.uri, [], { format: SaveFormat.JPEG, compress: 0.85 });
      await handleCameraCapture({ uri: jpeg.uri, kind: "photo" }, target);
    } catch (error) {
      toast.error("Couldn’t add photo. " + (error instanceof Error ? error.message : "Try choosing the photo again."));
    }
  }

  async function handleCameraCapture(input: { uri: string; kind: "photo" | "video" }, target = cameraNodeId) {
    if (savingMedia.current) return;
    savingMedia.current = true;
    try {
      await saveCapture(input, target);
    } catch (error) {
      toast.error("Couldn’t save media. " + (error instanceof Error ? error.message : "Try again."));
    } finally {
      savingMedia.current = false;
    }
  }

  async function saveCapture(input: { uri: string; kind: "photo" | "video" }, target: string | null) {
    const checkTarget = () => {
      if (target && !latestNodes.current.some(node => node.id === target && !node.deleted_at)) {
        throw new Error("The selected node is no longer available. Choose another node.");
      }
    };
    checkTarget();
    const recordingSnapshot = activeRecording
      ? (() => {
          let recorderStatusMs = 0;
          try { recorderStatusMs = activeRecording.recorder.getStatus().durationMillis; }
          catch { /* Keep the photo and use elapsed time during recorder interruptions. */ }
          const recordingOffsetMs = Math.max(
            0,
            Math.round(
              Number.isFinite(recorderStatusMs) && recorderStatusMs > 0
                ? recorderStatusMs
                : Date.now() - activeRecording.startedAtMs,
            ),
          );
          return {
            recordingId: activeRecording.recordingId,
            recordingOffsetMs,
          };
        })()
      : null;

    const filename = `${input.kind}-${Date.now()}.${input.kind === "photo" ? "jpg" : "mp4"}`;
    const copiedPath = await copyIntoWalkthroughMedia({
      walkthroughId: walkthrough.id,
      sourceUri: input.uri,
      kind: input.kind,
      filename,
    });
    checkTarget();
    const mediaAssetId = await createMediaAsset({
      ownerId: session.user.id,
      walkthroughId: walkthrough.id,
      nodeId: target,
      kind: input.kind,
      localPath: copiedPath,
      capturedAtMs: Date.now(),
    });

    setCameraOpen(false);
    // The media row already exists. A failed audio link or refresh must
    // never invite a second capture of the same file.
    try {
      if (recordingSnapshot) {
        const context = captureWindowForTimestamp({
          capturedAtMs: recordingSnapshot.recordingOffsetMs,
          recordingDurationMs: Math.max(
            recordingSnapshot.recordingOffsetMs + 15_000,
            1,
          ),
          beforeMs: 15_000,
          afterMs: 15_000,
        });
        const range = buildAudioRange({
          id: createUuid(),
          walkthroughId: walkthrough.id,
          recordingId: recordingSnapshot.recordingId,
          nodeId: target,
          mediaAssetId,
          startMs: context.startMs,
          endMs: Math.max(context.endMs, context.startMs + 1),
        });
        await createAudioRange({
          id: range.id,
          ownerId: session.user.id,
          walkthroughId: range.walkthroughId,
          recordingId: range.recordingId,
          nodeId: range.nodeId,
          mediaAssetId: range.mediaAssetId,
          startMs: range.startMs,
          endMs: range.endMs ?? range.startMs + 1,
          durationMs: range.durationMs ?? undefined,
        });
      }
    } catch {
      setSyncMessage("Media saved on this device. Couldn’t link the audio clip.");
    }
    try {
      setMedia(await listMediaAssets(walkthrough.id, session.user.id));
      setPendingUploads(await countPendingUploads(session.user.id));
    } catch {
      setSyncMessage("Media saved on this device. Tap your picture and choose Retry now.");
    }
  }

  async function runSync() {
    if (syncing.current) return;
    syncing.current = true;
    setSyncBusy(true);
    setSyncError(null);
    setSyncMessage(null);
    try {
      const result = await syncOutbox(session.user.id);
      if (!mountedRef.current) return;
      if (result.outcome === "aborted") {
        setSyncError("Sync paused because the signed-in account changed.");
        return;
      }
      if (result.outcome === "offline") {
        setSyncError("Offline. Changes remain queued.");
        return;
      }
      const issue = result.deadLettered > 0 ? "Some queued changes need attention."
        : result.failed > 0 ? "Some changes couldn't sync and remain queued to retry."
        : result.delayed > 0 ? "Some changes are waiting to retry." : null;
      setSyncError(issue);
      setPlanRevision(previous => previous + 1);
      void loadFloors();
      try {
        await refreshFromServer();
      } catch {
        setSyncError(issue ?? "Couldn’t refresh the local copy. Check sync again.");
        return;
      }
      if (issue || !mountedRef.current) return;
      const recording = lastRecordingId ? await getLocalAudioRecording(lastRecordingId).catch(() => null) : null;
      if (recording && recording.upload_state !== "attached") setSyncMessage(audioSyncMessage(recording));
    } catch {
      setSyncError("Couldn’t sync. Your local changes are still on this device.");
    } finally {
      syncing.current = false;
      if (mountedRef.current) setSyncBusy(false);
    }
  }

  const viewId = useRef(0);

  function switchFloor(id: string) {
    setFloorId(id);
    setPictureCount(0);
    setPlanCoverage(null);
    setNodeCategory("all");
    goToPage(null);
  }

  const newCategory = nodeTypes.find((nodeType) => nodeType.id === newNodeTypeId) ?? null;
  const walkthroughMedia = media.filter((item) => !item.node_id);
  const selectedMedia = selectedNodeId ? media.filter((item) => item.node_id === selectedNodeId) : [];
  const selectedNotes = notes.filter((note) => (selectedNodeId ? note.node_id === selectedNodeId : !note.node_id));

  /** `follow`: the page in use follows the page on screen; a Node move's Undo notice stays. */
  function leavePage(next: number | null, follow = false) {
    viewId.current++;
    setPlanFocus(null);
    if (!follow) setLastMove(null);
    cancelNoteEditing();
    annotations.setDraft(null);
    setSelectedNodeId(null);
    setSheet(null);
    setPickedMark(null);
    setPickedPage(next);
  }

  // Arrows, the page field, Pages, search and the Node list: the column glides
  // to the page (Survey's 250ms page move), and it is the page in use.
  function goToPage(next: number | null) {
    leavePage(next);
    setViewPage(next);
    followedPage.current = next;
    setPageJump(next === null ? null : current => ({ pageIndex: next, key: (current?.key ?? 0) + 1 }));
  }

  // A touch began on another page of the column. Not while work on the page
  // in use would be lost: a mark's unsaved change (the arrows wait for it
  // too), a polygon's or measurement's corners, or a callout's text.
  function activatePage(next: number) {
    if (next === pageIndex) return true;
    if (!canLeaveForTouch({ dirty: Boolean(dirtyAdjustment), corners: corners.length, draft: annotations.draft !== null })
      || !positions.has(next)) return false;
    followedPage.current = viewPage;
    leavePage(next);
    return true;
  }

  // Survey's history covers the whole document: Undo and Redo act on the
  // floor's newest step, whichever page it is on. That page becomes the one
  // in use, and the column glides to it when none of it is on screen
  // (Survey's revealUndoneHistoryPage).
  function stepHistory(direction: "undo" | "redo") {
    const target = annotations.history[direction].at(-1);
    if (typeof target === "number" && positions.has(target)) {
      if (target !== pageIndex) {
        followedPage.current = viewPage;
        leavePage(target);
      }
      setPageJump(current => ({ pageIndex: target, key: (current?.key ?? 0) + 1, reveal: true }));
    }
    annotations.restoreHistory(direction);
  }

  // ---- The plan on Survey's engine (EnginePlanView) -----------------------
  const enginePhoto = photoPlanKnown(photoLookup, floorId);
  const engineOn = phonePlanEngine && !engineOff && Boolean(floorId && currentFloor?.active_asset_id);

  function askEngineHistory(direction: "undo" | "redo") {
    setEngineHistoryAsk(current => ({ direction, key: (current?.key ?? 0) + 1 }));
  }

  function engineNode(nodeId: string) {
    return latestNodes.current.find(node => node.id === nodeId && !node.deleted_at) ?? null;
  }

  async function placeEngineNode(point: { pageIndex: number; xPct: number; yPct: number; nodeTypeId: string | null }) {
    if (!floorId) throw new Error("This walkthrough has no plan yet.");
    const id = await createNode({
      ownerId: session.user.id,
      walkthroughId: walkthrough.id,
      floorId,
      title: nextNodeTitle(latestNodes.current),
      pageIndex: point.pageIndex,
      xPct: point.xPct,
      yPct: point.yPct,
      recordingMs: elapsedMs,
      nodeTypeId: point.nodeTypeId ?? newNodeTypeId,
    });
    await reloadLocalContent();
    setSelectedNodeId(id);
    const node = engineNode(id);
    if (!node) throw new Error("The Node was saved but can't be shown yet.");
    return node;
  }

  async function moveEngineNode(nodeId: string, xPct: number, yPct: number) {
    const node = engineNode(nodeId);
    if (!node) throw new Error("Node not found.");
    await moveNode(node, xPct, yPct);
    return engineNode(nodeId) ?? { ...node, x: xPct * 100, y: yPct * 100 };
  }

  async function deleteEngineNode(nodeId: string) {
    const node = engineNode(nodeId);
    if (!node) throw new Error("Node not found.");
    const ok = await confirm({
      title: "Delete node?",
      message: "Its linked notes and media will also be removed when this change syncs.",
      confirmLabel: "Delete",
      danger: true,
    });
    // Kept: the page's eraser just leaves it, with no error.
    if (!ok) return false;
    await deleteNode({ id: nodeId, ownerId: session.user.id, walkthroughId: walkthrough.id });
    if (pickedNodeId === nodeId) setSelectedNodeId(null);
    await reloadLocalContent();
    return true;
  }

  function mutateEngineMarks(mutation: { walkthroughId: string; mutationId: string; operations: unknown[] }) {
    return saveEngineMarks(mutation, {
      walkthroughId: walkthrough.id,
      apply: change => applyAnnotationMutation(session.user.id, change, { floorIds: floors.map(floor => floor.id) }),
      // Native's list reads the save back, so a crash reload or a floor
      // switch opens the page with it, offline too.
      reload: annotations.reload,
      sync: () => syncOutbox(session.user.id, { afterWrite: true }),
    });
  }

  async function restoreEngineNode(nodeId: string) {
    await restoreDeletedNode({ id: nodeId, ownerId: session.user.id, walkthroughId: walkthrough.id });
    await reloadLocalContent();
    const node = engineNode(nodeId);
    if (!node) throw new Error("The Node is back but can't be shown yet.");
    return node;
  }

  /** A mark's Comment on the engine page: native's comments sheet, for a mark native may not have read back yet. */
  function commentOnEngineMark(target: { annotationId: string; floorId?: string; pageIndex?: number }) {
    const thread = engineCommentTarget(annotations.all, target, { userId: session.user.id, walkthroughId: walkthrough.id });
    if (!thread) return;
    setThread(thread);
    setPickedMark(null);
    setSheet(null);
  }

  // Counter on the engine page: the page sends each tap; native numbers it
  // (as its own plan does) and hands the number back to the page, which saves
  // it as one of its own marks, so the page's Undo and Redo take it back. The
  // tapped page becomes the page in use first.
  const pendingCount = useRef<{ pageIndex: number; point: MarkPoint; widthPx: number; heightPx: number } | null>(null);
  const heldCounts = useRef<HeldCount[]>([]);
  const [engineAdds, setEngineAdds] = useState<EngineMarkAdd[]>([]);
  function addEngineCount(count: { pageIndex: number; point: MarkPoint; widthPx: number; heightPx: number }) {
    if (!floorId || !(count.widthPx > 0 && count.heightPx > 0)) return;
    const page = { floorId, pageIndex: count.pageIndex };
    const pageMarks = annotations.all.filter(mark =>
      mark.walkthrough_id === walkthrough.id && mark.floor_id === floorId && mark.page_index === count.pageIndex);
    const { n, held } = engineCounterNumber(page, pageMarks, heldCounts.current, Date.now());
    heldCounts.current = held;
    const stroke = counterStroke(n, count.point, count.widthPx, count.heightPx);
    setEngineAdds(current => [
      ...current.slice(-ENGINE_ADDS_KEPT + 1),
      { key: (current.at(-1)?.key ?? 0) + 1, floorId, pageIndex: count.pageIndex, kind: "pen", stroke },
    ]);
  }
  function countOnEngine(tap: { pageIndex: number; xPct: number; yPct: number; widthPx: number; heightPx: number }) {
    const step = engineCountStep(tap, { counting, pageIndex, shown: positions });
    if (!step) return;
    const count = { pageIndex: tap.pageIndex, point: { xPct: tap.xPct, yPct: tap.yPct }, widthPx: tap.widthPx, heightPx: tap.heightPx };
    if (step === "here") {
      addEngineCount(count);
      return;
    }
    pendingCount.current = count;
    leavePage(tap.pageIndex);
  }
  useEffect(() => {
    const count = pendingCount.current;
    if (!count || count.pageIndex !== pageIndex) return;
    pendingCount.current = null;
    addEngineCount(count);
    // addEngineCount reads this render's marks; it runs once per page switch.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pageIndex]);
  useEffect(() => {
    heldCounts.current = [];
    setEngineAdds([]);
  }, [floorId, engineOn]);

  // A mark picked on the engine page: native's strip shows its look, and a
  // change goes back to the page, which saves it as one of its own steps.
  useEffect(() => {
    setEnginePickId(null);
  }, [floorId, engineOn]);
  const enginePicked = engineOn && enginePickId
    ? annotations.all.find(mark => mark.id === enginePickId && !mark.deleted_at && mark.floor_id === floorId) ?? null
    : null;
  const enginePaint = enginePicked && annotations.canRestyleOnFloor(enginePicked) && !enginePicked.stroke.locked
    ? selectionPaint(enginePicked, { textFrame: true }) : null;
  function restyleEngineMark(paint: ToolPaint) {
    if (!enginePicked || !enginePaint) return;
    const stroke = repaintedStroke(enginePicked, paintChange(enginePaint.paint, paint), { textFrame: true });
    if (!stroke) return;
    setEngineRestyle(current => ({ annotationId: enginePicked.id, stroke, key: (current?.key ?? 0) + 1 }));
  }

  function tapNode(node: LocalNode) {
    openedNode.current = node;
    nodeWrite.current = nodeFieldWriter(node, () => latestNodes.current.find(entry => entry.id === node.id && !entry.deleted_at));
    setNodeTitle(node.title);
    setNodeLocation(node.location ?? "");
    setSelectedNodeId(node.id);
    cancelNoteEditing();
    setSheet("node");
  }

  const mediaCount = (nodeId: string) => media.filter((item) => item.node_id === nodeId).length;
  const noteCount = (nodeId: string) => notes.filter((note) => note.node_id === nodeId).length;
  const categoryCounts = nodeCategoryCounts(visibleNodes, nodeTypes, floorId);
  // A Category with no Nodes left falls back to all, so the list never sits empty for no reason.
  const activeNodeCategory =
    nodeCategory === "all" || categoryCounts.some((row) => row.id === nodeCategory) ? nodeCategory : "all";
  const nodeRows = nodeListRows(visibleNodes, nodeTypes, floorId, nodeSearch, activeNodeCategory)
    .map(row => ({ ...row, page: (positions.get(row.node.page_index) ?? 0) + 1 }))
    .sort((a, b) => a.page - b.page);

  // The plan keeps its room below a found Node until the Node sheet has slid
  // away, so the view is restored after the sheet, not under it mid-slide.
  const nodeSheetUp = sheet === "node" && Boolean(selectedNode);
  const [nodeSheetWasUp, setNodeSheetWasUp] = useState(nodeSheetUp);
  const [nodeSheetLeaving, setNodeSheetLeaving] = useState(false);
  if (nodeSheetUp !== nodeSheetWasUp) {
    setNodeSheetWasUp(nodeSheetUp);
    setNodeSheetLeaving(!nodeSheetUp);
  }
  useEffect(() => {
    if (!nodeSheetLeaving) return;
    // In case the slide never reports its end (it was cut short).
    const timer = setTimeout(() => setNodeSheetLeaving(false), SHEET.closeMs + 200);
    return () => clearTimeout(timer);
  }, [nodeSheetLeaving]);

  // Inside an open sheet, a first or last photo or note, a late place row, or
  // a changed count glides the rows and the sheet's top edge to their new
  // places instead of jumping (native collapse time, lib/motion.ts).
  const sheetShape =
    sheet === "node"
      ? [
          selectedNodeId,
          selectedMedia.length > 0,
          selectedNotes.length,
          Boolean(suiteOn && selectedNode && nodePlaceLine(selectedNode)),
        ].join(":")
      : sheet === "nodes"
        ? [nodeRows.length, categoryCounts.length > 1].join(":")
        : "";
  useLayoutGlide(sheetShape, reduceMotion, sheet ?? "");

  const browsePanel = nodeSheetUp ? "node" as const : sheet === "notes" ? "notes" as const : sheet === "nodes" ? "nodes" as const : null;
  const lastPanel = useRef(browsePanel);
  const shownPanel = browsePanel ?? lastPanel.current;
  const previousPanel = useRef(browsePanel);
  // The sheet's top edge glides when the next panel is a different height.
  useLayoutGlide(browsePanel && previousPanel.current ? browsePanel : "", reduceMotion, "browse");
  useEffect(() => {
    previousPanel.current = browsePanel;
    if (browsePanel) lastPanel.current = browsePanel;
  }, [browsePanel]);

  function openNodeList() {
    setNodeSearch("");
    setSheet("nodes");
  }

  // The dock stays live under the plan's sheets. A press there leaves the
  // open sheet through its own close first, the same path as a tap outside:
  // typed Tag, Location and note text are saved (or a discard is asked),
  // then the dock's action runs. The Record pill is not routed (it never
  // changes the sheet).
  function fromDock(action: () => void) {
    if (thread !== null && commentDismiss.current) return commentDismiss.current(action);
    if (sheet === "node" && selectedNode) return void leaveNode(action);
    if (sheet === "notes") return leaveNotesSaving(action);
    if (sheet === "mark" && markDismiss.current) return markDismiss.current(action);
    action();
  }

  function openFromList(node: LocalNode) {
    Keyboard.dismiss();
    goToPage(node.page_index);
    tapNode(node);
    setPlanFocus({ nodeId: node.id, key: Date.now() });
  }

  function tapPage(xPct: number, yPct: number) {
    if (tool === "node") {
      void addNodeAt(xPct, yPct);
      return;
    }
    setSelectedNodeId(null);
    setPickedMark(null);
  }

  function openNotes(target = selectedNodeId) {
    cancelNoteEditing();
    setNotesNodeId(target);
    setSheet("notes");
  }

  const save = saveStatus({ busy: syncBusy, error: syncError, pullFailures: pullFailures.length, pendingUploads });
  const saveColor = save.state === "ok" ? colors.ok : save.state === "failed" ? colors.danger : save.state === "offline" ? colors.warn : colors.inkMuted;
  const initials = avatarInitials(String(session.user.user_metadata?.full_name ?? session.user.user_metadata?.name ?? ""), session.user.email);
  const toolPaint = drawTool && drawTool !== "eraser" ? paintFor(drawTool, paints) : null;

  // Android Back: the newest layer first (Survey's useBackLayer), each closed
  // through the same path as a tap outside it, and only then the document.
  const markDismiss = useRef<((after?: () => void) => void) | null>(null);
  // Focus once the sheet has opened, never with autoFocus racing its slide.
  const distanceField = useFocusWhenOpen(calibrating);
  const calloutField = useFocusWhenOpen(annotations.draft !== null);
  const commentDismiss = useRef<((after?: () => void) => void) | null>(null);
  const backLayers: BackLayer[] = [
    { name: "popover", open: popover !== null, close: closePopover },
    { name: "page field", open: pageField !== null, close: () => { pageFieldOpen.current = false; setPageField(null); } },
    { name: "tool settings", open: toolSheet !== null, close: () => setToolSheet(null) },
    { name: "page scale", open: calibrating, close: () => setCalibrating(false) },
    { name: "text", open: annotations.draft !== null, close: () => annotations.setDraft(null) },
    { name: "comments", open: thread !== null, close: () => commentDismiss.current ? commentDismiss.current() : setThread(null) },
    { name: "markup", open: sheet === "mark", close: () => markDismiss.current ? markDismiss.current() : setSheet(null) },
    { name: "node", open: sheet === "node", close: () => void leaveNode(() => setSheet(null)) },
    { name: "notes", open: sheet === "notes", close: closeNotesSaving },
    { name: "sheet", open: sheet !== null && sheet !== "pages" && sheet !== "pdf", close: () => setSheet(null) },
    { name: "drawer", open: sheet === "pages", close: () => setSheet(null) },
    { name: "selection", open: Boolean(batch.gesture?.selected.length), close: () => batch.close?.() },
    { name: "selection", open: Boolean(selection), close: () => { setRotating(false); setPickedMark(null); } },
    // An armed tool is not a layer: Survey's Back closes a flyout, then a
    // sheet, then leaves the document (review 2, item 20).
  ];
  // One Back stack for the app (lib/backStack.ts): App's one listener closes
  // the newest sheet or dialog first (each Sheet is a layer of its own), then
  // calls this screen's Back, which closes the plan's own layers above in
  // order and only then leaves through handleBack, which stops and keeps a
  // live take first (finishKeptRecording). One press, one close.
  const back = useRef({ backLayers, leave: () => {} });
  back.current = { backLayers, leave: () => { if (!stoppingRecording) void handleBack(); } };
  useScreenBack(true, () => {
    runBack(back.current.backLayers, back.current.leave);
    return true;
  });

  // Survey's phone toasts hang under the lowest top bar (the tool strip
  // included, so a toast never covers its Save or Finish) and, in the
  // viewer, start right of the rail (ToastHost PHONE_TOP_CHROME_SELECTORS).
  const stripShown = tool === "node" || drawTray || Boolean(batch.controls)
    || Boolean(markPaint && !batch.gesture && !dirtyAdjustment);
  // The rail stands beside the plan in every layout; the Pages panel's scrim covers it.
  const railShown = sheet !== "pages";
  useEffect(() => { setToastChrome(viewerToastChrome(stripShown, railShown)); }, [stripShown, railShown]);
  const paletteShown = Boolean(activePage && floorId && !selection && !batch.gesture && !measuring && !counting && tool !== "node"
    && !pdfPlan && sheet === null && !toolSheet && !calibrating && !thread);
  const paletteRaised = Boolean(lastMove || recordingNotice || syncMessage);
  useEffect(() => () => setToastChrome(null), []);

  return (
    <SafeAreaView edges={["left", "right"]} style={styles.screen}>
      <View style={styles.grow} accessibilityElementsHidden={sheet === "pages"}
        importantForAccessibility={sheet === "pages" ? "no-hide-descendants" : "auto"}>
      {/* Reserve the same space as Undo and Redo so the page control stays centered. */}
      <View style={[styles.topBar, { paddingTop: insets.top }]}>
        <IconButton
          label="Back to documents"
          disabled={stoppingRecording || dirtyAdjustment}
          onPress={() => void handleBack()}
          style={styles.headerButton}
        >
          <SurveyIcon name="back" size={VIEWER.headerGlyph} color={colors.ink} />
        </IconButton>
        <View pointerEvents="none" style={styles.headerButton} />
        <View style={styles.pageNav}>
          <IconButton
            label="Previous page"
            disabled={viewPosition === 0 || dirtyAdjustment}
            onPress={() => goToPage(pages[viewPosition - 1].pageIndex)}
            style={[styles.pageArrow, { width: arrowWidth }]}
          >
            <SurveyIcon name="previous" size={VIEWER.headerGlyph} color={viewPosition === 0 || dirtyAdjustment ? colors.inkQuiet : colors.inkMuted} />
          </IconButton>
          {/* Survey's pill has two tap areas: the number opens a page field, the
              chevron opens the View card 9pt below it. */}
          <View ref={viewButton} collapsable={false} style={[styles.pageButton, { width: pillWidth }, dirtyAdjustment && styles.dim]}>
            {pageField !== null ? (
              <View style={styles.pageFieldRow}>
                <TextInput accessibilityLabel="Page number" autoFocus selectTextOnFocus keyboardType="number-pad" returnKeyType="go"
                  keyboardAppearance={theme} value={pageField} onChangeText={text => setPageField(text.replace(/\D/g, ""))} maxLength={String(pageCount).length}
                  // iOS's number pad has no return key, so a blur commits too (Survey's handlePageInputBlur).
                  onBlur={() => commitPageField(pageField)}
                  onSubmitEditing={() => commitPageField(pageField)}
                  style={[styles.pageText, styles.pageField]} />
                <Text style={styles.pageTotal}>/ {pageCount}</Text>
              </View>
            ) : (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={pageCount ? `Page ${viewPosition + 1} of ${pageCount}. Go to page` : "No visible pages"}
                disabled={dirtyAdjustment || pageCount < 2}
                accessibilityState={{ disabled: dirtyAdjustment || pageCount < 2 }}
                onPress={openPageField}
                hitSlop={{ top: 8, bottom: 8 }}
                style={({ pressed }) => [styles.pageNumber, pressed && styles.pressed]}
              >
                {/* Survey: the ordinal in text-1, "/ N" a step down in text-2. */}
                <Text numberOfLines={1} style={styles.pageText}>{pageCount ? pagePillParts(viewPosition, pageCount).current : "0"}
                  <Text style={styles.pageTotalInline}> / {pageCount ? pagePillParts(viewPosition, pageCount).total : "0"}</Text></Text>
              </Pressable>
            )}
            <View style={styles.pageDivider} />
            <Pressable accessibilityRole="button" accessibilityLabel="View" accessibilityState={{ expanded: popover?.kind === "view" }}
              disabled={!activePage} hitSlop={{ top: 8, bottom: 8, right: 9 }} onPress={() => openPopover("view", viewButton)}
              style={({ pressed }) => [styles.pageChevron, pressed && styles.pressed]}>
              <SurveyIcon name="down" size={11} color={colors.ink} />
            </Pressable>
          </View>
          <IconButton
            label="Next page"
            disabled={viewPosition >= pageCount - 1 || dirtyAdjustment}
            onPress={() => goToPage(pages[viewPosition + 1].pageIndex)}
            style={[styles.pageArrow, { width: arrowWidth }]}
          >
            <SurveyIcon name="next" size={VIEWER.headerGlyph} color={viewPosition >= pageCount - 1 || dirtyAdjustment ? colors.inkQuiet : colors.inkMuted} />
          </IconButton>
        </View>
        <IconButton label="Undo" disabled={engineOn ? !engineHistory.canUndo
          : Boolean(dirtyAdjustment || batch.gesture?.busy) || !annotations.history.undo.length}
          onPress={() => engineOn ? askEngineHistory("undo") : stepHistory("undo")} style={[styles.headerButton, { paddingLeft: 8 }]}>
          <SurveyIcon name="undo" size={VIEWER.undoGlyph} color={colors.ink} />
        </IconButton>
        <IconButton label="Redo" disabled={engineOn ? !engineHistory.canRedo
          : Boolean(dirtyAdjustment || batch.gesture?.busy) || !annotations.history.redo.length}
          onPress={() => engineOn ? askEngineHistory("redo") : stepHistory("redo")} style={[styles.headerButton, { paddingRight: 8 }]}>
          <SurveyIcon name="redo" size={VIEWER.undoGlyph} color={colors.ink} />
        </IconButton>
      </View>

      <View style={styles.body}>
        {/* Match Survey: keep the rail and page in place as properties change. */}
        <View pointerEvents="box-none" style={[styles.properties, batch.controls ? styles.batchInset : null]}>
      {batch.controls}
      {tool === "node" && <View style={styles.nodeSettings}>
        <Pressable accessibilityRole="button" accessibilityLabel="Category for new nodes" onPress={() => setSheet("category")}
          style={[styles.stripChip, styles.nodeChoice]}>
          <SurveyIcon name="category" size={16} color={newCategory?.color ?? colors.ink} />
          <Text numberOfLines={1} style={styles.stripTextSelected}>{newCategory?.name ?? "Choose category"}</Text>
          <SurveyIcon name="down" size={12} color={colors.inkMuted} />
        </Pressable>
      </View>}

      {/* Survey's tool strip: a 36px band under the header while a draw tool is chosen. */}
      {drawTray ? (
        <View key={measuring || counting || multiPoint ? tool : tool === "eraser" ? "eraser" : shapeTool ? "shape" : textTool ? "text" : "draw"}
          style={[styles.strip, styles.stripContent]}>
          {measuring && engineOn ? <PaintStrip tool="line" paint={measurePaint} change={setMeasurePaint}
            openColor={channel => setToolSheet({ panel: channel, entry: channel })}
            openSettings={() => setToolSheet(current => current?.entry === "settings" && !current.target ? null : { panel: "settings", entry: "settings" })}
            settingsOpen={toolSheet?.entry === "settings" && !toolSheet.target} /> : null}
          {(measuring && !engineOn) || counting ? <>
            {measuring ? <>
              {exact ? <Pressable accessibilityRole="button" accessibilityLabel="Save measurement"
                hitSlop={6} onPress={() => void saveMeasure()} style={styles.stripChip}>
                <Text style={styles.stripTextSelected}>Save</Text>
              </Pressable> : <Text style={styles.stripText}>{paperSize ? mode : "Preview only"}</Text>}
              <Pressable accessibilityRole="button" accessibilityLabel={mode === "Page scale" ? "Set scale" : "Copy measurement"}
                disabled={raw === null || (raw === 0 && mode !== "Angle")} hitSlop={6} style={[styles.stripChip, styles.stripChipSelected]}
                onPress={() => {
                  if (mode === "Page scale") setCalibrating(true);
                  else void Clipboard.setStringAsync(preview).catch(() => toast.error("Couldn’t copy measurement"));
                }}>
                <Text accessibilityLiveRegion="polite" style={styles.stripTextSelected}>{preview}</Text>
              </Pressable>
              {corners.length ? <>
                <Pressable accessibilityRole="button" accessibilityLabel="Undo measurement point" hitSlop={STRIP_SLOP}
                  onPress={() => setCorners(prev => prev.slice(0, -1))} style={styles.stripChip}>
                  <Text style={styles.stripText}>Undo</Text>
                </Pressable>
                <Pressable accessibilityRole="button" accessibilityLabel="Clear measurement" hitSlop={STRIP_SLOP}
                  onPress={() => setCorners([])} style={styles.stripChip}>
                  <Text style={styles.stripText}>Clear</Text>
                </Pressable>
              </> : null}
            </> : <Text style={styles.stripText}>Tap to add numbered text</Text>}
          </> : null}
          {/* On the engine page a shape's corners are the web's own (its handles finish it). */}
          {multiPoint && !engineOn ? <>
            <Text accessibilityLiveRegion="polite" style={styles.stripText}>{corners.length} points</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Finish shape" disabled={!canFinish} hitSlop={STRIP_SLOP}
              onPress={() => { if (canFinish) { annotations.create(tool, corners); setCorners([]); } }}
              style={[styles.stripChip, { opacity: canFinish ? 1 : 0.45 }]}>
              <Text style={styles.stripTextSelected}>Finish</Text>
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel="Undo point" disabled={!corners.length} hitSlop={STRIP_SLOP}
              onPress={() => setCorners(prev => prev.slice(0, -1))} style={styles.stripChip}>
              <Text style={styles.stripText}>Undo point</Text>
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel="Cancel shape" hitSlop={STRIP_SLOP}
              onPress={() => openTools(true, tool)} style={styles.stripChip}>
              <Text style={styles.stripText}>Cancel</Text>
            </Pressable>
          </> : null}
          {tool === "eraser" && <EraserStrip radius={eraserRadius} change={setEraserRadius}
            mode={eraserMode} changeMode={engineOn ? setEraserMode : undefined} />}
          {drawTool && !measuring && !counting && (!multiPoint || engineOn) && drawTool !== "eraser" && (
            <PaintStrip key={drawTool} tool={drawTool} paint={paintFor(drawTool, paints)}
              openColor={channel => setToolSheet({ panel: channel, entry: channel })}
              openSettings={() => setToolSheet(current => current?.entry === "settings" && !current.target ? null : { panel: "settings", entry: "settings" })}
              settingsOpen={toolSheet?.entry === "settings" && !toolSheet.target} textFrame={engineOn}
              change={paint => setPaints(prev => ({ ...prev, [drawTool]: paint }))} />
          )}
          {/* Survey: the "…" at the end of the eraser's strip opens its settings. */}
          {tool === "eraser" && !measuring && !counting ? (
            <Pressable accessibilityRole="button" accessibilityLabel="More eraser settings" hitSlop={11}
              onPress={() => setToolSheet({ panel: "settings", entry: "settings" })}
              style={({ pressed }) => [styles.stripMore, pressed && styles.pressed]}>
              <SurveyIcon name="moreHorizontal" size={16} color={colors.inkSoft} />
            </Pressable>
          ) : null}
        </View>
      ) : engineOn && enginePaint && enginePicked ? (
        <View key="engine-selection" style={[styles.strip, styles.stripContent]}>
          {/* Survey: with a mark picked the strip is that mark's (picked on the engine page). */}
          <PaintStrip key={enginePicked.id} tool={enginePaint.tool} paint={enginePaint.paint}
            openColor={channel => setToolSheet({ panel: channel, entry: channel, target: "selection" })}
            openSettings={() => setToolSheet(current => current?.target && current.entry === "settings" ? null : { panel: "settings", entry: "settings", target: "selection" })}
            settingsOpen={toolSheet?.target === "selection" && toolSheet.entry === "settings"}
            change={restyleEngineMark} textFrame />
        </View>
      ) : markPaint && !batch.gesture && !dirtyAdjustment ? (
        <View key="selection" style={[styles.strip, styles.stripContent]}>
          {/* Survey: with a mark picked the strip is that mark's, and its "…" opens the same panel on it. */}
          <PaintStrip key={adjusting!.mark.id} tool={markPaint.tool} paint={markPaint.paint}
            openColor={channel => setToolSheet({ panel: channel, entry: channel, target: "selection" })}
            openSettings={() => setToolSheet(current => current?.target && current.entry === "settings" ? null : { panel: "settings", entry: "settings", target: "selection" })}
            settingsOpen={toolSheet?.target === "selection" && toolSheet.entry === "settings"}
            change={paintSelected} />
        </View>
      ) : null}

        </View>
        {/* Survey's 36px phone rail: 28px glyph chips, the chosen one in accent ink only. */}
        <View style={styles.rail}>
          <ScrollView style={styles.grow} contentContainerStyle={styles.railContent} showsVerticalScrollIndicator={false}>
            <IconButton style={styles.railButton} label="Pan" disabled={dirtyAdjustment} active={tool === "pan"}
              onPress={() => { setTool("pan"); setDrawTray(false); }}>
              <SurveyIcon name="pan" size={VIEWER.railGlyph} color={tool === "pan" ? colors.accent : colors.inkSoft} />
            </IconButton>
            <IconButton style={styles.railButton} label="Select" active={tool === "select"} onPress={() => {
              setTool("select"); setDrawTray(false);
            }}>
              <SurveyIcon name="select" size={VIEWER.railGlyph} color={tool === "select" ? colors.accent : colors.inkSoft} />
            </IconButton>
            <View style={styles.railRule} />
            <IconButton style={styles.railButton} label="Draw" disabled={dirtyAdjustment} active={inkTool}
              onPress={() => openTools(inkTool, "pen")}>
              <SurveyIcon name="draw" size={VIEWER.railGlyph} color={inkTool ? colors.accent : colors.inkSoft} />
            </IconButton>
            <IconButton style={styles.railButton} label="Shapes" disabled={dirtyAdjustment} active={shapeTool}
              onPress={() => openTools(shapeTool, "rectangle")}>
              <SurveyIcon name="shapes" size={VIEWER.railGlyph} color={shapeTool ? colors.accent : colors.inkSoft} />
            </IconButton>
            <IconButton style={styles.railButton} label="Text" disabled={dirtyAdjustment} active={textTool}
              onPress={() => openTools(textTool, "text")}>
              <SurveyIcon name="text" size={VIEWER.railGlyph} color={textTool ? colors.accent : colors.inkSoft} />
            </IconButton>
            <IconButton style={styles.railButton} label="Measure" disabled={dirtyAdjustment} active={measuring || counting}
              onPress={() => openTools(measuring || counting, "measure")}>
              <SurveyIcon name="measure" size={VIEWER.railGlyph} color={measuring || counting ? colors.accent : colors.inkSoft} />
            </IconButton>
            {drawTray && <View style={styles.railGroup}>
              {group ? group.map(entry => railChoice(entry === "text" ? "Text box" : entry[0]!.toUpperCase() + entry.slice(1),
                entry === "text" ? "textBox" : entry, entry === tool, () => setTool(entry))) : <>
                {measures.map(([kind, icon]) => railChoice(kind, icon, measuring && kind === (engineOn ? measureKind : mode),
                  () => {
                    setCorners([]); setMeasureKind(kind); setTool("measure");
                    // The engine page asks for the known distance itself (the web's Set scale).
                    if (engineOn && kind === "Page scale") setEngineScaleAsk(current => ({ key: (current?.key ?? 0) + 1 }));
                  },
                  // The engine page measures without a scale too: its own chip asks for one.
                  !engineOn && !scale && kind !== "Page scale" && kind !== "Angle"))}
                {railChoice("Counter", "counter", counting, () => setTool("counter"))}
              </>}
            </View>}
            <View style={[styles.railRule, styles.railRuleShort]} />
            <IconButton style={styles.railButton} label="Place nodes" disabled={dirtyAdjustment} active={tool === "node"} onPress={() => { setTool(tool === "node" ? "pan" : "node"); setDrawTray(false); }}>
              <SurveyIcon name="node" size={VIEWER.railGlyph} color={tool === "node" ? colors.accent : colors.inkSoft} />
            </IconButton>
            {/* Survey's marker rail: the Categories as 24pt discs under the tool,
                one tap to arm, a second tap on the armed one to disarm, and
                "All" for the long list. None is the default node. */}
            {tool === "node" && nodeTypes.length > 0 ? <View style={styles.railGroup} accessibilityRole="radiogroup" accessibilityLabel="Category for new nodes">
              {[null, ...nodeTypes.slice(0, RAIL_CATEGORIES)].map(type => {
                const armed = (type?.id ?? null) === newNodeTypeId;
                return <Pressable key={type?.id ?? "none"} accessibilityRole="radio" accessibilityState={{ selected: armed }}
                  accessibilityLabel={type ? type.name : "No Category"} hitSlop={8}
                  onPress={() => setNewNodeTypeId(armed && type ? null : type?.id ?? null)}
                  style={({ pressed }) => [styles.railChoice, armed && styles.railChoiceArmed, pressed && styles.pressed]}>
                  {/* One icon for one thing: the rail draws the same pin as the plan. */}
                  {type ? <NodePin look={nodeTypeLook(type, type.icon_storage_path ? railIcons[type.icon_storage_path] ?? null : null)} size={22} />
                    : <View style={[styles.disc, { borderColor: DEFAULT_NODE_RING }]} />}
                </Pressable>;
              })}
              {nodeTypes.length > RAIL_CATEGORIES ? <Pressable accessibilityRole="button" accessibilityLabel={`All ${nodeTypes.length} Categories`}
                hitSlop={8} onPress={() => setSheet("category")} style={({ pressed }) => [styles.railChoice, pressed && styles.pressed]}>
                <Text style={styles.allText}>All</Text>
              </Pressable> : null}
            </View> : null}
          </ScrollView>
          {/* Survey's rail foot, top to bottom: Share (every export inside it),
              More, then your picture with the save-status dot at 4:30.
              Walkthru has no History yet (nothing writes drawing history). */}
          <View style={styles.railFoot}>
            <IconButton style={styles.railButton} label="Share or export" disabled={dirtyAdjustment} active={sheet === "share"}
              onPress={() => setSheet("share")}>
              <SurveyIcon name="share" size={VIEWER.railGlyph} color={sheet === "share" ? colors.accent : colors.inkSoft} />
            </IconButton>
            <View ref={moreButton} collapsable={false}>
              <IconButton style={styles.railButton} label="More document options" active={popover?.kind === "more"}
                onPress={() => openPopover("more", moreButton)}>
                <SurveyIcon name="more" size={VIEWER.railGlyph} color={popover?.kind === "more" ? colors.accent : colors.inkSoft} />
              </IconButton>
            </View>
            <View ref={statusButton} collapsable={false}>
              <Pressable accessibilityRole="button" accessibilityLabel={"Save status: " + save.word} hitSlop={8}
                onPress={() => openPopover("status", statusButton)} style={styles.avatar}>
                <Text style={styles.avatarText}>{initials}</Text>
                <View style={[styles.saveDot, { backgroundColor: saveColor }]} />
              </Pressable>
            </View>
          </View>
        </View>
        <View style={styles.grow}>
        {/* The floor's pages scroll in one column (PlanView `column`), and a
            page move glides down it; a floor switch fades. */}
        <PageGlide swapKey={`${floorId}`} order={0} group={floorId ?? ""}
          leavingProps={LEAVING_PAGE} style={styles.pageFade}>
        {!activePage ? <Text style={styles.emptyNote}>There are no visible pages on this floor.</Text> : engineOn && floorId && currentFloor?.active_asset_id ? <EnginePlanView
          key={`engine:${floorId}:${currentFloor.active_asset_id}`}
          userId={session.user.id}
          walkthroughId={walkthrough.id}
          floorId={floorId}
          assetId={currentFloor.active_asset_id}
          photo={enginePhoto}
          sheets={pages}
          pageIndex={pageIndex}
          nodes={visibleNodes}
          nodeTypes={nodeTypes}
          iconUrls={railIcons}
          marks={annotations.all}
          marksHidden={hideMarks}
          tool={bridgeToolOf(tool, measureKind)}
          nodeTypeId={newNodeTypeId}
          penOnly={drawMode === "pen"}
          readOnly={walkthrough.owner_id !== session.user.id || Boolean(walkthrough.archived_at)}
          darkPages={darkPagesOn && pageLook.darkPages && enginePhoto === false}
          thinLines={thinLinesOn && enginePhoto === false ? pageLook.thinLines : "off"}
          paper={bridgePaperOf(paper)}
          footInset={paletteShown ? (paletteRaised ? 56 : 8) + PINNED_BAR_HEIGHT : 0}
          styles={bridgeStylesOf(paints, eraserRadius, eraserMode, measurePaint)}
          focusMark={engineMarkFocus}
          measureScale={engineScaleAsk}
          selectMultiple={engineLassoAsk}
          restyle={engineRestyle}
          adds={engineAdds}
          onMarksSelected={ids => setEnginePickId(ids.length === 1 ? ids[0]! : null)}
          selectedNodeId={selectedNodeId}
          jump={pageJump}
          focus={nodeSheetUp || nodeSheetLeaving ? planFocus : null}
          history={engineHistoryAsk}
          onTapNode={nodeId => { const node = engineNode(nodeId); if (node) tapNode(node); }}
          onPlaceNode={placeEngineNode}
          onMoveNode={moveEngineNode}
          onDeleteNode={deleteEngineNode}
          onRestoreNode={restoreEngineNode}
          onCommentMark={commentOnEngineMark}
          onCountTap={countOnEngine}
          onMutateMarks={mutateEngineMarks}
          onCurrentPage={setViewPage}
          onHistoryState={setEngineHistory}
          onHaptic={kind => { if (kind === "light") haptics.light(); }}
          onFallback={reason => setEngineOff(reason)}
          zoomControls={zoomControls}
        /> : <PlanView
          detailScope={floorId && currentFloor?.active_asset_id && sheet !== "pdf"
            ? { userId: session.user.id, walkthroughId: walkthrough.id, floorId, assetId: currentFloor.active_asset_id }
            : undefined}
          paper={paper}
          darkPages={darkPagesOn && pageLook.darkPages && photoPlanKnown(photoLookup, floorId) === false}
          thinLines={thinLinesOn && photoPlanKnown(photoLookup, floorId) === false ? pageLook.thinLines : "off"}
          key={`${floorId}:${currentFloor?.active_asset_id}`}
          sheet={activePage}
          column={planColumn}
          zoomControls={zoomControls}
          uploading={uploading}
          onUpload={() => void startPlanUpload()}
          paint={drawTool && drawTool !== "eraser" && !measuring && !counting ? paints[drawTool] : undefined}
          eraserRadius={eraserRadius} drawTool={drawTool} corners={corners} paperSize={paperSize ?? undefined}
          marks={hideMarks ? NO_MARKS : annotations.visible}
          onDraw={(points, width, height, zoom, drawnPage) => {
            // A stroke begun on another page waits for that page to be the one in use.
            if (drawnPage !== pageIndex) return;
            if (counting) {
              if (points[0]) annotations.count(points[0], width / zoom, height / zoom);
              return;
            }
            if (measuring || multiPoint) {
              if (measuring) setAspect(height / width);
              const point = points[points.length - 1];
              if (point) setCorners(prev => {
                if (measuring && !boundary && mode !== "Polylength" && prev.length === (mode === "Angle" ? 3 : 2)) return [point];
                const last = prev[prev.length - 1];
                return prev.length >= MAX_MARK_POINTS - 1 || (last?.xPct === point.xPct && last.yPct === point.yPct)
                  ? prev : [...prev, point];
              });
              return;
            }
            if (drawTool) annotations.draw(drawTool, points, width, height, zoom, eraserRadius);
            if (textTool) setCallout("");
          }}
          floorId={floorId}
          pageIndex={pageIndex}
          nodes={pageNodes}
          nodeTypes={nodeTypes}
          selectedNodeId={pageSelection?.id ?? null}
          onTapPage={tapPage}
          pickMark={hideMarks ? undefined : annotations.pick}
          batch={batch.gesture}
          adjustment={selection ? {
            mark: selection.mark,
            readOnly: !adjusting,
            rotating,
            endRotation: () => setRotating(false),
            onChange: changed => {
              if (adjusting && activeAdjustment.current === adjusting) setChangedAdjustment(changed ? adjusting : null);
            },
            save: saveSelected,
            close: () => setPickedMark(current => current === selection ? null : current),
            barHidden: toolSheet !== null || markMenu !== null,
            actions: {
              comment: () => commentOn(selection.mark),
              duplicate: annotations.canEdit(selection.mark) ? () => void runMarkAction(() => annotations.duplicate(selection.mark)) : undefined,
              // Survey never asks before a delete: it runs, and Undo is in the top bar.
              remove: annotations.canEdit(selection.mark) && !selection.mark.stroke.locked
                ? () => void runMarkAction(() => annotations.remove(selection.mark)) : undefined,
              more: at => openMarkMenu(false, at),
              tap: () => tapMark(selection.mark, true),
            },
          } : undefined}
          onSelectMark={(tool === "select" || tool === "pan") && sheet === null && !dirtyAdjustment && !cameraOpen && !pdfPlan ? mark => {
            setRotating(false);
            tapMark(mark, pickedLive?.id === mark.id);
            setPickedMark(current => current?.mark.id === mark.id && current.mark.version === mark.version ? current : { scope: markScope, mark });
          } : undefined}
          onLongPressMark={(tool === "select" || tool === "pan") && sheet === null && !dirtyAdjustment && !cameraOpen && !pdfPlan ? mark => {
            haptics.light();
            setPickedMark({ scope: markScope, mark });
            openMarkMenu(false);
          } : undefined}
          panOnly={tool === "pan"}
          penOnly={drawMode === "pen"}
          placingPins={tool === "node"}
          revision={planRevision}
          onTapNode={tapNode}
          onMoveNode={(node, xPct, yPct) => void moveNode(node, xPct, yPct)}
          focus={nodeSheetUp || nodeSheetLeaving ? planFocus : null}
        />}
        </PageGlide>
        {paletteShown &&
          <DrawingPalette eraserRadius={eraserRadius} pins={pinStore.pins} choosePin={choosePin} manage={() => setSheet("pins")} tool={drawTool} paints={paints}
            raised={paletteRaised} />}
        {/* Survey's "Marks hidden · Show" while the View card hides the marks. */}
        {hideMarks && activePage ? <MarksHiddenChip bottom={marksHiddenBottom(paletteShown ? (paletteRaised ? 56 : 8) : null)}
          show={() => setHideMarks(false)} /> : null}
        {syncError || pullFailures.length ? (
          <Pressable accessibilityRole="button" accessibilityLiveRegion="polite"
            disabled={syncBusy || dirtyAdjustment} onPress={() => void runSync()}
            style={styles.syncRetry}>
            <Text style={styles.noticeText}>
              {syncError ?? `Couldn’t refresh ${pullFailures.join(" or ")}. Showing saved data.`} · {syncBusy ? "Syncing…" : "Retry"}
            </Text>
          </Pressable>
        ) : null}
        </View>
        {/* Over the plan, not above it, so the plan does not jump when it comes and goes. */}
        {lastMove ? (
          <View style={[styles.notice, styles.undoNotice]}>
            <Text style={[styles.noticeText, styles.grow]} numberOfLines={1}>
              Moved {lastMove.tag}.
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Undo moving ${lastMove.tag}`}
              hitSlop={10}
              onPress={() => void undoLastMove()}
              style={({ pressed }) => [styles.undoButton, pressed && styles.pressed]}
            >
              <Text style={styles.undoText}>Undo</Text>
            </Pressable>
          </View>
        ) : tool === "node" || syncMessage || recordingNotice ? (
          <View style={styles.notice}>
            <Text style={styles.noticeText} numberOfLines={2}>
              {tool === "node"
                ? `Tap the plan to place a ${newCategory ? newCategory.name : "node"}.`
                : recordingNotice ?? syncMessage}
            </Text>
          </View>
        ) : null}
      </View>

      </View>
      <PinnedTools visible={sheet === "pins"} bottomInset={sheetDock} store={pinStore} choose={choosePin} close={() => setSheet(null)}
        current={drawTool && !measuring && !counting ? preset(drawTool, paints, eraserRadius) : undefined} />
      {pdfPlan ? <PdfPlanPreview plan={pdfPlan} onReady={(preview) => {
        if (pendingPreview.current !== pdfPlan) return;
        pendingPreview.current = null;
        setPdfPlan(null);
        void completePlanUpload(pdfPlan, preview);
      }} onError={() => {
        if (pendingPreview.current !== pdfPlan) return;
        finishUpload();
        toast.error("Couldn’t prepare the PDF preview.");
      }} /> : null}

      {paperSize === undefined && (measuring || annotations.visible.some(mark => mark.stroke.measure)) &&
        floorId && currentFloor?.active_asset_id && activePage && !activePage.blank ? (
        <MeasurePageSize key={paperKey} scope={{ userId: session.user.id, walkthroughId: walkthrough.id, floorId,
          assetId: currentFloor.active_asset_id }} pageIndex={pageIndex} sourcePageIndex={activePage.sourcePageIndex ?? pageIndex}
          onResult={size => setPaperSizes(prev => ({ ...prev, [paperKey]: size }))} />
      ) : null}
      {sheet !== "pdf" && floorId && currentFloor?.active_asset_id && activePage && !activePage.blank ? (
        <SavedPdfPage key={pdfScope + ":" + pageIndex + ":" + (activePage.sourcePageIndex ?? pageIndex)}
          scope={{ userId: session.user.id, walkthroughId: walkthrough.id, floorId, assetId: currentFloor.active_asset_id }}
          page={activePage} onReady={uri => showPreview(pageIndex, uri)}
          onFailure={() => setSyncMessage("Couldn’t refresh PDF edits. Tap your picture and choose Retry now.")} />
      ) : null}
      {sheet === "pdf" && floorId && currentFloor?.active_asset_id && pdfStart >= 0 ? (
        <PdfSheetEditor key={pdfScope} scope={{ userId: session.user.id, walkthroughId: walkthrough.id,
          floorId, assetId: currentFloor.active_asset_id }} pages={pdfPages} start={pdfStart}
          saveMarkup={canStartBatch && pdfPages[pdfStart]?.pageIndex === pageIndex ? annotations.saveMarkup : undefined}
          initialReading={readText} preview={showPreview} close={() => { setReadText(false); setSheet(null); }} />
      ) : null}
      {/* Kept mounted after close, so the sheet slides away instead of vanishing. */}
      {lastThread.current && <MarkComments key={JSON.stringify(lastThread.current)} visible={thread !== null}
        target={lastThread.current} close={() => setThread(null)} dismissRef={commentDismiss} bottomInset={sheetDock} />}
      <MarkTextSheet key={selectedMark ? selectedMark.id + ":" + selectedMark.version : "none"}
        mark={selectedMark && selectedMark.stroke.text && annotations.canUpdate(selectedMark) ? selectedMark : null}
        dismissRef={markDismiss} bottomInset={sheetDock} update={annotations.update}
        // Closing it leaves the mark selected in place, as in Survey.
        close={() => setSheet(current => current === "mark" ? null : current)} />
      {/* Survey's mark menu (useAnnotationContextMenu, phone rows): 44pt rows by the mark. */}
      <Popover anchor={markMenu} placement={markMenu && markMenu.y > screenHeight / 2 ? "above" : "below"} width={232}
        label="Markup actions" onClose={() => { markMenuExit.closing(); setMarkMenu(null); }} onExited={markMenuExit.run} scroll>
        {pickedLive ? (() => {
          const mark = pickedLive;
          const editable = annotations.canEdit(mark) && !mark.stroke.locked;
          const updatable = editable && annotations.canUpdate(mark);
          const orders = annotations.visible.filter(other => other.id !== mark.id && !other.deleted_at).map(other => other.stroke.stackOrder ?? 0);
          const own = mark.stroke.stackOrder ?? 0;
          const restack = (stackOrder: number) => markMenuThen(() => void runMarkAction(() => annotations.update(mark, { ...mark.stroke, stackOrder })));
          return <>
            {updatable && mark.stroke.text ? <MenuRow icon="edit" label="Edit text" onPress={() => markMenuThen(() => openMarkMenu(true))} /> : null}
            <MenuRow icon={<MessageSquare size={16} color={colors.inkSoft} strokeWidth={1.5} />} label="Comment" onPress={() => markMenuThen(() => commentOn(mark))} />
            {editable ? <MenuRow icon="duplicate" label="Duplicate" onPress={() => markMenuThen(() => void runMarkAction(() => annotations.duplicate(mark)))} /> : null}
            {updatable && !mark.stroke.text ? <MenuRow icon={<RotateCw size={16} color={colors.inkSoft} strokeWidth={1.5} />} label="Rotate"
              onPress={() => markMenuThen(() => setRotating(true))} /> : null}
            {updatable && canStartBatch && batchEligible(mark) ? <MenuRow icon="select" label="Select more" onPress={() => markMenuThen(() => beginBatch(mark))} /> : null}
            {editable ? <MenuRow icon="trash" label="Delete" danger onPress={() => markMenuThen(() => void runMarkAction(() => annotations.remove(mark)))} /> : null}
            {updatable ? <>
              <MenuRule />
              <MenuRow icon={<BringToFront size={16} color={colors.inkSoft} strokeWidth={1.5} />} label="Bring to front"
                disabled={!orders.some(order => order >= own)} onPress={() => restack(Math.max(own, ...orders) + 1)} />
              <MenuRow icon={<SendToBack size={16} color={colors.inkSoft} strokeWidth={1.5} />} label="Send to back"
                disabled={!orders.some(order => order <= own)} onPress={() => restack(Math.min(own, ...orders) - 1)} />
            </> : null}
            <MenuRule />
            <MenuRow icon="spaces" label="More tools on web" onPress={() => markMenuThen(() => { setPickedMark(null); setSheet("webTools"); })} />
            {!editable ? <MenuRow icon="lock" label={mark.stroke.locked ? "Locked markup" : "View only on this device"} disabled onPress={() => undefined} /> : null}
          </>;
        })() : null}
      </Popover>
      <Sheet visible={sheet === "share"} bottomInset={sheetDock} title="Share or export" onClose={() => setSheet(null)}>
        {sheet === "share" ? <ShareExportActions walkthrough={walkthrough} userId={session.user.id} /> : null}
      </Sheet>
      <Sheet visible={sheet === "webTools"} bottomInset={sheetDock} title="More tools on web" onClose={() => setSheet(null)}>
        {sheet === "webTools" ? (
          <WebToolsActions key={JSON.stringify([session.user.id, walkthrough.id, savingForWeb, floorId, pageIndex, markScope])}
            target={activePage && floorId ? { floorId, name: currentFloor?.name, assetId: currentFloor?.active_asset_id,
              pageIndex, number: position + 1, count: pageCount } : undefined}
            userId={session.user.id} walkthroughId={walkthrough.id} waitForWrites={annotations.waitForWrites}
            saving={savingForWeb} />
        ) : null}
      </Sheet>
      {/* Survey's More: a popover of 44pt rows beside the rail foot, never a sheet. */}
      <Popover anchor={popover?.kind === "more" ? popover.anchor : null} placement="right" width={248}
        label="More document options" onClose={closePopover} onExited={popoverExit.run} scroll>
        {/* Survey's own pictures for these two (pencilMode.js): a pointing hand, a pencil. */}
        <MenuHeading>Annotate with</MenuHeading>
        <MenuRow icon="touchDraw" label="Pencil or Touch" checked={drawMode === "touch"} onPress={() => { closePopover(); chooseDrawMode("touch"); }} />
        <MenuRow icon="pencilOnly" label="Stylus only" checked={drawMode === "pen"} onPress={() => { closePopover(); chooseDrawMode("pen"); }} />
        <MenuRule />
        <MenuRow icon="insert" label="Pinned tools" disabled={dirtyAdjustment} onPress={() => closePopoverThen(() => setSheet("pins"))} />
        {canStartBatch && !hideMarks ? <MenuRow icon="select" label="Select multiple marks" onPress={() => engineOn
          // The engine page picks several with the web's Select lasso (a finger drag picks, not pans).
          ? closePopoverThen(() => { setDrawTray(false); setTool("select"); setEngineLassoAsk(current => ({ key: (current?.key ?? 0) + 1 })); })
          : closePopoverThen(beginBatch)} /> : null}
        {currentFloor?.active_asset_id && pdfStart >= 0 ? <MenuRow icon="textBox" label="PDF text and shapes"
          disabled={Boolean(dirtyAdjustment || recording || savingForWeb)} onPress={() => closePopoverThen(() => { setReadText(false); setSheet("pdf"); })} /> : null}
        <MenuRow icon="spaces" label="More tools on web" disabled={dirtyAdjustment} onPress={() => closePopoverThen(() => setSheet("webTools"))} />
        <MenuRow icon="plus" label={uploading ? "Uploading floor plan…" : "Upload floor plan"} disabled={uploading || dirtyAdjustment}
          onPress={() => closePopoverThen(() => void startPlanUpload())} />
        {hasOtherFloor ? <>
          <MenuRule />
          <MenuHeading>Floor plans</MenuHeading>
          {floors.map(floor => <MenuRow key={floor.id} icon="pages" label={floor.name} checked={floor.id === floorId}
            disabled={dirtyAdjustment && floor.id !== floorId}
            onPress={() => closePopoverThen(() => { if (floor.id !== floorId) switchFloor(floor.id); })} />)}
        </> : null}
      </Popover>
      {/* Survey's phone View card: min(264, screen - 16) wide, 6pt under the
          top bar (the 28pt pill sits 8pt and a hairline above its foot), centred on the
          pill. A pick leaves it open. */}
      <Popover anchor={popover?.kind === "view" ? popover.anchor : null} width={viewCardWidth(screenWidth)} gap={15}
        label="View options" onClose={closePopover} onExited={popoverExit.run} scroll>
        <ViewCard percent={zoomPercent} minPercent={zoomMin} fit={fit} paper={paper}
          zoom={percent => {
            // The step's own landing tells which Fit it shows (in the column
            // 100% is fit width, and fit page can be less).
            const controls = zoomControls.current;
            const landed = controls?.fitAfter ? controls.fitAfter(percent, fit) : percent === 100 ? "page" : null;
            controls?.apply(percent);
            setZoomPercent(percent);
            setFit(landed);
          }}
          chooseFit={target => {
            zoomControls.current?.apply(target);
            setFit(target);
            setZoomPercent(zoomControls.current?.percentOf?.(target) ?? zoomPercent);
          }}
          choosePaper={setPaper} hideMarks={hideMarks}
          toggleMarks={() => { setHideMarks(!hideMarks); setPickedMark(null); }}
          thinLines={pageLook.thinLines} pickThinLines={thinLinesOn ? pageLook.setThinLines : undefined}
          darkPages={pageLook.darkPages}
          toggleDarkPages={darkPagesOn ? () => pageLook.setDarkPages(!pageLook.darkPages) : undefined} />
      </Popover>
      <Popover anchor={popover?.kind === "status" ? popover.anchor : null} placement="right" width={248} label="Save status" onClose={closePopover} onExited={popoverExit.run}>
        <View style={styles.statusHead}>
          <View style={[styles.statusDot, { backgroundColor: saveColor }]} />
          <Text style={styles.statusWord}>{save.word}</Text>
        </View>
        <Text style={styles.statusSentence}>{[save.sentence,
          planCoverage && planCoverage.cached < planCoverage.total ? `${planCoverage.cached}/${planCoverage.total} plan pages saved for offline.` : null,
        ].filter(Boolean).join(" ")}</Text>
        <MenuRule />
        <MenuRow icon="sync" label={syncBusy ? "Syncing…" : "Retry now"} disabled={syncBusy || dirtyAdjustment}
          onPress={() => closePopoverThen(() => void runSync())} />
      </Popover>
      <ToolSettingsSheet tool={toolSheet?.target ? (engineOn ? enginePaint : sheetPaint)?.tool ?? null : toolSheet && measuring && engineOn ? "line" : toolSheet && drawTool && !measuring && !counting ? drawTool : null}
        panel={toolSheet?.panel ?? "settings"} paint={toolSheet?.target ? (engineOn ? enginePaint : sheetPaint)?.paint ?? null : measuring && engineOn ? measurePaint : toolPaint}
        eraserRadius={eraserRadius} changeEraser={setEraserRadius}
        change={paint => {
          if (toolSheet?.target) {
            if (engineOn) restyleEngineMark(paint);
            else paintSelected(paint);
          }
          else if (measuring && engineOn) setMeasurePaint(paint);
          else if (drawTool && drawTool !== "eraser") setPaints(prev => ({ ...prev, [drawTool]: paint }));
        }}
        setPanel={panel => setToolSheet(current => !current ? null : panel === "settings" && current.entry !== "settings" ? null : { ...current, panel })}
        onClose={() => setToolSheet(null)} bottomInset={sheetDock} textFrame={engineOn}
        eraserMode={eraserMode} changeEraserMode={engineOn ? setEraserMode : undefined}
        measure={!toolSheet?.target && measuring && engineOn} />
      <Sheet visible={calibrating} bottomInset={sheetDock} title="Page scale" onClose={() => setCalibrating(false)}
        footer={<Button label="Apply scale" kind="primary" disabled={!validScale} onPress={() => {
          if (!validScale || !raw) return;
          setScaleByPage(prev => ({ ...prev, [paperKey]: { unit, unitsPerWidth: dimension / raw, calibration: { points: corners, dimension } } }));
          setCalibrating(false);
          setCorners([]);
          setMeasureKind("Length");
        }} />}>
        <Text style={styles.sheetNote}>Enter the known distance between the points. Each saved measurement keeps its scale. Preview only means the paper size is unavailable.</Text>
        <TextInput ref={distanceField} accessibilityLabel="Known distance" value={distance} onChangeText={setDistance}
          keyboardType="decimal-pad" placeholder="Distance" placeholderTextColor={colors.inkMuted}
          style={{ minHeight: 44, color: colors.ink }} />
        <Segmented label="Unit" value={unit} options={[{ value: "ft", label: "Feet" }, { value: "m", label: "Meters" }] as const} onChange={setUnit} />
      </Sheet>
      <Sheet visible={annotations.draft !== null} bottomInset={sheetDock} title={tool === "text" ? "Text" : "Callout"} onClose={() => annotations.setDraft(null)}
        footer={<Button label={tool === "text" ? "Add text" : "Add callout"} kind="primary" disabled={!callout.trim()} onPress={() => {
          if (!annotations.draft) return;
          annotations.create(tool === "text" ? "text" : "callout", annotations.draft, callout.trim());
          annotations.setDraft(null);
        }} />}>
        <TextInput accessibilityLabel={tool === "text" ? "Text content" : "Callout text"} value={callout} onChangeText={setCallout}
          ref={calloutField} multiline maxLength={4000} placeholder={tool === "text" ? "Enter text" : "Callout text"} placeholderTextColor={colors.inkMuted}
          style={{ minHeight: 64, color: colors.ink }} />
      </Sheet>

      {trackerOn ? <TrackerCard walkthroughId={walkthrough.id} recording={recording} /> : null}

      {/* Survey's phone dock: a 36px band with a glyph button on each side and
          the pill in the middle. Walkthru's right side is Record: the field
          app's main job, so it keeps its words. */}
      <View style={[styles.bottomBar, { height: dockHeight(insets.bottom), paddingBottom: dockHeight(insets.bottom) - VIEWER.dockBar + 3 }]}>
        <View style={styles.dockSide}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="All nodes"
            disabled={dirtyAdjustment}
            hitSlop={7}
            onPress={() => fromDock(openNodeList)}
            style={({ pressed }) => [styles.notesButton, dirtyAdjustment && styles.dim, pressed && styles.pressed]}
          >
            <SurveyIcon name="nodes" size={VIEWER.dockGlyph} color={colors.ink} />
          </Pressable>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={sheet === "pages" ? "Close panel" : tab}
          accessibilityState={{ expanded: sheet === "pages" }}
          accessibilityHint="Search, bookmarks, notes, media, audio and summary"
          disabled={dirtyAdjustment}
          hitSlop={7}
          onPress={() => fromDock(() => setSheet(current => current === "pages" ? null : "pages"))}
          style={({ pressed }) => [styles.categoryPill, dirtyAdjustment && styles.dim, pressed && styles.pressed]}
        >
          <SurveyIcon name={tabIcon[tab]} size={VIEWER.dockGlyph} color={colors.ink} />
          <Text style={styles.categoryText}>{tab}</Text>
          <SurveyIcon name="down" size={12} color={colors.inkMuted} />
        </Pressable>

        <View style={[styles.dockSide, styles.dockSideEnd]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={recording ? "Stop recording" : "Start recording"}
            disabled={startingRecording || stoppingRecording}
            hitSlop={7}
            onPress={recording ? stopRecording : startRecording}
            style={({ pressed }) => [
              styles.recordPill,
              recording && styles.recordPillOn,
              pressed && (recording ? styles.recordPillOnPressed : styles.pressed),
              (startingRecording || stoppingRecording) && styles.dim,
            ]}
          >
            <RecordLevel recorder={activeRecording?.recorder ?? null} />
            <Text style={styles.recordText} numberOfLines={1}>
              {stoppingRecording
                ? "Stopping…"
                : recording
                  ? `${formatElapsed(elapsedMs)}  Stop`
                  : startingRecording
                    ? "Starting…"
                    : "Record"}
            </Text>
          </Pressable>
        </View>
      </View>

      {/* One sheet for a Node, its Notes and the Nodes list: moving between them
          swaps the content with a 200ms fade while the sheet and the dim stay put
          (Survey's panel to panel). */}
      <Sheet
        visible={browsePanel !== null}
        bottomInset={sheetDock}
        onExited={() => setNodeSheetLeaving(false)}
        title={shownPanel === "node" ? (selectedNode ? selectedNode.title : "Node")
          : shownPanel === "notes" ? (noteTargetMissing ? "Unavailable · Copy your draft" : selectedNoteId ? `Edit note · ${noteNode?.title ?? "Walkthrough"}` : noteNode ? `Notes · ${noteNode.title}` : "Notes")
          : `Nodes · ${nodeListRows(visibleNodes, nodeTypes, floorId).length}`}
        onClose={shownPanel === "node" ? () => void leaveNode(() => setSheet(null))
          : shownPanel === "notes" ? closeNotesSaving : () => setSheet(null)}
        onDone={shownPanel === "notes" ? closeNotesSaving : undefined}
        footer={shownPanel === "node" ? (
          <>
            <Button label="Add media" onPress={() => void leaveNode(chooseMediaSource)} icon={<Camera size={16} color={colors.ink} />} style={styles.grow} />
            <Button label="Note" onPress={() => void leaveNode(openNotes)} icon={<StickyNote size={16} color={colors.ink} />} style={styles.grow} />
            <Button label="Delete" kind="dangerQuiet" onPress={() => void confirmDeleteSelectedNode()} style={styles.grow} />
          </>
        ) : shownPanel === "notes" ? (
          <>
            <Button
              label={selectedNoteId ? "Save" : "Add note"}
              kind="primary"
              onPress={() => void saveNote()}
              disabled={savingNote || formattedNote || !noteText.trim()}
              style={styles.grow}
            />
            <IconButton label="Paste" disabled={savingNote || formattedNote} onPress={() => void pasteNoteText()}>
              <ClipboardPaste size={19} color={colors.ink} strokeWidth={1.75} />
            </IconButton>
            <IconButton label="Copy" disabled={!noteText.trim()} onPress={() => void copySelectedNote()}>
              <Copy size={19} color={colors.ink} strokeWidth={1.75} />
            </IconButton>
            {selectedNoteId ? (
              <IconButton label="Delete note" disabled={savingNote} onPress={() => void confirmDeleteSelectedNote()}>
                <Trash2 size={19} color={colors.danger} strokeWidth={1.75} />
              </IconButton>
            ) : null}
          </>
        ) : undefined}
      >
        <FadeSwap swapKey={shownPanel ?? ""}>
        {shownPanel === "node" ? <>
            <SectionLabel>Tag</SectionLabel>
            <TextInput
              accessibilityLabel="Tag"
              editable={!closingNode}
              maxLength={200}
              value={nodeTitle}
              onChangeText={setNodeTitle}
              onBlur={() => void saveNodeFields()}
              onSubmitEditing={() => void saveNodeFields()}
              placeholder="Tag, such as C-1-01"
              placeholderTextColor={colors.inkMuted}
              keyboardAppearance={theme}
              style={styles.input}
            />
            {selectedNode ? (
              <CategoryChips
                label="Category"
                nodeTypes={nodeTypes}
                selectedId={selectedNode.node_type_id}
                onSelect={(nodeTypeId) => void setSelectedNodeCategory(nodeTypeId)}
              />
            ) : null}
            {selectedMedia.length > 0 ? (
              <>
                <SectionLabel>Media · {selectedMedia.length}</SectionLabel>
                <MediaStrip media={selectedMedia} />
              </>
            ) : null}
            {suiteOn && selectedNode && nodePlaceLine(selectedNode) ? (
              <>
                <SectionLabel>Building, Wing, Floor</SectionLabel>
                <Text style={styles.placeLine}>{nodePlaceLine(selectedNode)}</Text>
              </>
            ) : null}
            {suiteOn ? (
              <>
                <SectionLabel>Location</SectionLabel>
                <TextInput
                  accessibilityLabel="Location"
                  editable={!closingNode}
                  value={nodeLocation}
                  onChangeText={setNodeLocation}
                  onBlur={() => void saveNodeFields()}
                  onSubmitEditing={() => void saveNodeFields()}
                  placeholder="Room or area"
                  placeholderTextColor={colors.inkMuted}
                  keyboardAppearance={theme}
                  maxLength={200}
                  style={styles.input}
                />
              </>
            ) : null}
            {selectedNotes.length > 0 ? (
              <>
                <SectionLabel>Notes</SectionLabel>
                {selectedNotes.map((note) => (
                  <Pressable
                    key={note.id}
                    onPress={() => void leaveNode(() => {
                      setNotesNodeId(note.node_id);
                      selectNoteForEditing(note);
                      setSheet("notes");
                    })}
                    style={({ pressed }) => [styles.noteRow, pressed && styles.pressed]}
                  >
                    <Text numberOfLines={3} style={styles.noteText}>{notePreview(noteShownText(note.text))}</Text>
                  </Pressable>
                ))}
              </>
            ) : null}
        </> : shownPanel === "notes" ? <>
            {formattedNote ? <Text style={styles.sheetNote}>This note has formatting from the web. Edit it on the web to keep it.</Text> : null}
            <TextInput
              multiline
              editable={!savingNote && !formattedNote}
              value={noteText}
              onChangeText={text => { noteRevision.current++; setNoteText(text); }}
              placeholder={noteTargetMissing ? "Copy your draft before closing" : noteNode ? `A note for ${noteNode.title}` : "A note for the whole walkthrough"}
              placeholderTextColor={colors.inkMuted}
              keyboardAppearance={theme}
              style={[styles.input, styles.noteInput]}
            />
            {!noteTargetMissing && !noteNode && walkthroughMedia.length > 0 ? (
              <>
                <SectionLabel>Walkthrough media · {walkthroughMedia.length}</SectionLabel>
                <MediaStrip media={walkthroughMedia} />
              </>
            ) : null}
            {notes.length > 0 ? <SectionLabel>All notes</SectionLabel> : null}
            {notes.map((note) => {
              const node = nodes.find((n) => n.id === note.node_id);
              return (
                <Pressable
                  key={note.id}
                  disabled={savingNote}
                  onPress={() => selectNoteForEditing(note)}
                  style={({ pressed }) => [
                    styles.noteRow,
                    selectedNoteId === note.id && styles.noteRowSelected,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text style={styles.noteWhere}>{node ? node.title : "Whole walkthrough"}</Text>
                  <Text numberOfLines={3} style={styles.noteText}>{notePreview(noteShownText(note.text))}</Text>
                </Pressable>
              );
            })}
        </> : <>
            {/* Survey's list search: a search icon inside and an × to clear, on both platforms. */}
            <View style={styles.searchField}>
              <SurveyIcon name="search" size={16} color={colors.inkMuted} />
              <TextInput
                value={nodeSearch}
                onChangeText={setNodeSearch}
                placeholder="Find a Tag, Category or Location"
                placeholderTextColor={colors.inkMuted}
                keyboardAppearance={theme}
                autoCorrect={false}
                autoCapitalize="none"
                accessibilityLabel="Find a node"
                style={styles.searchInput}
              />
              {nodeSearch ? <Pressable accessibilityRole="button" accessibilityLabel="Clear search" hitSlop={10} onPress={() => setNodeSearch("")}>
                <SurveyIcon name="close" size={14} color={colors.inkMuted} />
              </Pressable> : null}
            </View>
            {categoryCounts.length > 1 ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
                accessibilityRole="radiogroup"
                accessibilityLabel="Show Category"
                contentContainerStyle={styles.filterRow}
              >
                {[{ id: "all" as CategoryFilter, name: "All", color: null as string | null, count: categoryCounts.reduce((sum, row) => sum + row.count, 0) }, ...categoryCounts].map(
                  (choice) => {
                    const selected = choice.id === activeNodeCategory;
                    return (
                      <Pressable
                        key={choice.id ?? "none"}
                        accessibilityRole="radio"
                        accessibilityState={{ selected }}
                        accessibilityLabel={`${choice.name}, ${choice.count}`}
                        onPress={() => setNodeCategory(choice.id)}
                        style={({ pressed }) => [styles.filterChip, selected && styles.filterChipSelected, pressed && styles.pressed]}
                      >
                        {choice.color ? <View style={[styles.swatch, { borderColor: choice.color }]} /> : null}
                        <Text style={styles.filterChipText}>{choice.name}</Text>
                        <Text style={styles.filterChipCount}>{choice.count}</Text>
                      </Pressable>
                    );
                  },
                )}
              </ScrollView>
            ) : null}
            {nodeRows.length === 0 ? (
              <Text style={styles.emptyNote}>
                {nodeSearch.trim()
                  ? `No node matches "${nodeSearch.trim()}".`
                  : "No nodes yet. Pick Place nodes, then tap the plan."}
              </Text>
            ) : (
              <View>
                {nodeRows.map(({ node, category, page }) => {
                  const detail = [category?.name ?? "No category", node.location].filter(Boolean).join(" · ");
                  return (
                    <Pressable
                      key={node.id}
                      accessibilityRole="button"
                      accessibilityLabel={`${node.title}, ${detail}${pageCount > 1 ? `, page ${page}` : ""}`}
                      onPress={() => openFromList(node)}
                      style={({ pressed }) => [styles.nodeRow, pressed && styles.pressed]}
                    >
                      <View style={[styles.swatch, { borderColor: category?.color ?? DEFAULT_NODE_RING }]} />
                      <View style={styles.nodeRowText}>
                        <Text style={styles.nodeRowTitle} numberOfLines={1}>
                          {node.title}
                        </Text>
                        <Text style={styles.nodeRowDetail} numberOfLines={1}>
                          {detail}
                        </Text>
                      </View>
                      {mediaCount(node.id) > 0 ? (
                        <View style={styles.nodeRowCount} accessibilityLabel={`${mediaCount(node.id)} photos or videos`}>
                          <Camera size={13} color={colors.inkMuted} strokeWidth={1.75} />
                          <Text style={styles.nodeRowCountText}>{mediaCount(node.id)}</Text>
                        </View>
                      ) : null}
                      {noteCount(node.id) > 0 ? (
                        <View style={styles.nodeRowCount} accessibilityLabel={`${noteCount(node.id)} notes`}>
                          <StickyNote size={13} color={colors.inkMuted} strokeWidth={1.75} />
                          <Text style={styles.nodeRowCountText}>{noteCount(node.id)}</Text>
                        </View>
                      ) : null}
                      {pageCount > 1 ? <Text style={styles.nodeRowPage}>p. {page}</Text> : null}
                      <ChevronRight size={16} color={colors.inkMuted} strokeWidth={1.75} />
                    </Pressable>
                  );
                })}
              </View>
            )}
        </>}
        </FadeSwap>
      </Sheet>

      <PlanDrawer visible={sheet === "pages"} title={tab} onClose={() => setSheet(null)}
        tabs={<View style={styles.tabs} accessibilityRole="tablist">
          {tabs.map(item => <Pressable key={item} accessibilityRole="tab" accessibilityLabel={item}
            accessibilityState={{ selected: tab === item }} onPress={() => { Keyboard.dismiss(); setTab(item); }}
            hitSlop={6} style={({ pressed }) => [styles.tab, pressed && !reduceMotion && styles.glyphPressed]}>
            <SurveyIcon name={tabIcon[item]} size={18} color={tab === item ? colors.accent : colors.inkMuted} />
          </Pressable>)}
        </View>}>
        {sheet === "pages" && tab === "Search" && (currentFloor?.active_asset_id && floorId && pdfPages.length ?
          <PdfPageSearch memory={searchMemory} key={pdfScope} scope={{ userId: session.user.id, walkthroughId: walkthrough.id, floorId, assetId: currentFloor.active_asset_id }}
            pages={pages} go={goToPage} /> : <Text style={styles.emptyNote}>Open a PDF to search its text.</Text>)}
        {sheet === "pages" && tab === "Bookmarks" && <PlanBookmarks key={pdfScope} storageKey={"walkthru.bookmarks." + JSON.stringify([session.user.id, walkthrough.id, floorId, currentFloor?.active_asset_id])}
          current={pageIndex} pages={pages} go={goToPage} />}
        {sheet === "pages" && tab === "Annotations" && <MarkList marks={annotations.all} floorId={floorId} pages={pages}
          open={openListedMark} />}
        {sheet === "pages" && tab === "Notes" && <>
          <Button label="New note" onPress={() => openNotes(null)} />
          {notes.length === 0 && <Text style={styles.emptyNote}>No notes yet.</Text>}
          {notes.map(note => (
            <Pressable key={note.id} accessibilityRole="button" style={styles.noteRow} onPress={() => {
              openNotes(note.node_id);
              selectNoteForEditing(note);
            }}>
              <Text style={styles.noteWhere}>{nodes.find(n => n.id === note.node_id)?.title ?? "Whole walkthrough"}</Text>
              <Text numberOfLines={3} style={styles.noteText}>{notePreview(noteShownText(note.text))}</Text>
            </Pressable>
          ))}
        </>}
        {sheet === "pages" && tab === "Media" && <>
          <Button label="Add walkthrough photo or video" onPress={() => { setSheet(null); chooseMediaSource(null); }}
            icon={<SurveyIcon name="camera" color={colors.ink} size={16} />} />
          <HubMedia key={JSON.stringify([session.user.id, walkthrough.id])}
          owner={session.user.id} walk={walkthrough.id} media={media} /></>}
        {sheet === "pages" && (tab === "Audio" || tab === "Summary") && ((captureSnapshot.active || startingRecording || stoppingRecording) && tab === "Audio" ?
          <Text style={styles.emptyNote}>Stop recording before playing audio.</Text> :
          <RecordingPanel key={JSON.stringify([session.user.id, walkthrough.id, tab])} owner={session.user.id}
            walk={walkthrough.id} summary={tab === "Summary"} />)}
        {tab === "Pages" && <>
        {!pageCount ? <Text style={styles.emptyNote}>There are no visible pages on this floor.</Text> : null}
        {/* KAL-962: Survey's phone Pages tab: the page on screen over the
            count, "1 / 9 pages", then two pages a row. The top bar's page
            pill is where a page number is typed. */}
        {sheet === "pages" && pageCount > 0 && <View style={styles.pageCounter} accessibilityLabel={`Page ${viewPosition + 1} of ${pageCount}`}>
          <Text style={styles.pageCounterNow}>{viewPosition + 1}</Text>
          <Text style={styles.pageCounterTotal}>/ {pageCount} {pageCount === 1 ? "page" : "pages"}</Text>
        </View>}
        {floorId ? (
          <View style={styles.pageGrid}>
            {pages.map((entry, index) => (
              <PageCard
                key={entry.pageIndex}
                floorId={floorId!}
                pageIndex={entry.sourcePageIndex ?? entry.pageIndex}
                pageNumber={index + 1}
                sheet={entry}
                editedPreview={previews[pdfScope + ":" + entry.pageIndex]}
                width={Math.floor((Math.min(screenWidth - insets.left - insets.right, 640) - 2 * SHEET.inset - PAGE_GRID_GAP) / 2)}
                nodes={nodesOnPage(visibleNodes, floorId, entry.pageIndex)}
                nodeTypes={nodeTypes}
                current={index === viewPosition}
                onPress={() => goToPage(entry.pageIndex)}
              />
            ))}
          </View>
        ) : null}
        </>}
      </PlanDrawer>

      <Sheet visible={sheet === "category"} bottomInset={sheetDock} title="Category for new nodes" onClose={() => setSheet(null)}>
        {nodeTypes.length === 0 ? (
          <Text style={styles.emptyNote}>This walkthrough has no Categories yet. Make one in Templates on the Home screen.</Text>
        ) : (
          <CategoryChips
            label="New nodes get"
            nodeTypes={nodeTypes}
            selectedId={newNodeTypeId}
            onSelect={(id) => {
              setNewNodeTypeId(id);
              setTool("node");
              setSheet(null);
            }}
          />
        )}
      </Sheet>

      <Sheet visible={mediaChooser} bottomInset={sheetDock} title="Add media" hideDone onClose={() => setMediaChooser(false)}>
        <MenuRow icon={<Camera size={16} color={colors.inkSoft} strokeWidth={ICON_STROKE} />} label="Camera"
          onPress={() => { setMediaChooser(false); setCameraOpen(true); }} />
        <MenuRow icon={<Images size={16} color={colors.inkSoft} strokeWidth={ICON_STROKE} />} label="Photo library"
          onPress={() => { setMediaChooser(false); void pickPhoto(cameraNodeId); }} />
      </Sheet>

      {cameraOpen ? (
        <CameraCapture onCapture={handleCameraCapture} onClose={() => setCameraOpen(false)} />
      ) : null}
    </SafeAreaView>
  );
}

/** Same default as the web (node-default-title.ts) and create_node_with_auto_name. */
export function nextNodeTitle(nodes: readonly { title?: string | null }[]) {
  return nextDefaultNodeTitle(nodes);
}

/**
 * The Record pill's dot, or its live level about 10 times a second when the
 * recorder reports one (metering is on with multi-device recording). It owns
 * its own timer, so the level redraws this pill only, never the whole plan
 * (review 2, item 5).
 */
const RecordLevel = memo(function RecordLevel({ recorder }: { recorder: { getStatus(): { metering?: number } } | null }) {
  const styles = useStyles();
  const [level, setLevel] = useState<number | null>(null);
  useEffect(() => {
    if (!recorder) { setLevel(null); return; }
    const read = () => {
      let metering: number | undefined;
      try { metering = recorder.getStatus().metering; } catch { metering = undefined; }
      setLevel(typeof metering === "number" ? levelFromDbfs(metering) : null);
      return typeof metering === "number";
    };
    if (!read()) return;
    const timer = setInterval(read, 100);
    return () => clearInterval(timer);
  }, [recorder]);
  if (!recorder || level === null) return <View style={[styles.recordDot, recorder && styles.recordDotOn]} />;
  return <View style={styles.levelBars} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
    {[0, 1, 2].map(bar => <View key={bar}
      style={[styles.levelBar, { height: 3 + 9 * Math.min(1, Math.max(0, level * 1.4 - bar * 0.25)) }]} />)}
  </View>;
});

const NO_MARKS: PlanMark[] = [];
const NO_NODES: LocalNode[] = [];
// The page that glides away lets go of the zoom controls the new page takes.
/** Survey's phone Pages grid: two columns, 12 apart. */
const PAGE_GRID_GAP = 12;
const LEAVING_PAGE = { zoomControls: undefined };

// The strip's 20pt chips reach 44pt to the finger, and stay clear of their neighbours sideways.
const STRIP_SLOP = { top: 12, bottom: 12, left: 4, right: 4 };

function formatElapsed(ms: number) {
  const totalSeconds = Math.floor(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${seconds.toString().padStart(2, "0")}`;
}

const useStyles = makeStyles((colors) => ({
  pageNav: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center" },
  // Survey's page arrows: text-3, disabled text-disabled (a colour, not a fade).
  pageArrow: { minWidth: 0, minHeight: 44, opacity: 1 },
  pageButton: {
    width: VIEWER.pagePillWidth,
    height: 28,
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderColor: colors.rule,
    borderRadius: VIEWER.pagePillRadius,
    backgroundColor: colors.paper,
    overflow: "hidden",
  },
  pageDivider: { width: 1, height: 12, backgroundColor: colors.rule },
  pageNumber: { flex: 1, alignSelf: "stretch", justifyContent: "center" },
  pageField: { alignSelf: "stretch", padding: 0, textAlign: "right" },
  pageFieldRow: { flex: 1, alignSelf: "stretch", flexDirection: "row", alignItems: "center", gap: 3 },
  pageTotal: { flex: 1, fontFamily: fonts.semibold, fontSize: 11, color: colors.inkSoft, fontVariant: ["tabular-nums"] },
  pageTotalInline: { color: colors.inkSoft },
  // Survey's chevron owns a 44pt zone at the pill's right end, the hairline at its left.
  pageChevron: { width: 44, alignSelf: "stretch", alignItems: "center", justifyContent: "center" },
  // Survey's hub tab row: at least 40 tall, 4/16 padding, 14pt apart, 34 by 32 tabs.
  tabs: { flexDirection: "row", justifyContent: "center", alignItems: "center", gap: 14, minHeight: 40,
    paddingVertical: 4, paddingHorizontal: 16, borderBottomWidth: 1, borderColor: colors.rule },
  tab: { width: 34, height: 32, alignItems: "center", justifyContent: "center", borderRadius: 6 },
  nodeSettings: { height: VIEWER.stripHeight, backgroundColor: colors.paper, alignItems: "center" },
  nodeChoice: { height: VIEWER.stripHeight, maxWidth: "85%", flexDirection: "row", alignItems: "center", gap: 8 },
  // Survey's phone Pages tab (.mobile-pages-counter): "n" in a 20px chip, then "/ N pages".
  pageCounter: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, height: 28 },
  pageCounterNow: { minWidth: 44, height: 20, lineHeight: 18, paddingHorizontal: 10, textAlign: "center", overflow: "hidden",
    backgroundColor: colors.paperDeep, borderWidth: 1, borderColor: colors.edge, borderRadius: 6,
    fontFamily: fonts.semibold, fontSize: 11, color: colors.ink, fontVariant: ["tabular-nums"] },
  pageCounterTotal: { fontFamily: fonts.semibold, fontSize: 11, color: colors.inkMuted },
  pageGrid: { flexDirection: "row", flexWrap: "wrap", alignItems: "flex-start", gap: PAGE_GRID_GAP },
  pageText: { flex: 1, textAlign: "center", fontFamily: fonts.semibold, fontSize: 11, letterSpacing: -0.1, color: colors.ink, fontVariant: ["tabular-nums"] },
  screen: { flex: 1, backgroundColor: colors.paperDeep },
  // Survey's header has no side padding: Back's glyph centres 22pt in.
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: VIEWER.headerMinHeight,
    backgroundColor: colors.paper,
    borderBottomWidth: 1,
    borderColor: colors.rule,
  },
  headerButton: { width: 44, height: 44 },
  strip: {
    flexGrow: 0,
    height: VIEWER.stripHeight,
    backgroundColor: colors.paper,
    borderBottomWidth: 1,
    borderColor: colors.paperDeep,
  },
  // One row, as Survey's strip (KAL-959: since the strip stopped being a
  // horizontal ScrollView, a View without a row direction stacked its controls).
  stripContent: { flexDirection: "row", flexGrow: 1, justifyContent: "center", alignItems: "center", gap: 4, paddingHorizontal: 8 },
  // Survey's strip controls: 20pt tall, 11pt words, 4pt apart.
  stripChip: { height: 20, justifyContent: "center", paddingHorizontal: 8, borderRadius: radii.chip },
  stripMore: { width: 22, height: 22, alignItems: "center", justifyContent: "center", borderRadius: 11 },
  avatar: { width: VIEWER.railChip, height: VIEWER.railChip, borderRadius: VIEWER.railChip / 2, alignItems: "center", justifyContent: "center",
    backgroundColor: colors.paperRaised2 },
  avatarText: { fontFamily: fonts.semibold, fontSize: 11, color: colors.ink },
  // The save dot sits on the picture's edge at 4:30, ringed in the rail's own fill.
  saveDot: { position: "absolute", right: -1, bottom: -1, width: 10, height: 10, borderRadius: 5, borderWidth: 2, borderColor: colors.paper },
  statusHead: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 10, paddingTop: 8 },
  statusDot: { width: 8, height: 8, borderRadius: 4 },
  statusWord: { fontFamily: fonts.semibold, fontSize: 13, color: colors.ink },
  statusSentence: { paddingHorizontal: 10, paddingTop: 4, paddingBottom: 6, fontFamily: fonts.medium, fontSize: 12, lineHeight: 16, color: colors.inkMuted },
  stripChipSelected: { backgroundColor: colors.paperRaised2 },
  stripText: { fontFamily: fonts.medium, fontSize: 11, color: colors.inkSoft },
  stripTextSelected: { fontFamily: fonts.semibold, color: colors.ink },
  body: { flex: 1, flexDirection: "row" },
  properties: { position: "absolute", top: 0, left: 0, right: 0, zIndex: 2 },
  batchInset: { left: VIEWER.railWidth },
  syncRetry: {
    position: "absolute", left: 10, right: 10, top: VIEWER.stripHeight + 8,
    backgroundColor: colors.paperRaised, borderColor: colors.rule, borderWidth: 1,
    borderRadius: 10, minHeight: 44, justifyContent: "center", padding: 10,
  },
  // Survey's phone rail: narrow, on the panel colour, beside the darker ground the plan sits on.
  rail: {
    paddingTop: VIEWER.stripHeight + 7,
    width: VIEWER.railWidth,
    flexGrow: 0,
    flexShrink: 0,
    backgroundColor: colors.paper,
    borderRightWidth: 1,
    borderColor: colors.rule,
  },
  // Survey's tool column pads 3pt above Pan (.mobile-pdf-tools__main), so the
  // first chip sits 46pt under the header, not 43.
  railContent: { alignItems: "center", gap: VIEWER.railGap, paddingTop: 3, paddingBottom: 7 },
  railButton: {
    minWidth: VIEWER.railChip,
    minHeight: VIEWER.railChip,
    width: VIEWER.railChip,
    height: VIEWER.railChip,
    borderRadius: VIEWER.railChipRadius,
  },
  // Survey's sub-tool box: ground fill, a line border, 8pt corners, 34pt wide.
  railGroup: { alignItems: "center", gap: 4, paddingVertical: 3, width: 34, borderRadius: 8, borderWidth: 1,
    borderColor: colors.rule, backgroundColor: colors.paperDeep },
  // Survey's .mobile-pdf-tools__divider: 26pt under Pan and Select, 20pt
  // (is-short) before a group, 3pt above and below, so 8pt from each chip.
  railRule: { width: 26, height: 1, backgroundColor: colors.rule, marginVertical: 3 },
  railRuleShort: { width: 20 },
  railChoice: { width: 28, height: 28, borderRadius: 6, alignItems: "center", justifyContent: "center" },
  // Survey's --mobile-rail-disc: 24pt, the Category's ring, a 9pt letter.
  disc: { width: 22, height: 22, borderRadius: 11, borderWidth: 3, backgroundColor: "#ffffff", alignItems: "center", justifyContent: "center" },
  // The armed Category: an accent ring round its disc (the chosen tool is accent).
  railChoiceArmed: { borderWidth: 1.5, borderColor: colors.accent, borderRadius: 14 },
  allText: { fontFamily: fonts.semibold, fontSize: 10, color: colors.inkSoft },
  // Survey's rail foot has no line over it, and its last chip stands 18pt
  // above the dock's line.
  railFoot: { alignItems: "center", gap: VIEWER.railGap, paddingTop: 7, paddingBottom: 18 },
  notice: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 14,
    paddingVertical: 8,
    backgroundColor: colors.paper,
    borderTopWidth: 1,
    borderColor: colors.rule,
  },
  noticeText: { fontFamily: fonts.medium, fontSize: 12, lineHeight: 16, color: colors.inkSoft },
  filterRow: { gap: 6, paddingVertical: 2 },
  filterChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    height: 28,
    paddingHorizontal: 10,
    borderRadius: radii.chip,
    borderWidth: 1,
    borderColor: colors.rule,
  },
  filterChipSelected: { borderColor: colors.paperRaised2, backgroundColor: colors.paperRaised2 },
  filterChipText: { fontFamily: fonts.semibold, fontSize: 12, color: colors.ink },
  filterChipCount: { fontFamily: fonts.mono, fontSize: 12, color: colors.inkMuted },
  undoNotice: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 4 },
  undoButton: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: radius },
  undoText: { fontFamily: fonts.semibold, fontSize: 13, color: colors.ink },
  bottomBar: {
    width: "100%",
    maxWidth: 760,
    alignSelf: "center",
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    paddingHorizontal: 10,
    // A 36pt band (1pt line, 2 above and 3 below the 30pt controls), then the inset.
    paddingTop: 2,
    backgroundColor: colors.paper,
    borderTopWidth: 1,
    borderColor: colors.rule,
  },
  dockSide: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", minHeight: VIEWER.hubPillHeight },
  dockSideEnd: { justifyContent: "flex-end" },
  // Survey's hub pill: at least 124 by 30, 15px corners, an edge outline, 600 12.
  categoryPill: {
    minWidth: VIEWER.hubPillMinWidth,
    maxWidth: 176,
    flexShrink: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    height: VIEWER.hubPillHeight,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: colors.edge,
    borderRadius: VIEWER.hubPillHeight / 2,
    backgroundColor: colors.paper,
  },
  swatch: { width: 12, height: 12, borderRadius: 6, borderWidth: 2.5, backgroundColor: "#ffffff" },
  categoryText: { flexShrink: 1, fontFamily: fonts.semibold, fontSize: 12, color: colors.ink },
  recordPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    height: VIEWER.hubPillHeight,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: colors.edge,
    borderRadius: VIEWER.hubPillHeight / 2,
  },
  // A fixed width while recording, so the dock never shifts as the time runs.
  recordPillOn: { borderColor: colors.danger, backgroundColor: colors.dangerTint, minWidth: 112 },
  levelBars: { flexDirection: "row", alignItems: "flex-end", gap: 2, height: 12, width: 12 },
  levelBar: { width: 2.5, borderRadius: 1, backgroundColor: colors.danger },
  recordPillOnPressed: { backgroundColor: colors.dangerTintPressed },
  pressed: { backgroundColor: colors.pressed },
  // Survey's hub tabs: 0.92 under the finger (off under Reduce motion).
  glyphPressed: { transform: [{ scale: 0.92 }] },
  recordDot: { width: 9, height: 9, borderRadius: 4.5, backgroundColor: colors.danger },
  recordDotOn: { width: 8, height: 8, borderRadius: 1 },
  recordText: { fontFamily: fonts.semibold, fontSize: 12, color: colors.ink, fontVariant: ["tabular-nums"] },
  dim: { opacity: 0.55 },
  notesButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    minWidth: VIEWER.dockSideButton,
    height: VIEWER.dockSideButton,
  },
  notesCount: { fontFamily: fonts.medium, fontSize: 11, color: colors.inkMuted, fontVariant: ["tabular-nums"] },
  grow: { flex: 1 },
  pageFade: { flex: 1, gap: 0 },
  searchField: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 42, paddingHorizontal: 12, borderWidth: 1,
    borderColor: colors.edge, borderRadius: radius, backgroundColor: colors.paperDeep },
  searchInput: { flex: 1, minHeight: 40, paddingVertical: 0, color: colors.ink, fontFamily: fonts.regular, fontSize: 16 },
  input: {
    minHeight: 42,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: colors.edge,
    borderRadius: radius,
    backgroundColor: colors.paperDeep,
    color: colors.ink,
    fontFamily: fonts.regular,
    fontSize: 16,
  },
  noteInput: { minHeight: 96, textAlignVertical: "top" },
  noteRow: {
    gap: 3,
    paddingVertical: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderColor: colors.rule,
  },
  noteRowSelected: { borderLeftWidth: 2, borderLeftColor: colors.accent, paddingLeft: 10 },
  noteWhere: { fontFamily: fonts.semibold, fontSize: 12, color: colors.inkMuted },
  noteText: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 20, color: colors.inkSoft },
  nodeRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    minHeight: 44,
    paddingHorizontal: 4,
    paddingVertical: 6,
    borderTopWidth: 1,
    borderColor: colors.rule,
  },
  nodeRowText: { flex: 1, minWidth: 0, gap: 2 },
  // Survey's sheet rows: title 500 14, meta 500 12 in text-3.
  nodeRowTitle: { fontFamily: fonts.medium, fontSize: 14, color: colors.ink },
  nodeRowDetail: { fontFamily: fonts.medium, fontSize: 12, color: colors.inkMuted },
  placeLine: { fontFamily: fonts.regular, fontSize: 15, color: colors.inkSoft },
  nodeRowCount: { flexDirection: "row", alignItems: "center", gap: 3 },
  nodeRowCountText: { fontFamily: fonts.mono, fontSize: 12, color: colors.inkMuted },
  nodeRowPage: { fontFamily: fonts.mono, fontSize: 12, color: colors.inkSoft },
  sheetNote: { fontFamily: fonts.medium, fontSize: 13, lineHeight: 18, color: colors.inkMuted },
  // Survey's --sheet-empty: 500 13/18 text-3, centred in the panel.
  emptyNote: { fontFamily: fonts.medium, fontSize: 13, lineHeight: 18, color: colors.inkMuted, textAlign: "center", paddingVertical: 16 },
}));
