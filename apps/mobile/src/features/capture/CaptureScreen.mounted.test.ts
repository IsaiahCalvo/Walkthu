// @vitest-environment jsdom
import { createElement as h, useEffect, useImperativeHandle, useRef, type Ref, type ReactNode } from "react";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Session } from "@supabase/supabase-js";
import type { LocalWalkthrough } from "@/storage/localDatabase";
import { CaptureScreen } from "./CaptureScreen";
import { makeStroke, type PlanMark } from "./marks";
import { updatedPlanMark, updatablePlanMark } from "./markSelection";
import { handleBack as handleAppBack, pushBackLayer } from "@/lib/backStack";

// Mount the screen's real hooks, node filters, edit queue and sheet handlers.
// Only the platform, storage/network and the heavy child surfaces are stand-ins.
vi.mock("react", async () => {
  const { createRequire } = await import("node:module");
  const require = createRequire(import.meta.url);
  return createRequire(require.resolve("react-dom/package.json"))("react");
});

const fx = vi.hoisted(() => ({
  loadComments: vi.fn(), postComment: vi.fn(),
  saveMeasurement: vi.fn(), count: vi.fn(), create: vi.fn(), draw: vi.fn(), marks: vi.fn(), markRemove: vi.fn(), markDuplicate: vi.fn(), markEdit: vi.fn(), canUpdate: vi.fn(), markUpdate: vi.fn(), history: vi.fn(), adjustment: vi.fn(), column: vi.fn(), undo: vi.fn(), draft: vi.fn(), percent: vi.fn(), minPercent: vi.fn(), fitAfter: vi.fn(),
  webCheck: vi.fn(), openWeb: vi.fn(), writes: vi.fn(), channel: vi.fn(),
  zoom: vi.fn(), audioStatus: vi.fn(), order: vi.fn(), cachedLayout: vi.fn(), writeStorage: vi.fn(), recording: vi.fn(), audioRange: vi.fn(), sync: vi.fn(), shareState: vi.fn(), clipboard: vi.fn(),
  start: vi.fn(), stop: vi.fn(), back: vi.fn(), onClose: vi.fn(), background: vi.fn(), backHandler: vi.fn(() => ({ remove: vi.fn() })),
  pick: vi.fn(), copy: vi.fn(), saveMedia: vi.fn(), listMedia: vi.fn(), camera: vi.fn(),
  alert: vi.fn(), paste: vi.fn(), nodes: vi.fn(), notes: vi.fn(), createNote: vi.fn(),
  deleteNode: vi.fn(), updateNote: vi.fn(), updateNode: vi.fn(), pull: vi.fn(), loadFloors: vi.fn(), deleteNote: vi.fn(),
  holdPopoverExit: false, popoverGone: null as null | (() => void),
}));

type ButtonProps = {
  accessibilityLabel?: string; label?: string; disabled?: boolean;
  children?: ReactNode; onPress?: () => void;
};
function button({ label, accessibilityLabel, children, disabled, onPress }: ButtonProps) {
  return h("button", { disabled, "aria-label": accessibilityLabel ?? label, onClick: onPress }, children ?? label);
}
function block({ children }: ButtonProps) { return h("div", {}, children); }
function input({ accessibilityLabel, placeholder, value, onChangeText, editable, onBlur, multiline }: {
  multiline?: boolean;
  accessibilityLabel?: string; placeholder?: string; value: string; editable?: boolean;
  onChangeText: (value: string) => void; onBlur?: () => void;
}) {
  return h(multiline ? "textarea" : "input", { value, placeholder, "aria-label": accessibilityLabel, disabled: editable === false, onBlur,
    onChange: (e: { target: { value: string } }) => onChangeText(e.target.value) });
}

vi.mock("react-native", () => ({
  Linking: { openURL: fx.openWeb }, AppState: { addEventListener: () => ({ remove: vi.fn() }) }, BackHandler: { addEventListener: fx.backHandler }, Alert: { alert: fx.alert }, Platform: { OS: "android" }, Keyboard: { dismiss: vi.fn(), addListener: () => ({ remove: vi.fn() }) },
  Pressable: button, View: block, Text: block, TextInput: input, ScrollView: block, Modal: block,
  useWindowDimensions: () => ({ width: 390 }), StyleSheet: { hairlineWidth: 1 },
}));
vi.mock("react-native-safe-area-context", () => ({ SafeAreaView: block, useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) }));
vi.mock("@/components/ui", () => ({
  Button: button, IconButton: button, SectionLabel: block, useFocusWhenOpen: () => ({ current: null }),
  Sheet: ({ visible, title, children, footer, onClose, onDone }: {
    visible: boolean; title: string; children: ReactNode; footer?: ReactNode; onClose: () => void; onDone?: () => void;
  }) => visible ? h("section", {}, h("h2", {}, title), children, footer,
    h("button", { onClick: onClose }, "Dismiss"), h("button", { onClick: onDone ?? onClose }, "Done")) : null,
}));
vi.mock("@/components/SurveyIcon", () => ({ SurveyIcon: () => null }));
vi.mock("react-native-svg", () => ({ default: () => null, Circle: () => null, Path: () => null }));
// The app's own toast and confirm (was the system Alert). fx.alert records
// what the person is told: a toast as its one line, a confirm as its title,
// message and two answers, each answer resolving the question.
vi.mock("@/components/toastStore", () => {
  const say = (message: string) => { fx.alert(message); return 1; };
  return { toast: { show: (input: string | { message: string }) => say(typeof input === "string" ? input : input.message), info: say, success: say, warn: say, error: say, dismiss: vi.fn() } };
});
vi.mock("@/components/dialogStore", () => ({
  confirm: (request: { title: string; message?: string; cancelLabel?: string; confirmLabel?: string }) => new Promise<boolean>(resolve => {
    fx.alert(request.title, request.message, [
      { text: request.cancelLabel ?? "Cancel", onPress: () => resolve(false) },
      { text: request.confirmLabel ?? "OK", onPress: () => resolve(true) },
    ]);
  }),
}));
vi.mock("./PlanDrawer", () => ({
  PlanDrawer: ({ visible, tabs, children, onClose }: { visible: boolean; tabs: ReactNode; children: ReactNode; onClose: () => void }) =>
    visible ? h("section", {}, tabs, children, h("button", { onClick: onClose }, "Close drawer")) : null,
}));
vi.mock("./HubMedia", () => ({ HubMedia: () => h("div", {}, "Media panel") }));
vi.mock("./PlanPopover", () => ({
  measureAnchor: (_ref: unknown, done: (anchor: object) => void) => done({ x: 0, y: 0, width: 28, height: 28 }),
  // Like the real one: onExited runs only after the popover has gone, and
  // fx.popoverGone can hold it back to show nothing opens before then.
  Popover: ({ anchor, label, onClose, onExited, children }: { anchor: object | null; label: string; onClose: () => void; onExited?: () => void; children: ReactNode }) => {
    const was = useRef(anchor);
    useEffect(() => {
      if (was.current && !anchor && onExited) {
        if (fx.holdPopoverExit) fx.popoverGone = onExited;
        else onExited();
      }
      was.current = anchor;
    });
    return anchor ? h("section", {}, h("button", { onClick: onClose }, "Close " + label), children) : null;
  },
  MenuRow: ({ label, onPress, disabled, checked }: { label: string; onPress: () => void; disabled?: boolean; checked?: boolean }) =>
    h("button", { disabled, onClick: onPress, "aria-label": label, "aria-checked": checked }, label),
  MenuHeading: ({ children }: { children: ReactNode }) => h("h3", {}, children),
  MenuRule: () => null,
}));
vi.mock("./PlanControls", () => ({ FadeSwap: block, PlanSlider: () => null }));
vi.mock("./PageGlide", () => ({ PageGlide: block }));
vi.mock("./MarksHiddenChip", () => ({
  MarksHiddenChip: ({ show }: { show: () => void }) => h("div", {}, "Marks hidden", h("button", { onClick: show }, "Show marks")),
}));
vi.mock("./ColorSheet", () => ({
  ColorSheet: ({ visible, title, onColor, onClose }: { visible: boolean; title: string; onColor: (color: string) => void; onClose: () => void }) =>
    visible ? h("section", {}, h("h2", {}, title), h("button", { onClick: () => onColor("#3b82f6") }, "Pick blue"),
      h("button", { onClick: onClose }, "Close color")) : null,
}));
vi.mock("./Segmented", () => ({
  Segmented: ({ options, value, onChange }: { options: (string | { value: string; label: string })[]; value: string; onChange: (value: string) => void }) =>
    h("div", {}, options.map(entry => {
      const option = typeof entry === "string" ? { value: entry, label: entry } : entry;
      return h("button", { key: option.value, "aria-pressed": option.value === value, onClick: () => onChange(option.value) }, option.label);
    })),
}));
vi.mock("./ToolSettingsSheet", () => ({
  ToolSettingsSheet: ({ tool, panel, onClose, paint, change }: { tool: string | null; panel: string; onClose: () => void;
    paint: { opacity?: number } | null; change: (paint: object) => void }) =>
    tool ? h("section", {}, "Tool settings " + tool + " " + panel,
      h("button", { onClick: () => paint && change({ ...paint, opacity: 0.75 }) }, "Set opacity 75%"),
      h("button", { onClick: () => paint && change({ ...paint, opacity: 0.5 }) }, "Set opacity 50%"),
      h("button", { onClick: onClose }, "Close tool settings")) : null,
}));
vi.mock("./RecordingPanel", () => ({ RecordingPanel: () => null }));
vi.mock("./PdfPageSearch", () => ({ PdfPageSearch: () => null }));

vi.mock("./MeasurePageSize", () => ({
  MeasurePageSize: ({ onResult }: { onResult: (paper: { width: number; height: number }) => void }) =>
    h("button", { onClick: () => onResult({ width: 800, height: 400 }) }, "Verify test paper size"),
}));
vi.mock("./SavedPdfPage", () => ({ SavedPdfPage: () => null }));
vi.mock("./pdfDocument", () => ({ loadComments: fx.loadComments, postComment: fx.postComment }));
vi.mock("./PlanView", () => ({
  PlanView: ({ panOnly, nodes, onTapNode, selectedNodeId, zoomControls, paper, drawTool, marks, onSelectMark, onDraw, adjustment, pageIndex, column }: {
    pageIndex: number; column?: unknown;
    panOnly?: boolean; adjustment?: { mark: PlanMark; readOnly?: boolean; barHidden?: boolean; actions?: Record<string, (() => void) | undefined> };
    onDraw: (path: unknown[], width: number, height: number, zoom: number, page: number) => void;
    marks: { id: string }[]; onSelectMark?: (mark: unknown) => void;
    drawTool?: string;
    paper: string;
    zoomControls: Ref<{ percent: () => number; apply: () => void; minPercent?: () => number; fitAfter?: (target: unknown) => unknown }>;
    nodes: { id: string; title: string }[]; onTapNode: (node: unknown) => void; selectedNodeId: string | null;
  }) => {
    fx.adjustment(adjustment);
    fx.column(column, pageIndex);
    useImperativeHandle(zoomControls, () => ({ percent: () => fx.percent() ?? 175, apply: fx.zoom,
      ...(fx.minPercent() ? { minPercent: fx.minPercent, fitAfter: fx.fitAfter } : {}) }));
    return h("div", { "data-testid": "plan", "data-pan": panOnly, "data-adjusting": adjustment && !adjustment.readOnly ? adjustment.mark.id : undefined,
      "data-picked": adjustment?.mark.id, "data-tool": drawTool, "data-paper": paper, "data-selected": selectedNodeId },
    adjustment?.actions && !adjustment.barHidden ? [["comment", "Comment on mark"], ["duplicate", "Duplicate"], ["remove", "Delete"], ["more", "More markup actions"]].map(([key, label]) =>
      adjustment.actions![key!] ? h("button", { key, onClick: adjustment.actions![key!] }, label) : null) : null,
    drawTool === "polygon" || drawTool === "polyline" ? [
      { xPct: 0.5, yPct: 0.3 }, { xPct: 0.8, yPct: 0.7 },
    ].map((point, index) => h("button", { key: index, onClick: () => onDraw([point], 800, 400, 2, pageIndex) }, "Corner " + (index + 2))) : null,
    drawTool ? h("button", { onClick: () => onDraw([{ xPct: 0.2, yPct: 0.6 }], 800, 400, 2, pageIndex) }, "Draw on test plan") : null,
    onSelectMark ? marks.map(mark => h("button", { key: mark.id, onClick: () => onSelectMark(mark) }, "Select " + mark.id)) : null,
    nodes.map(node => h("button", { key: node.id, onClick: () => onTapNode(node) }, "Pin " + node.title)));
  },
}));
vi.mock("lucide-react-native", () => ({
  ArrowUpRight: () => null, Circle: () => null, Cloud: () => null, Eraser: () => null, Highlighter: () => null,
  Minus: () => null, Pentagon: () => null, Plus: () => null, Square: () => null, Spline: () => null,
  Tags: () => null, PanelsLeftRight: () => null, Hand: () => null, Camera: () => null, Images: () => null, EllipsisVertical: () => null, PencilLine: () => null, Shapes: () => null, Type: () => null, Ruler: () => null, ChevronDown: () => null,
  ChevronLeft: () => null, ChevronRight: () => null, CirclePlus: () => null, ClipboardPaste: () => null,
  List: () => null, Copy: () => null, MessageSquareText: () => null, MousePointer2: () => null,
  RefreshCw: () => null, Redo2: () => null, StickyNote: () => null, Trash2: () => null, Undo2: () => null,
  BringToFront: () => null, SendToBack: () => null, RotateCw: () => null, MessageSquare: () => null,
}));
vi.mock("./SheetControls", () => ({ LineSample: () => null, RainbowRing: () => null }));
vi.mock("@/appearance", () => ({ makeStyles: () => () => ({}), useTheme: () => ({ colors: {}, type: {} }) }));
vi.mock("@/theme", () => ({ fonts: {}, radii: {}, radius: {} }));
vi.mock("@/lib/motion", () => ({ useLayoutGlide: vi.fn(), useReduceMotion: () => false, railGroupGlideConfig: () => ({}) }));
vi.mock("@/lib/env", () => ({ mobileAppUrl: () => "https://walkthru.kalvoe.com" }));
vi.mock("@/lib/releaseChannel", () => ({ mobileReleaseChannel: fx.channel, isMobileFeatureOn: (feature: string) => feature === "suite" }));
vi.mock("@/lib/planImage", () => ({ planImageUri: async () => null, planIsPhoto: async () => false, planPageCount: async () => 2, savePlanPagesForOffline: async () => null }));
vi.mock("@react-native-async-storage/async-storage", () => ({ default: { getItem: fx.cachedLayout, setItem: fx.writeStorage } }));
vi.mock("@/lib/supabase", () => {
  const query = { select: () => query, eq: () => query, maybeSingle: fx.order, is: () => query, order: () => ({ order: fx.loadFloors }) };
  return { supabase: { from: () => query } };
});
vi.mock("@/storage/localDatabase", () => ({
  getLocalAudioRecording: fx.audioStatus, listNodes: fx.nodes, listNodeTypes: async () => [], listNotes: fx.notes, listMediaAssets: fx.listMedia, createMediaAsset: fx.saveMedia,
  readyForDocumentActions: fx.webCheck, documentShareState: fx.shareState, createAudioRange: fx.audioRange, countPendingUploads: async () => 0, updateNode: fx.updateNode, createNote: fx.createNote,
  updateNote: fx.updateNote, deleteNode: fx.deleteNode, deleteNote: fx.deleteNote,
}));
vi.mock("@/storage/walkthroughFiles", () => ({ ensureWalkthroughFolders: vi.fn(), writeWalkthroughManifest: vi.fn(), copyIntoWalkthroughMedia: fx.copy }));
vi.mock("@/sync/syncQueue", () => ({ syncOutbox: fx.sync, refreshWalkthroughNodes: fx.pull, refreshWalkthroughPhotos: vi.fn() }));
vi.mock("@/sync/recordingTraces", () => ({}));
vi.mock("expo-audio", () => ({}));
vi.mock("expo-clipboard", () => ({ getStringAsync: fx.paste, setStringAsync: fx.clipboard }));
vi.mock("expo-image-picker", () => ({ launchImageLibraryAsync: fx.pick }));
vi.mock("expo-image-manipulator", () => ({ SaveFormat: { JPEG: "jpeg" }, manipulateAsync: async (uri: string) => ({ uri }) }));
vi.mock("./activeAudioCapture", () => ({
  activeAudioCapture: {
    getSnapshot: fx.recording, subscribe: () => () => {}, claimStopControl: () => () => {},
    start: fx.start, stopAndKeep: fx.stop, handleBack: fx.back, handleAppStateChange: fx.background,
  },
}));
vi.mock("./masterAudioCapture", () => ({}));
vi.mock("./usePlanMarks", () => ({
  usePlanMarks: () => ({
    saveMeasurement: fx.saveMeasurement, count: fx.count, create: fx.create, draw: fx.draw, waitForWrites: fx.writes, history: fx.history() ?? { undo: fx.markRemove.mock.calls.length ? ["mark"] : [], redo: [] },
    restoreHistory: fx.undo, visible: fx.marks(), all: fx.marks(), canEdit: fx.markEdit, canUpdate: fx.canUpdate, update: fx.markUpdate, remove: fx.markRemove,
    // The real one applies the change to the newest row inside the write queue (markUpdate.sqlite.test).
    updateLatest: async (mark: { id: string; stroke: unknown }, change: (row: unknown) => unknown) => {
      const row = (fx.marks() as { id: string }[] | undefined)?.find(candidate => candidate.id === mark.id) ?? mark;
      const next = change(row);
      if (next) return fx.markUpdate(mark, next);
    }, duplicate: fx.markDuplicate,
    draft: fx.draft() ?? null, refresh: vi.fn(), setDraft: vi.fn(),
  }),
}));
vi.mock("./planUpload", () => ({}));
vi.mock("./CategoryChips", () => ({ CategoryChips: () => null, DEFAULT_NODE_RING: "#000", nodeTypeLook: (type: { name: string }) => ({ name: type.name }) }));
vi.mock("../templates/NodePin", () => ({ NodePin: () => null }));
vi.mock("../templates/useIconUrls", () => ({ useIconUrls: () => ({}) }));
vi.mock("react-native-webview", () => ({ WebView: () => null }));
vi.mock("./PdfPlanPreview", () => ({ PdfPlanPreview: () => null }));
vi.mock("./CameraCapture", () => ({
  CameraCapture: ({ onCapture }: { onCapture: (input: unknown) => unknown }) => {
    fx.camera(onCapture);
    return null;
  },
}));
vi.mock("./MediaStrip", () => ({ MediaStrip: () => null }));
vi.mock("@/lib/ids", () => ({ createUuid: () => "audio-clip" }));
vi.mock("@/features/tracker/TrackerCard", () => ({ TrackerCard: () => null }));

const first = { base_updated_at: "2026-11-11T10:00:00Z", id: "one", title: "Lobby", floor_id: "f", page_index: 0, location: "Room 1", synced: 1 };
const second = { ...first, id: "two", title: "Riser", page_index: 1 };
const notes = [
  { base_updated_at: first.base_updated_at, id: "a", node_id: first.id, text: "First note", synced: 1 },
  { id: "b", node_id: second.id, text: "Second note", synced: 1 },
];
beforeEach(() => {
  vi.resetAllMocks();
  fx.holdPopoverExit = false;
  fx.popoverGone = null;
  fx.writeStorage.mockResolvedValue(undefined);
  fx.order.mockResolvedValue({ data: { page_order: [] } });
  fx.marks.mockReturnValue([]);
  fx.markEdit.mockReturnValue(true);
  fx.canUpdate.mockReturnValue(true);
  fx.webCheck.mockResolvedValue(true);
  fx.channel.mockReturnValue("stable");
  fx.recording.mockReturnValue({ active: null });
  fx.shareState.mockResolvedValue({ localOnly: false, unsent: 0 });
  fx.sync.mockResolvedValue({ outcome: "online", synced: 1, failed: 0, delayed: 0, deadLettered: 0 });
  fx.nodes.mockResolvedValue([first, second]);
  fx.notes.mockResolvedValue(notes);
  fx.listMedia.mockResolvedValue([]);
  fx.saveMedia.mockResolvedValue("asset-1");
  fx.copy.mockResolvedValue("file:///local.jpg");
  fx.loadFloors.mockResolvedValue({ data: [] });
});
afterEach(cleanup);

function mount(owner?: string) {
  render(h(CaptureScreen, {
    session: { user: { id: "me" } } as Session,
    walkthrough: { id: "walk", owner_id: owner, default_floor_id: "f" } as LocalWalkthrough, onClose: fx.onClose,
  }));
}
async function ready() {
  mount();
  await waitFor(() => expect(fx.loadFloors).toHaveBeenCalled());
}
function tap(name: string | RegExp) { fireEvent.click(screen.getByRole("button", { name })); }
/** Selects a mark in place, then opens its menu (Survey's rows) from the quick bar's More. */
function openMark(id: string) { tap("Select " + id); tap("More markup actions"); }
const menuOpen = () => screen.queryByRole("button", { name: "Close Markup actions" }) !== null;
function type(input: HTMLElement, value: string) { fireEvent.change(input, { target: { value } }); }

it("saves an off-page synced note by ID without changing the node for the next note", async () => {
  await ready();
  tap("Pin Lobby");
  tap("Note");
  type(await screen.findByPlaceholderText("A note for Lobby"), "Draft");
  tap(/Second note/);
  expect(fx.alert).toHaveBeenCalledWith("Discard draft?", expect.anything(), expect.any(Array));
  expect(screen.getByDisplayValue("Draft")).toBeTruthy();
  await act(async () => fx.alert.mock.calls[0][2][1].onPress());
  type(screen.getByDisplayValue("Second note"), "Edited");
  tap("Save");
  await screen.findByPlaceholderText("A note for Lobby");
  expect(fx.updateNote).toHaveBeenCalledWith({ id: "b", ownerId: "me", walkthroughId: "walk", text: "Edited" });
  type(screen.getByPlaceholderText("A note for Lobby"), "For lobby");
  tap("Done");
  await waitFor(() => expect(screen.queryByText("Done")).toBeNull());
  expect(fx.createNote).toHaveBeenCalledWith(expect.objectContaining({ nodeId: first.id, text: "For lobby" }));
  tap("Next page");
  expect(screen.queryByText("Pin Lobby")).toBeNull();
  expect(screen.getByTestId("plan").getAttribute("data-selected")).toBeNull();
  tap("Pages"); tap("Notes"); tap("New note");
  expect(screen.getByPlaceholderText("A note for the whole walkthrough")).toBeTruthy();
});

it("keeps failed node edits, retries only the changed fields and survives a post-write reload error", async () => {
  await ready();
  tap("Pin Lobby");
  fx.updateNode.mockRejectedValueOnce(new Error("No space"));
  type(screen.getByLabelText("Tag"), "New tag");
  tap("Note");
  await waitFor(() => expect(fx.alert).toHaveBeenCalled());
  expect(screen.getByDisplayValue("New tag")).toBeTruthy();
  fx.nodes.mockRejectedValueOnce(new Error("Read failed"));
  tap("Done");
  await waitFor(() => expect(screen.queryByText("Done")).toBeNull());
  expect(fx.updateNode).toHaveBeenCalledTimes(2);
  expect(fx.updateNode).toHaveBeenLastCalledWith({ id: first.id, ownerId: "me", walkthroughId: "walk", title: "New tag" });
  expect(screen.getByText(/Node saved on this device/)).toBeTruthy();
});

it("does not reassign an open note draft to the whole walkthrough if sync moves the pin to another page", async () => {
  const finish = await mountDuringPull();
  tap("Pin Lobby");
  tap("Note");
  type(await screen.findByPlaceholderText("A note for Lobby"), "Still for Lobby");
  fx.nodes.mockResolvedValue([{ ...first, page_index: 1 }, second]);
  await finish();
  tap("Done");
  await waitFor(() => expect(fx.createNote).toHaveBeenCalled());
  expect(fx.createNote).toHaveBeenCalledWith(expect.objectContaining({ nodeId: first.id, text: "Still for Lobby" }));
});

async function mountDuringPull() {
  let finish!: () => void;
  fx.pull.mockReturnValue(new Promise<void>(resolve => { finish = resolve; }));
  mount();
  await screen.findByText("Pin Lobby");
  return () => act(async () => finish());
}

it("retains a note draft for a remotely removed node without creating a detached note", async () => {
  const finish = await mountDuringPull();
  tap("Pin Lobby");
  tap("Note");
  type(await screen.findByPlaceholderText("A note for Lobby"), "Recoverable");
  fx.nodes.mockResolvedValue([second]);
  await finish();
  await act(async () => tap("Done"));
  expect(fx.createNote).not.toHaveBeenCalled();
  expect(screen.getByDisplayValue("Recoverable")).toBeTruthy();
});

it("keeps an open node tag edit when the node changes pages during a pull", async () => {
  const finish = await mountDuringPull();
  tap("Pin Lobby");
  type(screen.getByLabelText("Tag"), "Pending tag");
  fx.nodes.mockResolvedValue([{ ...first, page_index: 1 }, second]);
  await finish();
  expect(screen.getByDisplayValue("Pending tag")).toBeTruthy();
  tap("Done");
  await waitFor(() => expect(fx.updateNode).toHaveBeenCalledWith(expect.objectContaining({ id: first.id, title: "Pending tag" })));
});

it("does not overwrite a synced tag changed by a remote pull during editing", async () => {
  const finish = await mountDuringPull();
  tap("Pin Lobby");
  type(screen.getByLabelText("Tag"), "Local tag");
  fx.nodes.mockResolvedValue([{ ...first, title: "New server tag", base_updated_at: "2026-11-11T11:00:00Z" }, second]);
  await finish();
  await act(async () => tap("Done"));
  expect(fx.updateNode).not.toHaveBeenCalled();
  expect(screen.getByDisplayValue("Local tag")).toBeTruthy();
});

it("does not overwrite a synced note changed by a remote pull during editing", async () => {
  const finish = await mountDuringPull();
  tap("Pages"); tap("Notes"); tap("New note");
  tap(/First note/);
  type(screen.getByDisplayValue("First note"), "Local note");
  fx.notes.mockResolvedValue([{ ...notes[0], text: "New server note", base_updated_at: "2026-11-11T11:00:00Z" }, notes[1]]);
  await finish();
  await act(async () => tap("Done"));
  expect(fx.updateNote).not.toHaveBeenCalled();
  expect(screen.getByDisplayValue("Local note")).toBeTruthy();
});

it("ignores stale clipboard contents and keeps a failed write editable, then closes after local success even when reload fails", async () => {
  await ready();
  let paste!: (value: string) => void;
  fx.paste.mockReturnValue(new Promise<string>(resolve => { paste = resolve; }));
  tap("Pages"); tap("Notes"); tap("New note");
  tap(/First note/);
  tap("Paste");
  tap(/Second note/);
  await act(async () => paste("Old paste"));
  type(screen.getByDisplayValue("Second note"), "Retry note");
  fx.updateNote.mockRejectedValueOnce(new Error("No space"));
  await act(async () => tap("Done"));
  expect(screen.getByDisplayValue("Retry note")).toBeTruthy();
  fx.notes.mockRejectedValueOnce(new Error("Read failed"));
  await act(async () => tap("Done"));
  expect(screen.queryByText("Done")).toBeNull();
  expect(fx.updateNote).toHaveBeenCalledTimes(2);
  expect(screen.getByText(/Note saved on this device/)).toBeTruthy();
});

function confirm(label: string) {
  const actions = fx.alert.mock.calls.at(-1)?.[2] as { text: string; onPress?: () => void }[];
  const action = actions?.find(row => row.text === label);
  expect(action?.onPress).toBeTruthy();
  action!.onPress!();
}

it("rechecks the synced note when confirming a delete after a remote edit", async () => {
  const finish = await mountDuringPull();
  tap("Pages"); tap("Notes"); tap("New note");
  tap(/First note/);
  tap("Delete note");
  fx.notes.mockResolvedValue([{ ...notes[0], text: "New server note", base_updated_at: "2026-11-11T11:00:00Z" }, notes[1]]);
  await finish();
  await act(async () => confirm("Delete"));
  expect(fx.deleteNote).not.toHaveBeenCalled();
  expect(fx.alert).toHaveBeenCalledTimes(2);
});

async function addMedia() {
  tap("Pin Lobby");
  await act(async () => tap("Add media"));
  // The two sources come up as a sheet of rows, in the app (no system sheet).
  expect(screen.getByRole("heading", { name: "Add media" })).toBeTruthy();
  expect(fx.alert).not.toHaveBeenCalled();
}

it("keeps the original target for a video captured while a synced pin moves pages", async () => {
  const finish = await mountDuringPull();
  await addMedia();
  act(() => tap("Camera"));
  const capture = fx.camera.mock.calls.at(-1)![0];
  fx.nodes.mockResolvedValue([{ ...first, page_index: 1 }, second]);
  await finish();
  await act(async () => { await capture({ kind: "video", uri: "file:///clip.mp4" }); });
  expect(fx.saveMedia).toHaveBeenCalledWith(expect.objectContaining({ nodeId: first.id, kind: "video" }));
});

it("handles a node deletion during capture with a user-visible error", async () => {
  const finish = await mountDuringPull();
  await addMedia();
  act(() => tap("Camera"));
  const capture = fx.camera.mock.calls.at(-1)![0];
  fx.nodes.mockResolvedValue([second]);
  await finish();
  await act(async () => { await capture({ kind: "photo", uri: "file:///photo.jpg" }); });
  expect(fx.saveMedia).not.toHaveBeenCalled();
  expect(fx.alert).toHaveBeenCalledTimes(1);
});

it("rechecks the node after a library photo is picked and its bytes are copied", async () => {
  const finish = await mountDuringPull();
  await addMedia();
  fx.pick.mockResolvedValue({ assets: [{ uri: "file:///library.jpg" }] });
  let copied!: () => void;
  fx.copy.mockReturnValue(new Promise<string>(resolve => { copied = () => resolve("file:///local.jpg"); }));
  await act(async () => tap("Photo library"));
  expect(fx.copy).toHaveBeenCalled();
  fx.nodes.mockResolvedValue([second]);
  await finish();
  await act(async () => copied());
  expect(fx.saveMedia).not.toHaveBeenCalled();
  expect(fx.alert).toHaveBeenCalledTimes(1);
});

it("does not report a failed photo save when only its preview reload failed", async () => {
  await ready();
  await addMedia();
  fx.pick.mockResolvedValue({ assets: [{ uri: "file:///library.jpg" }] });
  fx.listMedia.mockRejectedValueOnce(new Error("Reload failed"));
  await act(async () => tap("Photo library"));
  expect(fx.saveMedia).toHaveBeenCalledTimes(1);
  expect(fx.alert).not.toHaveBeenCalledWith(expect.stringContaining("Couldn’t add photo"));
  expect(screen.getByText(/saved on this device/i)).toBeTruthy();
});

it("allows a second local tag edit after the first blur saved but the following read failed", async () => {
  await ready();
  tap("Pin Lobby");
  const tag = screen.getByLabelText("Tag");
  type(tag, "First local edit");
  fx.nodes.mockRejectedValueOnce(new Error("Reload failed"));
  await act(async () => { fireEvent.blur(tag); });
  expect(fx.updateNode).toHaveBeenCalledTimes(1);
  type(tag, "Final local edit");
  fx.nodes.mockResolvedValue([{ ...first, title: "Final local edit", synced: 0 }, second]);
  await act(async () => tap("Done"));
  expect(fx.updateNode).toHaveBeenLastCalledWith(expect.objectContaining({ title: "Final local edit" }));
  expect(screen.queryByText("Done")).toBeNull();
});

it("does not overwrite a concurrent location update when only the tag changes", async () => {
  const finish = await mountDuringPull();
  tap("Pin Lobby");
  type(screen.getByLabelText("Tag"), "New local tag");
  fx.nodes.mockResolvedValue([{ ...first, location: "New server location", base_updated_at: "2026-11-11T11:00:00Z" }, second]);
  await finish();
  await act(async () => tap("Done"));
  expect(fx.updateNode).toHaveBeenCalledWith({ id: first.id, ownerId: "me", walkthroughId: "walk", title: "New local tag" });
});

it("rechecks the synced node before confirming a delete after a remote edit", async () => {
  const finish = await mountDuringPull();
  tap("Pin Lobby");
  tap("Delete");
  fx.nodes.mockResolvedValue([{ ...first, title: "New server tag", base_updated_at: "2026-11-11T11:00:00Z" }, second]);
  await finish();
  await act(async () => confirm("Delete"));
  expect(fx.deleteNode).not.toHaveBeenCalled();
  expect(fx.alert).toHaveBeenCalledTimes(2);
});

it("reopens the saved text, not a stale row, after an edit succeeds and the subsequent note list reload fails", async () => {
  await ready();
  tap("Pages"); tap("Notes"); tap("New note");
  tap(/First note/);
  type(screen.getByDisplayValue("First note"), "Saved edit");
  fx.notes.mockRejectedValueOnce(new Error("No read"));
  await act(async () => tap("Save"));
  expect(fx.updateNote).toHaveBeenCalledTimes(1);
  expect(screen.queryByText("First note")).toBeNull();
  tap(/Saved edit/);
  expect(screen.getByDisplayValue("Saved edit")).toBeTruthy();
});

it("keeps a newly saved note visible even if the following reload fails", async () => {
  await ready();
  tap("Pages"); tap("Notes"); tap("New note");
  type(screen.getByPlaceholderText("A note for the whole walkthrough"), "Newly saved note");
  fx.createNote.mockResolvedValueOnce("new-id");
  fx.notes.mockRejectedValueOnce(new Error("No read"));
  await act(async () => tap("Add note"));
  expect(fx.createNote).toHaveBeenCalledTimes(1);
  expect(screen.getByText("Newly saved note")).toBeTruthy();
});

it("removes a deleted note even if the following reload fails", async () => {
  await ready();
  tap("Pages"); tap("Notes"); tap("New note");
  tap(/First note/);
  tap("Delete note");
  fx.notes.mockRejectedValueOnce(new Error("No read"));
  await act(async () => confirm("Delete"));
  expect(fx.deleteNote).toHaveBeenCalledTimes(1);
  expect(screen.queryByText("First note")).toBeNull();
});

it("stores one photo when its callback fires twice before the first copy finishes", async () => {
  await ready();
  await addMedia();
  act(() => tap("Camera"));
  const capture = fx.camera.mock.calls.at(-1)![0];
  const photo = { kind: "photo", uri: "file:///photo.jpg" };
  await act(async () => { await Promise.all([capture(photo), capture(photo)]); });
  expect(fx.saveMedia).toHaveBeenCalledTimes(1);
  expect(fx.copy).toHaveBeenCalledTimes(1);
});

it("navigates by thumbnail, page number and arrows without stale selection or invalid jumps", async () => {
  await ready();
  tap("Pages");
  tap("Page 2, 1 node");
  expect(screen.getByText("Pin Riser")).toBeTruthy();
  tap("Pages");
  // Survey's Pages tab: the page on screen in a chip, then "/ N pages".
  expect(screen.getByText("/ 2 pages")).toBeTruthy();
  expect(screen.queryByLabelText("Page number")).toBeNull();
  tap("Close drawer");
  tap("Page 2 of 2. Go to page");
  type(screen.getByLabelText("Page number"), "1");
  fireEvent.blur(screen.getByLabelText("Page number"));
  expect(await screen.findByText("Pin Lobby")).toBeTruthy();
  tap("Next page");
  tap("Previous page");
  expect(screen.getByRole<HTMLButtonElement>("button", { name: "Previous page" }).disabled).toBe(true);
});

it("jumps to an off-page node from a filtered list, then copies its note text", async () => {
  await ready();
  tap("All nodes");
  type(screen.getByLabelText("Find a node"), "Riser");
  tap(/Riser, .*page 2/);
  expect(screen.getByLabelText<HTMLInputElement>("Tag").value).toBe("Riser");
  tap("Second note");
  await screen.findByDisplayValue("Second note");
  tap("Copy");
  expect(fx.clipboard).toHaveBeenCalledWith("Second note");
});

it("offers the same local export from Capture without opening the web or sharing automatically", async () => {
  await ready();
  await act(async () => tap("Share or export"));
  expect(fx.clipboard).not.toHaveBeenCalled();
  await act(async () => tap("Copy node list"));
  expect(fx.clipboard.mock.calls[0][0]).toContain("Lobby");
  expect(fx.clipboard.mock.calls[0][0]).toContain("Riser");
});

it("recovers from thrown sync failures, rejects overlapping retries and sends one sync when online again", async () => {
  await ready();
  let fail!: (error: Error) => void;
  fx.sync.mockReturnValueOnce(new Promise((_, reject) => { fail = reject; }));
  expect(screen.queryByRole("button", { name: "Retry now" })).toBeNull();
  tap(/Save status/);
  tap("Retry now");
  tap(/Save status/);
  tap("Syncing…");
  tap("Close Save status");
  expect(fx.sync).toHaveBeenCalledTimes(1);
  await act(async () => fail(new Error("offline")));
  expect(screen.getByText(/Your local changes are still on this device/)).toBeTruthy();
  await act(async () => tap(/Retry/));
  expect(fx.sync).toHaveBeenCalledTimes(2);
  expect(screen.queryByText(/Synced /)).toBeNull();
  expect(screen.queryByText(/Retry/)).toBeNull();
});

it.each([
  [{ outcome: "offline" }, /Offline.*queued/],
  [{ outcome: "aborted" }, /signed-in account changed/],
  [{ deadLettered: 1 }, /need attention/],
  [{ failed: 1 }, /remain queued to retry/],
  [{ delayed: 1 }, /waiting to retry/],
] as const)("does not claim success for an interrupted sync %j", async (result, notice) => {
  await ready();
  fx.sync.mockResolvedValueOnce(result);
  tap(/Save status/);
  await act(async () => tap("Retry now"));
  expect(screen.getByText(notice)).toBeTruthy();
  expect(screen.queryByText(/Synced /)).toBeNull();
});

function mountRecording() {
  fx.recording.mockReturnValue({ active: {
    recordingId: "take", ownerId: "me", walkthroughId: "walk", startedAtMs: Date.now() - 21000,
    recorder: { getStatus: () => ({ durationMillis: 21000 }) },
  } });
  return ready();
}

it("links a new node photo with the current recording and the exact 15 second window on each side", async () => {
  await mountRecording();
  await addMedia();
  act(() => tap("Camera"));
  const capture = fx.camera.mock.calls.at(-1)![0];
  await act(async () => { await capture({ kind: "photo", uri: "file:///photo.jpg" }); });
  expect(fx.audioRange).toHaveBeenCalledWith({
    id: "audio-clip", nodeId: "one", mediaAssetId: "asset-1", ownerId: "me",
    walkthroughId: "walk", recordingId: "take", startMs: 6000, endMs: 36000, durationMs: 30000,
  });
});

it("preserves the saved photo and reports a failed audio link separately", async () => {
  await mountRecording();
  fx.audioRange.mockRejectedValueOnce(new Error("No link"));
  tap("Pages"); tap("Media"); tap("Add walkthrough photo or video");
  act(() => tap("Camera"));
  const capture = fx.camera.mock.calls.at(-1)![0];
  await act(async () => { await capture({ kind: "photo", uri: "file:///photo.jpg" }); });
  expect(fx.saveMedia).toHaveBeenCalledTimes(1);
  expect(fx.audioRange).toHaveBeenCalledWith(expect.objectContaining({ nodeId: null }));
  expect(screen.getByText(/saved on this device.*audio clip/i)).toBeTruthy();
});

it("has Record at the left of the dock and the Nodes at the right, as the web screens do", async () => {
  await ready();
  const names = screen.getAllByRole("button").map((b) => b.getAttribute("aria-label"));
  const [record, pages, nodes] = ["Start recording", "Pages", "All nodes"].map((name) => names.lastIndexOf(name));
  expect(record).toBeGreaterThan(-1);
  expect(record).toBeLessThan(pages);
  expect(pages).toBeLessThan(nodes);
});

it("shows an actionable recording start failure and remains ready to retry", async () => {
  await ready();
  fx.start.mockResolvedValue({ executed: true, result: { ok: false, alert: "Allow microphone access" } });
  await act(async () => tap("Start recording"));
  expect(fx.alert).toHaveBeenCalledWith("Allow microphone access");
  expect(fx.start).toHaveBeenCalledWith(expect.objectContaining({ ownerId: "me", walkthroughId: "walk" }));
});

it("keeps the recorder in place when stopping fails and routes Back through the active controller", async () => {
  await mountRecording();
  fx.stop.mockResolvedValue({ executed: true, result: { ok: false, reason: "stop_failed" } });
  await act(async () => tap("Stop recording"));
  expect(fx.alert).toHaveBeenCalledWith(expect.stringContaining("Try tapping Stop again"));
  tap("Back to documents");
  expect(fx.back).toHaveBeenCalledWith(fx.onClose);
});

const floor = { id: "f", name: "First", active_asset_id: "a" };
const hiddenFirst = { floorId: "f", assetId: "a", pageIndex: 0, hidden: true };
it("opens a sparse copy by identity, counts only visible pages and skips the hidden original", async () => {
  const copy = { floorId: "f", assetId: "a", pageIndex: 1_000_001, sourcePageIndex: 1, rotation: 90 };
  fx.order.mockResolvedValue({ data: { page_order: [copy, hiddenFirst] } });
  fx.loadFloors.mockResolvedValue({ data: [floor] });
  fx.nodes.mockResolvedValue([first, second, { ...first, id: "copy", title: "Copy", page_index: copy.pageIndex }]);
  await ready();
  await screen.findByText("Pin Copy");
  expect(screen.queryByText("Pin Lobby")).toBeNull();
  tap("Pages");
  tap("Page 2, 1 node");
  expect(screen.getByText("Pin Riser")).toBeTruthy();
  tap("Previous page");
  expect(screen.getByText("Pin Copy")).toBeTruthy();
});

it("keeps the account’s last page order if both network requests fail", async () => {
  fx.cachedLayout.mockResolvedValue(JSON.stringify({ floors: [floor], order: [hiddenFirst] }));
  fx.loadFloors.mockRejectedValue(new Error("offline"));
  fx.order.mockRejectedValue(new Error("offline"));
  await ready();
  expect(fx.cachedLayout).toHaveBeenCalledWith("walkthrough.pages.me.walk");
  await screen.findByText("Pin Riser");
  expect(screen.getByLabelText("Page 1 of 1. Go to page")).toBeTruthy();
});

it("shows an empty floor instead of reintroducing a deleted last sheet", async () => {
  fx.loadFloors.mockResolvedValue({ data: [floor] });
  fx.order.mockResolvedValue({ data: { page_order: [hiddenFirst, { ...hiddenFirst, pageIndex: 1 }] } });
  await ready();
  await screen.findByText("There are no visible pages on this floor.");
  expect(screen.queryByTestId("plan")).toBeNull();
  expect(screen.queryByLabelText("Page 1 of 1. Go to page")).toBeNull();
});

it("saves a photo even when the recorder cannot report duration", async () => {
  fx.recording.mockReturnValue({ active: {
    recordingId: "take", ownerId: "me", walkthroughId: "walk", startedAtMs: Date.now() - 21000,
    recorder: { getStatus: () => { throw new Error("interrupted"); } },
  } });
  await ready();
  tap("Pages"); tap("Media"); tap("Add walkthrough photo or video");
  act(() => tap("Camera"));
  await act(async () => { await fx.camera.mock.calls.at(-1)![0]({ kind: "photo", uri: "file:///photo.jpg" }); });
  expect(fx.saveMedia).toHaveBeenCalledTimes(1);
  expect(fx.audioRange).toHaveBeenCalledWith(expect.objectContaining({ recordingId: "take", mediaAssetId: "asset-1" }));
});

it("continues upload after a successful stop even if reading local audio status fails", async () => {
  await mountRecording();
  fx.stop.mockResolvedValue({ executed: true, result: {
    ok: true, ownerId: "me", walkthroughId: "walk", capture: { recordingId: "take" }, durationMs: 21000, levelSamples: [],
  } });
  fx.audioStatus.mockRejectedValue(new Error("status unavailable"));
  await act(async () => tap("Stop recording"));
  await waitFor(() => expect(fx.sync).toHaveBeenCalledWith("me", { afterWrite: true }));
  expect(screen.getByText("Master audio status unavailable.")).toBeTruthy();
});

it("prevents oversized saves and pastes without truncating or replacing a draft", async () => {
  await ready();
  tap("Pages"); tap("Notes"); tap("New note");
  const input = screen.getByPlaceholderText("A note for the whole walkthrough") as HTMLInputElement;
  type(input, "Current draft");
  fx.paste.mockResolvedValue("x".repeat(1_000_000));
  await act(async () => tap("Paste"));
  expect(input.value.length).toBe("Current draft".length);
  type(input, "x".repeat(1_000_001));
  await act(async () => tap("Done"));
  expect(fx.createNote).not.toHaveBeenCalled();
  expect(fx.alert).toHaveBeenCalledWith(expect.stringContaining("Note is too long"));
  expect(input.value.length).toBe(1_000_001);
});

it("keeps the complete text when reopening and copying a long preview", async () => {
  const text = "123456789".repeat(1000) + "last word";
  fx.notes.mockResolvedValue([{ ...notes[0], text }]);
  await ready();
  tap("Pages"); tap("Notes"); tap("New note");
  expect(screen.queryByText(/last word/)).toBeNull();
  tap(/123456789/);
  await act(async () => tap("Copy"));
  expect(fx.clipboard).toHaveBeenCalledWith(text);
});

it("shows the current zoom, applies each fit mode and blocks invalid numeric zoom", async () => {
  await ready();
  for (const mode of ["width", "height", "page"]) {
    tap("View");
    tap("Fit " + mode);
    expect(fx.zoom).toHaveBeenLastCalledWith(mode);
  }
  tap("View");
  expect(screen.getByText("175%")).toBeTruthy();
  tap("Zoom in");
  expect(fx.zoom).toHaveBeenLastCalledWith(219);
  tap("Zoom out");
  expect(fx.zoom).toHaveBeenLastCalledWith(175);
  expect(fx.zoom).toHaveBeenCalledTimes(5);
});

// KAL-949: Survey's phone View card: a "View" title, the Fit row of pictures
// with the chosen value under its name, and a pick leaves the card open.
it("keeps the View card open on a fit pick and names the fit in use", async () => {
  await ready();
  tap("View");
  expect(screen.getByText("View")).toBeTruthy();
  tap("Fit width");
  expect(fx.zoom).toHaveBeenLastCalledWith("width");
  expect(screen.getByRole("button", { name: "Close View options" })).toBeTruthy();
  expect(screen.getByText("Width")).toBeTruthy();
  tap("Close View options");
  expect(screen.queryByRole("button", { name: "Close View options" })).toBeNull();
});

it("keeps Survey's two-column Pages grid, with no column picker", async () => {
  await ready();
  tap("Pages");
  expect(screen.queryByRole("button", { name: "3 columns" })).toBeNull();
  expect(screen.getByText("/ 2 pages")).toBeTruthy();
  tap("Page 2, 1 node");
  expect(screen.getByText("Pin Riser")).toBeTruthy();
  tap("Pages");
  tap("Close drawer");
  expect(screen.getByText("Pin Riser")).toBeTruthy();
});

it("offers a replacement floor even when it is the only one left online", async () => {
  fx.loadFloors.mockResolvedValue({ data: [{ ...floor, name: "New floor", id: "new" }] });
  fx.nodes.mockResolvedValue([first, { ...second, title: "Room B", floor_id: "new", page_index: 0 }]);
  await ready();
  tap("More document options");
  tap("New floor");
  expect(screen.getByText("Pin Room B")).toBeTruthy();
  expect(screen.queryByText("Pin Lobby")).toBeNull();
});

it("keeps paper guides across pages and lets the user return to a plain plan", async () => {
  await ready();
  const guide = () => screen.getByTestId("plan").dataset.paper;
  expect(guide()).toBe("Plain");
  tap("View");
  tap("Graph");
  tap("Pages");
  tap("Page 2, 1 node");
  expect(guide()).toBe("Graph");
  for (const kind of ["Ruled", "Plain"]) {
    tap("View");
    tap(kind);
    expect(guide()).toBe(kind);
  }
  expect(fx.zoom).not.toHaveBeenCalled();
});

it("saves only on request after the bridge verifies the calibration in PDF points", async () => {
  fx.loadFloors.mockResolvedValue({ data: [floor] });
  fx.saveMeasurement.mockResolvedValue(undefined);
  await ready();
  tap("Measure");
  tap("Draw on test plan");
  tap("Corner 2");
  tap("Set scale");
  type(screen.getByLabelText("Known distance"), "10");
  tap("Meters");
  tap("Apply scale");
  tap("Draw on test plan");
  tap("Corner 2");
  expect(screen.queryByRole("button", { name: "Save measurement" })).toBeNull();
  tap("Verify test paper size");
  expect(screen.getByText("10.00 m")).toBeTruthy();
  expect(fx.saveMeasurement).not.toHaveBeenCalled();
  await act(async () => tap("Save measurement"));
  expect(fx.saveMeasurement).toHaveBeenCalledExactlyOnceWith("Length", [
    { xPct: .2, yPct: .6 }, { xPct: .5, yPct: .3 },
  ], { ptPerUnit: Math.hypot(240, 120) / 10, unit: "m", label: "10 m (calibrated)" });
  expect(screen.queryByRole("button", { name: "Save measurement" })).toBeNull();
});

it("keeps measurement previews out of saved ink and adds number labels only with Counter", async () => {
  await ready();
  tap("Measure");
  tap("Draw on test plan");
  tap("Corner 2");
  tap("Set scale");
  type(screen.getByLabelText("Known distance"), "10");
  tap("Meters");
  tap("Apply scale");
  tap("Draw on test plan");
  tap("Corner 2");
  expect(screen.getByText("10 m")).toBeTruthy();
  tap("Area");
  tap("Draw on test plan");
  tap("Corner 2");
  tap("Corner 3");
  expect(screen.getByText(/m²$/)).toBeTruthy();
  expect(fx.create).not.toHaveBeenCalled();
  expect(fx.draw).not.toHaveBeenCalled();
  tap("Counter");
  tap("Draw on test plan");
  expect(fx.count).toHaveBeenCalledWith({ xPct: 0.2, yPct: 0.6 }, 400, 200);
});

it("places one polygon per Finish and clears partial shapes between pages", async () => {
  await ready();
  tap("Shapes");
  tap("Polygon");
  tap("Draw on test plan");
  tap("Corner 2");
  tap("Finish shape");
  expect(fx.create).not.toHaveBeenCalled();
  tap("Corner 3");
  tap("Undo point");
  tap("Corner 3");
  tap("Finish shape");
  expect(fx.create).toHaveBeenCalledWith("polygon", [
    { xPct: 0.2, yPct: 0.6 }, { xPct: 0.5, yPct: 0.3 }, { xPct: 0.8, yPct: 0.7 },
  ]);
  tap("Polyline");
  tap("Corner 2");
  tap("Next page");
  tap("Corner 3");
  tap("Finish shape");
  expect(fx.create).toHaveBeenCalledTimes(1);
  tap("Cancel shape");
  expect(screen.getByTestId("plan").dataset.tool).toBeUndefined();
  tap("Text");
  tap("Draw on test plan");
  expect(fx.draw.mock.calls.at(-1)?.[0]).toBe("text");
});

it("switches drawing tools on the plan and exits drawing when selecting nodes", async () => {
  await ready();
  tap("Draw");
  const current = () => screen.getByTestId("plan").dataset.tool;
  expect(current()).toBe("pen");
  // A group's tools are in the rail (Survey's phone), never in the pinned bar.
  for (const [group, tool] of [[null, "Highlighter"], ["Shapes", "Rectangle"], [null, "Ellipse"], [null, "Line"], [null, "Arrow"],
    ["Draw", "Eraser"], ["Text", "Callout"]] as const) {
    if (group) tap(group);
    tap(tool);
    expect(current()).toBe(tool.toLowerCase());
  }
  tap("Select");
  expect(current()).toBeUndefined();
  expect(screen.queryByRole("button", { name: "Highlighter" })).toBeNull();
});

it.each(["stable", "nightly"])("opens only the matching %s document after saving and a deliberate tap", async channel => {
  fx.channel.mockReturnValue(channel);
  await ready();
  tap("Draw");
  tap("More document options");
  tap("More tools on web");
  expect(fx.openWeb).not.toHaveBeenCalled();
  const write = Promise.withResolvers<void>();
  fx.writes.mockReturnValueOnce(write.promise);
  tap("Open document on web");
  tap("Open document on web");
  expect(fx.webCheck).not.toHaveBeenCalled();
  await act(async () => write.resolve());
  expect(fx.webCheck).toHaveBeenCalledWith("me", "walk");
  const host = channel === "nightly" ? "walkthru-nightly" : "walkthru";
  expect(fx.openWeb.mock.calls).toEqual([["https://" + host + ".kalvoe.com/walkthroughs/walk"]]);
});

it.each(["active", "starting", "stopping", "unsynced", "save failed", "closed"])("blocks a web tool handoff when %s", async reason => {
  await ready();
  tap("More document options");
  tap("More tools on web");
  if (reason === "save failed") fx.writes.mockRejectedValueOnce(new Error("storage full"));
  const gate = Promise.withResolvers<boolean>();
  fx.webCheck.mockReturnValueOnce(gate.promise);
  tap("Open document on web");
  if (reason === "closed") tap("Dismiss");
  if (["active", "starting", "stopping"].includes(reason)) fx.recording.mockReturnValue({ [reason]: true });
  await act(async () => gate.resolve(reason !== "unsynced"));
  expect(fx.openWeb).not.toHaveBeenCalled();
  if (reason !== "closed") expect(screen.getByText(/Finish recording|Sync all changes|Couldn’t open/)).toBeTruthy();
});

const planMark = {
  id: "box", floor_id: "f", walkthrough_id: "walk", version: 7, page_index: 0, deleted_at: null,
  stroke: { widthPx: 3, opacity: 0.5, shape: { kind: "rect" } },
};

it("keeps recording and deletes only the chosen mark from its menu at once, with Undo available", async () => {
  fx.marks.mockReturnValue([planMark, { ...planMark, id: "another" }]);
  await mountRecording();
  openMark("box");
  expect(menuOpen()).toBe(true);
  // Survey's menu: rows, never a sheet with a title and a style summary.
  expect(screen.queryByText("Rectangle")).toBeNull();
  tap("Close Markup actions");
  expect(fx.markRemove).not.toHaveBeenCalled();
  openMark("box");
  await act(async () => tap("Delete"));
  expect(fx.markRemove.mock.calls).toEqual([[planMark]]);
  expect(fx.alert).not.toHaveBeenCalled();
  // The deleted mark leaves the page (as the next read shows).
  fx.marks.mockReturnValue([{ ...planMark, id: "another" }]);
  tap("Select another");
  tap("Undo");
  expect(fx.undo).toHaveBeenCalledWith("undo");
  expect(fx.stop).not.toHaveBeenCalled();
  expect(fx.deleteNode).not.toHaveBeenCalled();
});

it("does not overlap Duplicate actions and leaves a failed action visible for retry", async () => {
  fx.marks.mockReturnValue([planMark]);
  const pending = Promise.withResolvers<void>();
  fx.markDuplicate.mockReturnValueOnce(pending.promise);
  await ready();
  openMark("box");
  await act(async () => tap("Duplicate"));
  expect(menuOpen()).toBe(false);
  await act(async () => tap("Duplicate"));
  expect(fx.markDuplicate.mock.calls).toEqual([[planMark]]);
  await act(async () => pending.reject(new Error("Storage full")));
  expect(screen.getByText("Storage full")).toBeTruthy();
  await act(async () => tap("Duplicate"));
  expect(fx.markDuplicate).toHaveBeenCalledTimes(2);
  expect(fx.markRemove).not.toHaveBeenCalled();
});

it.each([true, false])("offers no edits on a view-only markup (locked %s)", async locked => {
  fx.marks.mockReturnValue([{ ...planMark, stroke: { ...planMark.stroke, locked } }]);
  fx.markEdit.mockReturnValue(locked);
  await ready();
  openMark("box");
  expect(screen.getByText(locked ? "Locked markup" : "View only on this device")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Duplicate" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Delete" })).toBeNull();
  tap("More tools on web");
  expect(fx.openWeb).not.toHaveBeenCalled();
  expect(screen.getByRole("button", { name: "Open document on web" })).toBeTruthy();
});

it("closes the mark menu when its mark changes revision or the page turns", async () => {
  fx.marks.mockReturnValue([planMark]);
  await ready();
  openMark("box");
  fx.marks.mockReturnValue([{ ...planMark, version: 8 }]);
  tap(/Save status/);
  await act(async () => tap("Retry now"));
  expect(menuOpen()).toBe(false);
  openMark("box");
  expect(menuOpen()).toBe(true);
  tap("Next page");
  expect(menuOpen()).toBe(false);
  expect(fx.markRemove).not.toHaveBeenCalled();
});

it("allows a tap in Pan or Select and keeps node taps on their original sheet", async () => {
  fx.marks.mockReturnValue([planMark]);
  await ready();
  expect(screen.getByTestId("plan").dataset.pan).toBe("true");
  expect(screen.getByText("Select box")).toBeTruthy();
  tap("Place nodes");
  expect(screen.queryByText("Select box")).toBeNull();
  tap("Draw");
  expect(screen.queryByText("Select box")).toBeNull();
  tap("Select");
  openMark("box");
  tap("Close Markup actions");
  tap("Pin Lobby");
  expect(menuOpen()).toBe(false);
  expect(screen.getByRole("button", { name: "Delete" })).toBeTruthy();
  expect(fx.markRemove).not.toHaveBeenCalled();
});

it("shows whole-mark erasure, starts at Survey’s 20 and retains the chosen diameter when switching tools", async () => {
  await ready();
  tap("Draw");
  tap("Eraser");
  expect(screen.getByText("Whole mark")).toBeTruthy();
  tap("Draw on test plan");
  for (const diameter of [1, 100, 12, 24, 48]) {
    tap("Eraser size");
    tap("Eraser diameter " + diameter + " points");
    expect(screen.getByRole("button", { name: "Eraser size" }).textContent).toBe(String(diameter));
    tap("Draw on test plan");
  }
  tap("Pen");
  expect(screen.queryByText("Whole mark")).toBeNull();
  tap("Eraser");
  tap("Draw on test plan");
  expect(fx.draw.mock.calls.map(call => call[5])).toEqual([10, 0.5, 50, 6, 12, 24, 24]);
  for (const call of fx.draw.mock.calls) expect(call.slice(0, 5)).toEqual(["eraser", [{ xPct: 0.2, yPct: 0.6 }], 800, 400, 2]);
});

it("saves new eraser sizes alongside old pins and uses their diameters after reopening", async () => {
  const key = "walkthru.pins.me";
  let saved = JSON.stringify([{ tool: "eraser", radius: 12 }]);
  fx.cachedLayout.mockImplementation(async (name: string) => name === key ? saved : null);
  fx.writeStorage.mockImplementation(async (name: string, value: string) => { if (name === key) saved = value; });
  await ready();
  tap("Draw");
  tap("Eraser");
  for (const diameter of [1, 20, 100]) {
    tap("Eraser size");
    tap("Eraser diameter " + diameter + " points");
    tap("Pinned tools");
    await act(async () => tap("Pin current tool"));
    tap("Done");
  }
  expect(JSON.parse(saved).map((pin: { radius: number }) => pin.radius)).toEqual([12, 0.5, 10, 50]);
  cleanup();
  fx.loadFloors.mockClear();
  await ready();
  for (const diameter of [24, 1, 20, 100]) {
    tap("Use pinned eraser " + diameter + " pt");
    expect(screen.getByRole("button", { name: "Eraser size" }).textContent).toBe(String(diameter));
    tap("Draw on test plan");
    tap("Pan");
  }
  expect(fx.draw.mock.calls.map(call => call[5])).toEqual([12, 0.5, 10, 50]);
});

const linePoints = [{ xPct: 0.2, yPct: 0.2 }, { xPct: 0.65, yPct: 0.6 }];
const existingCallout: PlanMark = {
  ...planMark, id: "callout", kind: "pen", stroke: makeStroke("callout", linePoints, "Original"),
};

it("edits a selected callout's words in its text sheet and its frame live from the strip, keeping its path, leader and identity", async () => {
  const format = { fillColor: "#ffffff", fillOpacity: 0.75, borderColor: "#223344" };
  const mark = { ...existingCallout, stroke: { ...existingCallout.stroke, stackOrder: 8,
    text: { ...existingCallout.stroke.text!, format } } };
  fx.marks.mockReturnValue([planMark, mark]);
  await ready();
  openMark("callout");
  tap("Edit text");
  const save = () => screen.getByRole("button", { name: "Save" }) as HTMLButtonElement;
  expect(save().disabled).toBe(true);
  const input = screen.getByLabelText("Callout text");
  expect((input as HTMLInputElement).value).toBe("Original");
  type(input, "   ");
  expect(save().disabled).toBe(true);
  expect(screen.getByText("Enter callout text.")).toBeTruthy();
  type(input, " Check ceiling ");
  await act(async () => tap("Save"));
  expect(fx.markUpdate.mock.calls).toEqual([[mark, { ...mark.stroke,
    text: { ...mark.stroke.text, value: "Check ceiling" } }]]);
  expect(updatedPlanMark(mark, fx.markUpdate.mock.calls[0]![1])).toMatchObject({ id: "callout", version: 8 });
  expect(mark.stroke.text.value).toBe("Original");
  expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
  // Survey: the strip is the picked mark's; each change is one write.
  tap("Line width");
  await act(async () => tap("1.5 pt"));
  expect(fx.markUpdate.mock.calls[1]).toEqual([mark, { ...mark.stroke, text: { ...mark.stroke.text, format: { ...format, borderWidth: 2 } } }]);
  tap("Border and fill colors");
  expect(screen.getByText("Tool settings callout stroke")).toBeTruthy();
  tap("Close tool settings");
  tap("More callout settings");
  await act(async () => tap("Set opacity 75%"));
  expect(fx.markUpdate.mock.calls[2]).toEqual([mark, { ...mark.stroke, text: { ...mark.stroke.text, format: { ...format, borderOpacity: 0.75 } } }]);
  expect(fx.markDuplicate).not.toHaveBeenCalled();
  expect(fx.markRemove).not.toHaveBeenCalled();
});

it.each(["rectangle", "ellipse", "pen", "line", "arrow", "highlighter"] as const)(
  "applies style to the selected %s only, live from its strip, and preserves geometry", async tool => {
    const stroke = makeStroke(tool, linePoints);
    const mark: PlanMark = { ...planMark, kind: tool === "highlighter" ? "highlighter" : "pen", stroke };
    fx.marks.mockReturnValue([mark, existingCallout]);
    await ready();
    tap("Select box");
    const highlighter = tool === "highlighter";
    const two = tool === "rectangle" || tool === "ellipse";
    if (!two) await act(async () => tap(highlighter ? "Pink" : "Blue"));
    tap("Line width");
    await act(async () => tap((highlighter ? "9" : "5") + " pt"));
    const calls = fx.markUpdate.mock.calls;
    expect(calls).toEqual([
      ...(two ? [] : [[mark, { ...stroke, color: highlighter ? "#f472b6" : "#0000ff" }]]),
      [mark, { ...stroke, widthPx: highlighter ? 12 : 6.667 }],
    ]);
    for (const [, next] of calls) expect(next.geometry).toBe(stroke.geometry);
    expect(updatedPlanMark(mark, calls[0]![1])).toMatchObject({ id: mark.id, version: 8 });
  });

it("keeps a text edit through a failed save, prevents double writes and lets the owner retry", async () => {
  fx.marks.mockReturnValue([existingCallout]);
  const pending = Promise.withResolvers<void>();
  fx.markUpdate.mockReturnValueOnce(pending.promise);
  await ready();
  openMark("callout");
  tap("Edit text");
  type(screen.getByLabelText("Callout text"), "Replace sign");
  tap("Save");
  tap("Save");
  tap("Dismiss");
  expect(fx.markUpdate).toHaveBeenCalledTimes(1);
  await act(async () => pending.reject(new Error("No storage space")));
  expect(screen.getByText("No storage space")).toBeTruthy();
  expect((screen.getByLabelText("Callout text") as HTMLInputElement).value).toBe("Replace sign");
  await act(async () => tap("Save"));
  expect(fx.markUpdate).toHaveBeenCalledTimes(2);
  expect(fx.markUpdate.mock.calls[1]).toEqual([existingCallout, { ...existingCallout.stroke,
    text: { ...existingCallout.stroke.text, value: "Replace sign" } }]);
});

it.each(["locked", "unsupported", "viewer"] as const)("hides edits and adjustment for %s selections", async mode => {
  fx.marks.mockReturnValue([{ ...existingCallout, stroke: { ...existingCallout.stroke, locked: mode === "locked" } }]);
  fx.markEdit.mockReturnValue(mode !== "viewer");
  fx.canUpdate.mockReturnValue(mode !== "unsupported");
  await ready();
  openMark("callout");
  expect(screen.queryByRole("button", { name: "Edit text" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Adjust" })).toBeNull();
  expect(screen.getByRole("button", { name: "More tools on web" })).toBeTruthy();
  expect(fx.markUpdate).not.toHaveBeenCalled();
});

it("never reuses drafts across a same-version content replacement", async () => {
  fx.marks.mockReturnValue([existingCallout]);
  await ready();
  openMark("callout");
  tap("Edit text");
  type(screen.getByLabelText("Callout text"), "Old draft");
  fx.marks.mockReturnValue([{ ...existingCallout, stroke: makeStroke("callout", linePoints, "New server text") }]);
  tap(/Save status/);
  await act(async () => tap("Retry now"));
  expect(screen.queryByLabelText("Callout text")).toBeNull();
  openMark("callout");
  tap("Edit text");
  expect((screen.getByLabelText("Callout text") as HTMLInputElement).value).toBe("New server text");
  tap("Cancel");
  expect(fx.markUpdate).not.toHaveBeenCalled();
});

it("a late save never closes a newer selection's menu", async () => {
  const pending = Promise.withResolvers<void>();
  fx.markUpdate.mockReturnValueOnce(pending.promise);
  fx.marks.mockReturnValue([existingCallout, planMark]);
  await ready();
  openMark("callout");
  tap("Edit text");
  type(screen.getByLabelText("Callout text"), "Late");
  tap("Save");
  fx.marks.mockReturnValue([planMark]);
  tap(/Save status/);
  await act(async () => tap("Retry now"));
  openMark("box");
  await act(async () => pending.resolve());
  expect(menuOpen()).toBe(true);
});

it("preserves a hidden callout border and significant whitespace when changing only color", async () => {
  const text = { ...existingCallout.stroke.text!, value: " room ", format: { borderOpacity: 0 } };
  const mark = { ...existingCallout, stroke: { ...existingCallout.stroke, text } };
  fx.marks.mockReturnValue([mark]);
  fx.canUpdate.mockImplementation(updatablePlanMark);
  await ready();
  tap("Select callout");
  // No border: the strip is a text box's, with no width.
  expect(screen.queryByRole("button", { name: "Line width" })).toBeNull();
  await act(async () => tap("Blue"));
  expect(fx.markUpdate.mock.calls).toEqual([[mark, { ...mark.stroke, color: "#0000ff" }]]);
});

it("discarding text edits cancels without making a local change", async () => {
  fx.marks.mockReturnValue([existingCallout]);
  await ready();
  openMark("callout");
  tap("Edit text");
  type(screen.getByLabelText("Callout text"), "Draft");
  tap("Cancel");
  await act(async () => fx.alert.mock.calls[0]![2][1].onPress());
  expect(screen.queryByLabelText("Callout text")).toBeNull();
  expect(fx.markUpdate).not.toHaveBeenCalled();
  // Closing the sheet leaves the callout selected in place.
  expect(screen.getByTestId("plan").dataset.picked).toBe("callout");
  tap("More markup actions");
  tap("Edit text");
  expect((screen.getByLabelText("Callout text") as HTMLInputElement).value).toBe("Original");
});

it("selects a mark in place with a quick bar: Delete runs at once, a hold or a double tap opens the menu", async () => {
  fx.marks.mockReturnValue([planMark, existingCallout]);
  await ready();
  tap("Select box");
  expect(screen.getByTestId("plan").dataset.picked).toBe("box");
  expect(screen.queryByText("Rectangle")).toBeNull();
  await act(async () => tap("Delete"));
  expect(fx.markRemove.mock.calls).toEqual([[planMark]]);
  expect(fx.alert).not.toHaveBeenCalled();
  tap("Select callout");
  act(() => fx.adjustment.mock.calls.at(-1)![0].actions.tap());
  expect(screen.getByLabelText("Callout text")).toBeTruthy();
});

it("hands only the selected mark to Adjust and releases it after a new version arrives", async () => {
  fx.canUpdate.mockImplementation(updatablePlanMark);
  fx.marks.mockReturnValue([existingCallout, planMark]);
  await ready();
  tap("Select callout");
  const adjusted = () => screen.getByTestId("plan").getAttribute("data-adjusting");
  expect(adjusted()).toBe(existingCallout.id);
  expect(screen.queryByRole("button", { name: "Edit" })).toBeNull();
  fx.marks.mockReturnValue([{ ...existingCallout, version: existingCallout.version + 1 }, planMark]);
  tap(/Save status/);
  await act(async () => tap("Retry now"));
  expect(adjusted()).toBeNull();
  expect(fx.markUpdate).not.toHaveBeenCalled();
});

it("keeps malformed open polygons out of both native edit modes", async () => {
  fx.canUpdate.mockImplementation(updatablePlanMark);
  const stroke = makeStroke("polyline", [...linePoints, { xPct: 0.8, yPct: 0.8 }]);
  fx.marks.mockReturnValue([{ ...planMark, stroke: { ...stroke, shape: { kind: "polygon" } } }]);
  await ready();
  tap("Select box");
  expect(screen.getByTestId("plan").dataset.adjusting).toBeUndefined();
  tap("More markup actions");
  expect(screen.queryByRole("button", { name: "Edit text" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Rotate" })).toBeNull();
  expect(screen.getByRole("button", { name: "More tools on web" })).toBeTruthy();
});

it("preserves Adjust through zoom and disables history until the session ends", async () => {
  fx.history.mockReturnValue({ undo: ["a"], redo: ["b"] });
  fx.marks.mockReturnValue([existingCallout]);
  await ready();
  tap("Select callout");
  const adjustment = () => fx.adjustment.mock.calls.at(-1)![0];
  const initial = adjustment();
  expect(initial.mark).toBe(existingCallout);
  // A selection alone leaves history alone; an unsaved drag holds it.
  expect(screen.getByRole<HTMLButtonElement>("button", { name: "Undo" }).disabled).toBe(false);
  act(() => initial.onChange(true));
  for (const action of ["Undo", "Redo"]) {
    expect(screen.getByRole<HTMLButtonElement>("button", { name: action }).disabled).toBe(true);
    tap(action);
  }
  expect(fx.undo).not.toHaveBeenCalled();
  tap("View");
  expect(adjustment().mark).toBe(initial.mark);
  tap("Fit width");
  expect(fx.zoom).toHaveBeenCalledWith("width");
  expect(adjustment().mark).toBe(initial.mark);
  tap("View");
  tap("Zoom in");
  expect(fx.zoom).toHaveBeenCalledWith(219);
  expect(adjustment().mark).toBe(initial.mark);
  tap("More document options");
  tap("Close More document options");
  expect(adjustment().mark).toBe(initial.mark);
  act(() => initial.close());
  expect(adjustment()).toBeUndefined();
  tap("Undo");
  tap("Redo");
  expect(fx.undo.mock.calls).toEqual([["undo"], ["redo"]]);
  tap("Select callout");
  act(() => initial.close());
  await expect(initial.save(initial.mark.stroke)).rejects.toThrow("Select the markup again.");
  expect(adjustment().mark).toBe(initial.mark);
  expect(fx.markUpdate).not.toHaveBeenCalled();
});

it.each(["page", "permission", "stroke"] as const)("drops a stale adjustment after a change of %s", async reason => {
  fx.marks.mockReturnValue([existingCallout]);
  await ready();
  tap("Select callout");
  expect(screen.getByTestId("plan").dataset.adjusting).toBe("callout");
  if (reason === "page") {
    tap("Next page");
    tap("Previous page");
  } else {
    tap("View");
    if (reason === "permission") fx.canUpdate.mockReturnValue(false);
    else fx.marks.mockReturnValue([{ ...existingCallout, stroke: { ...existingCallout.stroke, color: "#008000" } }]);
    // The fit in use is a no-op (Survey's View card); another fit re-renders.
    tap("Fit width");
  }
  expect(screen.getByTestId("plan").dataset.adjusting).toBeUndefined();
  expect(fx.markUpdate).not.toHaveBeenCalled();
});

const webFloor = { id: "31000000-0000-4000-8000-000000000111", name: "North floor",
  active_asset_id: "31000000-0000-4000-8000-000000000112" };

it("opens the saved copy by identity, explains web-only actions and asks the user to select again", async () => {
  const sheet = { floorId: webFloor.id, assetId: webFloor.active_asset_id, pageIndex: 1000001, sourcePageIndex: 1 };
  fx.loadFloors.mockResolvedValue({ data: [floor, webFloor] });
  fx.order.mockResolvedValue({ data: { page_order: [sheet] } });
  fx.marks.mockReturnValue([{ ...existingCallout, floor_id: webFloor.id, page_index: sheet.pageIndex }]);
  await ready();
  tap("More document options");
  tap("North floor");
  openMark("callout");
  tap("More tools on web");
  await screen.findByText(/North floor · Page 1 of 3/);
  expect(screen.getByText(/Select the mark again/)).toBeTruthy();
  expect(screen.getByText(/PDF text and shapes.*across sheets in the same PDF/)).toBeTruthy();
  expect(screen.getByText(/formatted text.*stamps and measurements/)).toBeTruthy();
  fx.webCheck.mockResolvedValueOnce(false);
  await act(async () => tap("Open document on web"));
  expect(fx.openWeb).not.toHaveBeenCalled();
  expect(screen.getByText(/tap Retry now/)).toBeTruthy();
  await act(async () => tap("Open document on web"));
  expect(fx.openWeb.mock.calls).toEqual([[
    `https://walkthru.kalvoe.com/walkthroughs/walk?sheet=${webFloor.id}:1000001:${webFloor.active_asset_id}`,
  ]]);
});

it("does not lose a live Adjust preview by opening a web, export or floor action from the zoom menu", async () => {
  fx.marks.mockReturnValue([existingCallout]);
  fx.loadFloors.mockResolvedValue({ data: [floor, webFloor] });
  await ready();
  tap("Select callout");
  act(() => fx.adjustment.mock.calls.at(-1)![0].onChange(true));
  expect(screen.getByRole<HTMLButtonElement>("button", { name: "Share or export" }).disabled).toBe(true);
  tap("More document options");
  for (const label of ["More tools on web", "Upload floor plan", "North floor"]) {
    expect(screen.getByRole<HTMLButtonElement>("button", { name: label }).disabled).toBe(true);
    tap(label);
  }
  tap("Close More document options");
  expect(screen.getByTestId("plan").dataset.adjusting).toBe("callout");
  expect(fx.markUpdate).not.toHaveBeenCalled();
  expect(fx.openWeb).not.toHaveBeenCalled();
});

it("opens just the document when there is no visible sheet", async () => {
  fx.loadFloors.mockResolvedValue({ data: [floor] });
  fx.order.mockResolvedValue({ data: { page_order: [hiddenFirst, { ...hiddenFirst, pageIndex: 1 }] } });
  await ready();
  await screen.findByText("There are no visible pages on this floor.");
  tap("More document options");
  tap("More tools on web");
  expect(screen.getByText(/Choose your page there/)).toBeTruthy();
  await act(async () => tap("Open document on web"));
  expect(fx.openWeb.mock.calls).toEqual([["https://walkthru.kalvoe.com/walkthroughs/walk"]]);
});

it("protects an unsaved adjustment from page changes, sheet changes and sync until Done or Cancel", async () => {
  const mark = { ...existingCallout, page_index: 1 };
  fx.marks.mockReturnValue([mark]);
  await ready();
  tap("Next page");
  tap("Select callout");
  const edit = fx.adjustment.mock.calls.at(-1)![0];
  act(() => edit.onChange(true));
  for (const action of ["Back to documents", "Previous page", "Page 2 of 2. Go to page", "Place nodes",
    "Draw", "Pages", "Pan", "All nodes"]) {
    expect(screen.getByRole<HTMLButtonElement>("button", { name: action }).disabled).toBe(true);
    tap(action);
    expect(screen.getByTestId("plan").dataset.adjusting).toBe("callout");
  }
  tap(/Save status/);
  expect(screen.getByRole<HTMLButtonElement>("button", { name: "Retry now" }).disabled).toBe(true);
  tap("View");
  tap("Fit width");
  expect(screen.getByRole<HTMLButtonElement>("button", { name: "Previous page" }).disabled).toBe(true);
  expect(fx.markUpdate).not.toHaveBeenCalled();
  expect(fx.onClose).not.toHaveBeenCalled();
  act(() => edit.close());
  tap("Previous page");
  expect(screen.getByText("Pin Lobby")).toBeTruthy();
  tap("Draw");
  expect(screen.getByTestId("plan").dataset.tool).toBe("pen");
});

it("unlocks Next after a cancelled drag and ignores a stale adjustment callback", async () => {
  fx.marks.mockReturnValue([existingCallout]);
  await ready();
  tap("Select callout");
  const edit = fx.adjustment.mock.calls.at(-1)![0];
  act(() => edit.onChange(true));
  expect(screen.getByRole<HTMLButtonElement>("button", { name: "Next page" }).disabled).toBe(true);
  act(() => edit.onChange(false));
  tap("Next page");
  tap("Previous page");
  tap("Select callout");
  act(() => edit.onChange(true));
  expect(screen.getByRole<HTMLButtonElement>("button", { name: "Next page" }).disabled).toBe(false);
});

it("edits plain text without adding a callout frame or a leader", async () => {
  const raw = existingCallout.stroke;
  const mark: PlanMark = { ...existingCallout, id: "label", stroke: { ...raw,
    text: { kind: "text", value: "Room", fontSizePx: 14 },
    geometry: { type: "centerline", segments: [raw.points] } } };
  fx.marks.mockReturnValue([mark]);
  await ready();
  openMark("label");
  tap("Edit text");
  const input = screen.getByRole("textbox", { name: "Text" });
  type(input, "   ");
  expect(screen.getByText("Enter text.")).toBeTruthy();
  expect((screen.getByRole("button", {name: "Save"}) as HTMLButtonElement).disabled).toBe(true);
  expect(screen.queryByText("Border width")).toBeNull();
  expect(screen.queryByText("Line style")).toBeNull();
  type(input, "Lobby\nSuite 101");
  await act(async () => tap("Save"));
  expect(fx.markUpdate).toHaveBeenCalledExactlyOnceWith(mark, { ...mark.stroke,
    text: { ...mark.stroke.text, value: "Lobby\nSuite 101" } });
});

it("keeps the draft and retry identity when posting a reply on a selected mark fails", async () => {
  fx.marks.mockReturnValue([existingCallout]);
  const root = { id: "first", thread_id: null, author_id: "them", body: "Move this?", deleted_at: null };
  fx.loadComments.mockResolvedValueOnce([root]).mockResolvedValueOnce([root,
    { ...root, id: "reply", thread_id: root.id, author_id: "me", body: "Yes please" }]);
  fx.postComment.mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce(undefined);
  await ready();
  openMark("callout");
  tap("Comment");
  await screen.findByText("Move this?");
  const target = { userId: "me", walkthroughId: "walk", floorId: "f", pageIndex: 0, annotationId: "callout" };
  expect(fx.loadComments).toHaveBeenCalledWith(target);
  tap("Reply");
  type(screen.getByLabelText("Comment"), " Yes please ");
  tap("Post reply");
  await screen.findByText(/Couldn’t post/);
  expect((screen.getByLabelText("Comment") as HTMLTextAreaElement).value).toBe(" Yes please ");
  tap("Post reply");
  await screen.findByText("Yes please", { selector: "div" });
  expect(fx.postComment.mock.calls[0]).toEqual([target, "Yes please", expect.any(String), "first"]);
  expect(fx.postComment.mock.calls[1]).toEqual(fx.postComment.mock.calls[0]);
  expect((screen.getByLabelText("Comment") as HTMLTextAreaElement).value).toBe("");
  tap("Close");
  expect(screen.queryByText("Markup comments")).toBeNull();
});

it("lets the user pan without selecting or drawing, then return to Select", async () => {
  await ready();
  tap("Draw");
  expect(screen.getByTestId("plan").dataset.tool).toBe("pen");
  tap("Pan");
  expect(screen.getByTestId("plan").dataset.pan).toBe("true");
  expect(screen.getByTestId("plan").dataset.tool).toBeUndefined();
  tap("Select");
  expect(screen.getByTestId("plan").dataset.pan).toBe("false");
});

it("restores selection controls after closing Pages and changing sheets", async () => {
  mount("me");
  await waitFor(() => expect(fx.loadFloors).toHaveBeenCalled());
  tap("Select");
  tap("Lasso");
  tap("Pages");
  tap("Close drawer");
  expect(screen.getByRole("button", { name: "Lasso" })).toBeTruthy();
  tap("Next page");
  expect(screen.getByRole("button", { name: "Box" })).toBeTruthy();
});

it("opens Pages from the dock, keeps bookmarks scoped to the account and remembers the tab", async () => {
  await ready();
  tap("Pages");
  for (const title of ["Search", "Bookmarks", "Media", "Audio", "Summary"]) {
    expect(screen.getByRole("button", { name: title })).toBeTruthy();
  }
  fx.cachedLayout.mockResolvedValueOnce(null);
  tap("Bookmarks");
  await waitFor(() => expect(screen.getByRole<HTMLButtonElement>("button", {name: "Bookmark current page"}).disabled).toBe(false));
  expect(fx.cachedLayout).toHaveBeenCalledWith(expect.stringContaining('walkthru.bookmarks.["me","walk","f",'));
  tap("Bookmark current page");
  await screen.findByRole("button", { name: "Remove current bookmark" });
  tap("Go to page 1");
  fx.cachedLayout.mockResolvedValueOnce(null);
  tap("Bookmarks");
  tap("Pages");
  expect(screen.getByRole("button", { name: "Page 1, 1 node" })).toBeTruthy();
  tap("Media");
  expect(screen.getByText("Media panel")).toBeTruthy();
  tap("Close drawer");
  expect(screen.getByRole("button", { name: "Media" })).toBeTruthy();
});

it("opens the floating tools from the plan and keeps pen settings separate from highlights", async () => {
  await ready();
  tap("Draw");
  tap("Pen");
  tap("Open color picker");
  expect(screen.getByText("Tool settings pen stroke")).toBeTruthy();
  tap("Close tool settings");
  tap("More pen settings");
  expect(screen.getByText("Tool settings pen settings")).toBeTruthy();
  tap("Close tool settings");
  tap("Line width");
  tap("5 pt");
  expect(screen.getByText("5 pt")).toBeTruthy();
  tap("Highlighter");
  expect(screen.getByText("20 pt")).toBeTruthy();
  tap("Pen");
  expect(screen.getByText("5 pt")).toBeTruthy();
  tap("Pan");
  expect(screen.queryByRole("button", { name: "Line width" })).toBeNull();
  expect(screen.getByTestId("plan").getAttribute("data-pan")).toBe("true");
});

it("keeps notes and media in the drawer and gives nodes a dedicated tool", async () => {
  await ready();
  for (const name of ["Notes", "Media", "Add walkthrough photo or video", "New note"]) {
    expect(screen.queryByRole("button", { name })).toBeNull();
  }
  tap("Place nodes");
  expect(screen.getByRole("button", { name: "Category for new nodes" })).toBeTruthy();
  tap("Pages");
  tap("Media");
  expect(screen.getByRole("button", { name: "Add walkthrough photo or video" })).toBeTruthy();
  tap("Notes");
  expect(screen.getByRole("button", { name: "New note" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Add walkthrough photo or video" })).toBeNull();
});

it("saves an uncalibrated angle and starts another on the fourth tap", async () => {
  fx.loadFloors.mockResolvedValue({ data: [floor] });
  fx.saveMeasurement.mockResolvedValue(undefined);
  await ready();
  tap("Measure");
  tap("Angle");
  tap("Verify test paper size");
  tap("Draw on test plan");
  tap("Corner 2");
  expect(screen.queryByText("Save")).toBeNull();
  tap("Corner 3");
  expect(screen.getByText(/°$/)).toBeTruthy();
  tap("Draw on test plan");
  expect(screen.queryByText(/°$/)).toBeNull();
  tap("Corner 2");
  tap("Corner 3");
  await act(async () => tap("Save measurement"));
  expect(fx.saveMeasurement).toHaveBeenCalledWith("Angle", expect.arrayContaining([{ xPct: .5, yPct: .3 }]), undefined);
});

it("keeps a drawer note on its original node and starts new drawer notes at walkthrough level", async () => {
  await ready();
  tap("Pin Lobby");
  await act(async () => tap("Done"));
  tap("Pages");
  tap("Notes");
  tap(/Second note/);
  expect(screen.getByText("Edit note · Riser")).toBeTruthy();
  await act(async () => tap("Done"));
  tap("Notes");
  tap("New note");
  expect(screen.getByPlaceholderText("A note for the whole walkthrough")).toBeTruthy();
});

it("keeps older bookmarks and their destinations through reordering, naming and failed writes", async () => {
  await ready();
  tap("Pages");
  fx.cachedLayout.mockResolvedValueOnce("[0,1]");
  tap("Bookmarks");
  await screen.findByRole("button", { name: "Move Page 2 up" });
  await act(async () => tap("Move Page 2 up"));
  expect(JSON.parse(fx.writeStorage.mock.calls.at(-1)![1])).toMatchObject([{ id: 1 }, { id: 0 }]);
  tap("Edit Page 2");
  type(screen.getByLabelText("Bookmark name"), "Equipment");
  type(screen.getByLabelText("Folder name"), "Inspection");
  fx.writeStorage.mockRejectedValueOnce(new Error("disk full"));
  await act(async () => tap("Save bookmark"));
  expect(screen.getByDisplayValue("Equipment")).toBeTruthy();
  await act(async () => tap("Save bookmark"));
  expect(screen.getByText("Inspection")).toBeTruthy();
  tap("Go to Equipment · Page 2");
  expect(screen.getByText("Pin Riser")).toBeTruthy();
});

it("adds drawer photos to the walkthrough after viewing a node", async () => {
  await ready();
  tap("Pin Lobby");
  await act(async () => tap("Done"));
  tap("Pages");
  tap("Media");
  tap("Add walkthrough photo or video");
  act(() => tap("Camera"));
  await act(async () => { await fx.camera.mock.calls.at(-1)![0]({ kind: "photo", uri: "file:///photo.jpg" }); });
  expect(fx.saveMedia).toHaveBeenCalledWith(expect.objectContaining({ nodeId: null }));
});

it("pins two pen styles, changes their order, recalls one from Pan and unpins it", async () => {
  fx.cachedLayout.mockImplementation(async (key: string) => key === "walkthru.pins.me" ? "[]" : null);
  await ready();
  tap("Draw");
  tap("Pinned tools");
  await act(async () => tap("Pin current tool"));
  expect(screen.getByText("Already pinned")).toBeTruthy();
  tap("Done");
  tap("Line width");
  tap("5 pt");
  tap("Pinned tools");
  await act(async () => tap("Pin current tool"));
  await act(async () => tap("Move Pen 5 pt up"));
  const [key, data] = fx.writeStorage.mock.calls.at(-1)!;
  expect(key).toBe("walkthru.pins.me");
  expect(JSON.parse(data).map((item: { paint: { widthPx: number } }) => item.paint.widthPx)).toEqual([6.667, 4]);
  tap("Done");
  tap("Pan");
  tap("Use pinned pen 3 pt");
  expect(screen.getByText("3 pt")).toBeTruthy();
  tap("Pinned tools");
  await act(async () => tap("Unpin Pen 3 pt"));
  expect(screen.queryByText("Pen 3 pt")).toBeNull();
});

it("keeps a no-op sync out of the editor and restores each drawing group after Pan", async () => {
  await ready();
  expect(screen.queryByRole("button", { name: "Retry now" })).toBeNull();
  fx.sync.mockResolvedValueOnce({ outcome: "online", synced: 0, failed: 0, delayed: 0, deadLettered: 0 });
  tap(/Save status/);
  await act(async () => tap("Retry now"));
  expect(screen.queryByText(/Synced|on other pages|Syncing/)).toBeNull();
  for (const [group, tool] of [["Draw", "Highlighter"], ["Shapes", "Ellipse"], ["Text", "Callout"]] as const) {
    tap(group);
    tap(tool);
    tap("Pan");
    tap(group);
    expect(screen.getByTestId("plan").dataset.tool).toBe(tool.toLowerCase());
    tap("Pan");
  }
});

it("closes the newest plan layer on Android Back before leaving the document", async () => {
  await ready();
  // App's one hardware listener runs lib/backStack's handleBack; the plan is the screen under its layers.
  const back = () => act(() => { expect(handleAppBack()).toBe(true); });
  // No other listener of its own: one press is handled once.
  expect(fx.backHandler).not.toHaveBeenCalled();
  tap("Pages");
  expect(screen.getByRole("button", { name: "Close drawer" })).toBeTruthy();
  tap("View");
  back();
  expect(screen.queryByRole("button", { name: "Close View options" })).toBeNull();
  expect(screen.getByRole("button", { name: "Close drawer" })).toBeTruthy();
  back();
  expect(screen.queryByRole("button", { name: "Close drawer" })).toBeNull();
  // An armed tool is not a layer (Survey): Back leaves the document.
  tap("Draw");
  expect(fx.back).not.toHaveBeenCalled();
  back();
  expect(fx.back).toHaveBeenCalledTimes(1);
});

it("closes an open dialog before the plan's own layers on one Back press", async () => {
  await ready();
  tap("Pages");
  // A dialog (or any sheet) pushes a layer over the screen; Back answers it alone.
  const closeDialog = vi.fn();
  const pop = pushBackLayer(closeDialog);
  act(() => { handleAppBack(); });
  expect(closeDialog).toHaveBeenCalledTimes(1);
  expect(screen.getByRole("button", { name: "Close drawer" })).toBeTruthy();
  pop();
  act(() => { handleAppBack(); });
  expect(screen.queryByRole("button", { name: "Close drawer" })).toBeNull();
  expect(closeDialog).toHaveBeenCalledTimes(1);
});

it("saves a typed note when Notes is closed by a tap outside, with no discard prompt", async () => {
  await ready();
  tap("Pin Lobby");
  tap("Note");
  type(await screen.findByPlaceholderText("A note for Lobby"), "Check the riser");
  await act(async () => tap("Dismiss"));
  expect(fx.alert).not.toHaveBeenCalled();
  expect(fx.createNote).toHaveBeenCalledWith(expect.objectContaining({ text: "Check the riser" }));
});

// Review 2, blocker 1: the dock stays live under the plan's sheets, so a dock
// press leaves the open Node or Notes through its own close (which saves).
it("saves a typed Tag and Location before the dock opens All nodes over a Node", async () => {
  await ready();
  tap("Pin Lobby");
  type(screen.getByLabelText("Tag"), "Lobby east");
  type(screen.getByLabelText("Location"), "Room 2");
  await act(async () => tap("All nodes"));
  await waitFor(() => expect(fx.updateNode).toHaveBeenCalledWith(
    { id: first.id, ownerId: "me", walkthroughId: "walk", title: "Lobby east", location: "Room 2" }));
  await screen.findByText(/^Nodes · /);
});

it("keeps the Node open when its save fails from a dock press", async () => {
  await ready();
  tap("Pin Lobby");
  fx.updateNode.mockRejectedValueOnce(new Error("No space"));
  type(screen.getByLabelText("Tag"), "Lobby east");
  await act(async () => tap("Pages"));
  await waitFor(() => expect(fx.alert).toHaveBeenCalled());
  expect(screen.getByDisplayValue("Lobby east")).toBeTruthy();
  expect(screen.queryByText("Close drawer")).toBeNull();
});

it("saves a typed note before the dock opens All nodes", async () => {
  await ready();
  tap("Pin Lobby");
  tap("Note");
  type(await screen.findByPlaceholderText("A note for Lobby"), "Check the riser");
  await act(async () => tap("All nodes"));
  await waitFor(() => expect(fx.createNote).toHaveBeenCalledWith(expect.objectContaining({ nodeId: first.id, text: "Check the riser" })));
  await screen.findByText(/^Nodes · /);
});

it("asks before the dock drops an edited note that has nothing to save", async () => {
  await ready();
  tap("Pin Lobby");
  tap("Note");
  await screen.findByPlaceholderText("A note for Lobby");
  tap(/First note/);
  type(await screen.findByDisplayValue("First note"), "");
  await act(async () => tap("Pages"));
  expect(fx.alert).toHaveBeenCalledWith("Discard draft?", expect.anything(), expect.any(Array));
  expect(screen.queryByText("Close drawer")).toBeNull();
  await act(async () => fx.alert.mock.calls.at(-1)![2][1].onPress());
  expect(screen.getByText("Close drawer")).toBeTruthy();
});

// Review 2, blocker 2: iOS will not present a Modal while the More popover's
// Modal is still dismissing, so its rows act only once the popover is gone.
it("opens a More row's sheet only after the popover has gone, and a menu tapped meanwhile neither opens nor drops it", async () => {
  fx.holdPopoverExit = true;
  await ready();
  const webSheet = () => screen.queryByRole("heading", { name: "More tools on web" });
  tap("More document options");
  tap("More tools on web");
  expect(screen.queryByText("Close More document options")).toBeNull();
  expect(webSheet()).toBeNull();
  act(() => fx.popoverGone!());
  expect(webSheet()).toBeTruthy();
  tap("Done");
  // Tapped again before the exit was reported: iOS would show the closing
  // Modal again and the row's action would be lost. The tap is ignored and
  // the action still runs once the popover is gone (KAL-945).
  fx.popoverGone = null;
  tap("More document options");
  tap("More tools on web");
  const pending = fx.popoverGone as null | (() => void);
  tap("More document options");
  expect(screen.queryByText("Close More document options")).toBeNull();
  act(() => pending?.());
  expect(webSheet()).toBeTruthy();
  tap("Done");
  // Gone: the menu opens again.
  tap("More document options");
  expect(screen.getByText("Close More document options")).toBeTruthy();
});

// Review 2, major 3: iOS's number pad has no return key, so a blur commits.
it("goes to the page typed in the header field when the field loses focus", async () => {
  await ready();
  tap("Page 1 of 2. Go to page");
  expect(screen.getByText("/ 2")).toBeTruthy();
  type(screen.getByLabelText("Page number"), "2");
  fireEvent.blur(screen.getByLabelText("Page number"));
  expect(await screen.findByText("Pin Riser")).toBeTruthy();
  // Back closes the field without going anywhere.
  tap("Page 2 of 2. Go to page");
  type(screen.getByLabelText("Page number"), "1");
  act(() => { handleAppBack(); });
  expect(screen.queryByLabelText("Page number")).toBeNull();
  expect(screen.getByText("Pin Riser")).toBeTruthy();
});

// Review 2, item 7: with a mark selected, the strip is that mark's.
it("opens the picked mark's colour and settings from its strip and writes each change to that mark", async () => {
  const box = { ...planMark, id: "full", stroke: makeStroke("rectangle", [{ xPct: 0.2, yPct: 0.2 }, { xPct: 0.5, yPct: 0.6 }]) };
  fx.marks.mockReturnValue([box]);
  fx.markUpdate.mockResolvedValue(undefined);
  await ready();
  expect(screen.queryByRole("button", { name: "Border and fill colors" })).toBeNull();
  tap("Select full");
  tap("Border and fill colors");
  expect(screen.getByText("Tool settings rectangle stroke")).toBeTruthy();
  await act(async () => tap("Set opacity 75%"));
  expect(fx.markUpdate).toHaveBeenCalledWith(box, expect.objectContaining({ opacity: 0.75, points: box.stroke.points }));
  tap("Close tool settings");
  tap("More rectangle settings");
  expect(screen.getByText("Tool settings rectangle settings")).toBeTruthy();
  // Survey hides the quick bar while a sheet is open over the selection.
  expect(screen.queryByRole("button", { name: "More markup actions" })).toBeNull();
  tap("Close tool settings");
  expect(screen.getByRole("button", { name: "More markup actions" })).toBeTruthy();
});

it("keeps the picked mark's settings sheet open while its own write lands, and closes it with the selection", async () => {
  const box = { ...planMark, id: "full", stroke: makeStroke("rectangle", [{ xPct: 0.2, yPct: 0.2 }, { xPct: 0.5, yPct: 0.6 }]) };
  fx.marks.mockReturnValue([box]);
  fx.markUpdate.mockResolvedValue(undefined);
  await ready();
  tap("Select full");
  tap("More rectangle settings");
  await act(async () => tap("Set opacity 75%"));
  const written = fx.markUpdate.mock.calls[0]![1];
  fx.marks.mockReturnValue([{ ...box, version: box.version + 1, stroke: written }]);
  tap(/Save status/);
  await act(async () => tap("Retry now"));
  expect(screen.getByText("Tool settings rectangle settings")).toBeTruthy();
  expect(screen.getByTestId("plan").dataset.picked).toBe("full");
  fx.marks.mockReturnValue([]);
  tap(/Save status/);
  await act(async () => tap("Retry now"));
  expect(screen.queryByText(/Tool settings/)).toBeNull();
});

// Review: a second change while the sheet follows our own landing write was dropped.
it("writes a second settings change while the first one lands, keeping the first", async () => {
  const box = { ...planMark, id: "full", stroke: makeStroke("rectangle", [{ xPct: 0.2, yPct: 0.2 }, { xPct: 0.5, yPct: 0.6 }]) };
  fx.marks.mockReturnValue([box]);
  fx.markUpdate.mockResolvedValue(undefined);
  await ready();
  tap("Select full");
  tap("More rectangle settings");
  await act(async () => tap("Set opacity 75%"));
  const written = fx.markUpdate.mock.calls[0]![1];
  fx.marks.mockReturnValue([{ ...box, version: box.version + 1, stroke: written }]);
  tap(/Save status/);
  await act(async () => tap("Retry now"));
  await act(async () => tap("Set opacity 50%"));
  expect(fx.markUpdate).toHaveBeenCalledTimes(2);
  expect(fx.markUpdate.mock.calls[1]![1]).toMatchObject({ opacity: 0.5, points: box.stroke.points });
});

// Survey's Annotations list in the hub: every mark, searchable, and a tap picks it.
it("lists the floor's marks in the Annotations tab and picks one from the list", async () => {
  const label = { ...existingCallout, id: "label", stroke: makeStroke("callout", linePoints, "Check ceiling") };
  fx.marks.mockReturnValue([existingCallout, label]);
  await ready();
  tap("Pages");
  tap("Annotations");
  expect(screen.getByText("2 annotations")).toBeTruthy();
  type(screen.getByLabelText("Search annotations"), "ceiling");
  expect(screen.getByText("1 of 2 annotations")).toBeTruthy();
  tap("Check ceiling, page 1");
  expect(screen.queryByLabelText("Search annotations")).toBeNull();
  expect(screen.getByTestId("plan").dataset.picked).toBe("label");
});

// Review 2, item 14: Survey's View card has Hide marks.
it("hides the drawn marks from the View card and shows them again", async () => {
  fx.marks.mockReturnValue([planMark]);
  await ready();
  expect(screen.getByRole("button", { name: "Select box" })).toBeTruthy();
  tap("View");
  tap("Hide all marks");
  expect(screen.queryByRole("button", { name: "Select box" })).toBeNull();
  tap("Hide all marks");
  expect(screen.getByRole("button", { name: "Select box" })).toBeTruthy();
  // Survey's "Marks hidden · Show" notice brings them back from the plan.
  tap("Hide all marks");
  tap("Close View options");
  expect(screen.getByText("Marks hidden")).toBeTruthy();
  tap("Show marks");
  expect(screen.getByRole("button", { name: "Select box" })).toBeTruthy();
  expect(screen.queryByText("Marks hidden")).toBeNull();
});

type ColumnProps = {
  pages: { pageIndex: number }[];
  nodesFor: (page: number) => { id: string }[];
  onCurrentPage: (page: number) => void;
  onActivatePage: (page: number) => boolean;
  jump: { pageIndex: number; key: number; reveal?: boolean } | null;
};
const lastColumn = () => fx.column.mock.calls.at(-1)![0] as ColumnProps;
const pageInUse = () => fx.column.mock.calls.at(-1)![1] as number;

it("shows every page in one column: the count follows the page on screen, and the page in use follows it", async () => {
  await ready();
  await waitFor(() => expect(lastColumn().pages.map(page => page.pageIndex)).toEqual([0, 1]));
  expect(lastColumn().nodesFor(1).map(node => node.id)).toEqual(["two"]);
  expect(screen.getByRole("button", { name: "Page 1 of 2. Go to page" })).toBeTruthy();
  // A scroll that brings page 2 up: the header counts it, and with nothing
  // held its Nodes become the live ones.
  act(() => lastColumn().onCurrentPage(1));
  expect(screen.getByRole("button", { name: "Page 2 of 2. Go to page" })).toBeTruthy();
  await waitFor(() => expect(pageInUse()).toBe(1));
  expect(screen.getByText("Pin Riser")).toBeTruthy();
  expect(screen.getByRole<HTMLButtonElement>("button", { name: "Next page" }).disabled).toBe(true);
});

it("glides the column for the arrows and keeps the page in use while a Node is open", async () => {
  await ready();
  await waitFor(() => expect(lastColumn().pages).toHaveLength(2));
  tap("Next page");
  expect(lastColumn().jump).toEqual({ pageIndex: 1, key: 1 });
  expect(pageInUse()).toBe(1);
  tap("Previous page");
  expect(lastColumn().jump).toEqual({ pageIndex: 0, key: 2 });
  // A Node opened on page 1 holds it as the page in use while page 2 scrolls into view.
  tap("Pin Lobby");
  act(() => lastColumn().onCurrentPage(1));
  expect(screen.getByRole("button", { name: "Page 2 of 2. Go to page" })).toBeTruthy();
  expect(pageInUse()).toBe(0);
});

it("makes the page a touch begins on the one in use", async () => {
  await ready();
  await waitFor(() => expect(lastColumn().pages).toHaveLength(2));
  act(() => lastColumn().onCurrentPage(0));
  let accepted = false;
  act(() => { accepted = lastColumn().onActivatePage(1); });
  expect(accepted).toBe(true);
  expect(pageInUse()).toBe(1);
  // The count stays on the page with the most of it on screen.
  expect(screen.getByRole("button", { name: "Page 1 of 2. Go to page" })).toBeTruthy();
  expect(lastColumn().onActivatePage(7)).toBe(false);
});

// Review (KAL-950): Undo acted on the page in use, which follows the counter,
// not on the user's last change. Survey's history covers the whole document
// and its Undo shows the page it changes.
it.each(["undo", "redo"] as const)("%s acts on the page of the last change: it becomes the page in use and is revealed", async direction => {
  fx.history.mockReturnValue(direction === "undo" ? { undo: [0], redo: [] } : { undo: [], redo: [0] });
  await ready();
  await waitFor(() => expect(lastColumn().pages).toHaveLength(2));
  act(() => lastColumn().onCurrentPage(1));
  await waitFor(() => expect(pageInUse()).toBe(1));
  tap(direction === "undo" ? "Undo" : "Redo");
  expect(fx.undo).toHaveBeenCalledWith(direction);
  expect(pageInUse()).toBe(0);
  // The column glides there only when none of page 1 is on screen.
  expect(lastColumn().jump).toMatchObject({ pageIndex: 0, reveal: true });
  // The count still follows the screen, and the page stays in use till it moves.
  expect(screen.getByRole("button", { name: "Page 2 of 2. Go to page" })).toBeTruthy();
});

// Review (KAL-950): a touch on a neighbouring page threw away work in progress.
it("keeps the page in use while a measurement's corners or a callout's text are open", async () => {
  await ready();
  await waitFor(() => expect(lastColumn().pages).toHaveLength(2));
  tap("Measure");
  tap("Draw on test plan");
  expect(lastColumn().onActivatePage(1)).toBe(false);
  expect(pageInUse()).toBe(0);
  cleanup();
  fx.draft.mockReturnValue([{ xPct: 0.2, yPct: 0.2 }]);
  await ready();
  await waitFor(() => expect(lastColumn().pages).toHaveLength(2));
  expect(lastColumn().onActivatePage(1)).toBe(false);
  fx.draft.mockReturnValue(null);
  cleanup();
  await ready();
  await waitFor(() => expect(lastColumn().pages).toHaveLength(2));
  act(() => { expect(lastColumn().onActivatePage(1)).toBe(true); });
  expect(pageInUse()).toBe(1);
});

// Review (KAL-950): the View card took 100% for fit page. In the column 100% is
// fit width, the view zooms out to its whole tallest page, and a step can land
// on a fit or leave it.
it("lets the View card zoom out under 100% in the column and marks the fit a step lands on", async () => {
  fx.percent.mockReturnValue(100);
  fx.minPercent.mockReturnValue(62);
  fx.fitAfter.mockImplementation((target: number) => target === 62 ? "page" : null);
  await ready();
  tap("View");
  const zoomOut = () => screen.getByRole<HTMLButtonElement>("button", { name: "Zoom out" });
  expect(zoomOut().disabled).toBe(false);
  tap("Zoom out");
  expect(fx.zoom).toHaveBeenLastCalledWith(80);
  expect(screen.getByText("Custom")).toBeTruthy();
  tap("Zoom out");
  expect(fx.zoom).toHaveBeenLastCalledWith(64);
  tap("Zoom out");
  expect(fx.zoom).toHaveBeenLastCalledWith(62);
  expect(screen.getByText("Page")).toBeTruthy();
  expect(zoomOut().disabled).toBe(true);
  tap("Zoom in");
  expect(fx.zoom).toHaveBeenLastCalledWith(78);
  expect(screen.getByText("Custom")).toBeTruthy();
});
