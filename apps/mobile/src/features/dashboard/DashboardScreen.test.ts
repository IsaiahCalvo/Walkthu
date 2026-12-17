// @vitest-environment jsdom
// Documents on the phone, as Survey's phone Home (KAL-907 round 5). The
// drawn pieces (rows, menus, sheets) are stood in for by plain buttons, so
// these tests follow what the screen does with each press.
import { act, createElement, type ReactNode } from "react";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Session } from "@supabase/supabase-js";
import { DashboardScreen } from "./DashboardScreen";
import { HOME_SORTS, LIST_SIZES, NO_EXTRAS, parseLabelInput, type HomeExtras, type HomeRow } from "./homeLibrary";
import type { MenuRow } from "./rowMenu";

vi.mock("react", async () => {
  const { createRequire } = await import("node:module");
  const require = createRequire(import.meta.url);
  return createRequire(require.resolve("react-dom/package.json"))("react");
});

const mocks = vi.hoisted(() => ({
  sharedIds: vi.fn(), createWalk: vi.fn(), rename: vi.fn(), readyForActions: vi.fn(), recorder: vi.fn(), width: 390,
  setItem: vi.fn(), getItem: vi.fn(), state: vi.fn(), nodes: vi.fn(), archive: vi.fn(), alert: vi.fn(), open: vi.fn(),
  list: vi.fn(), share: vi.fn(), copy: vi.fn(), download: vi.fn(), addLabels: vi.fn(), removeLabel: vi.fn(), noteOpened: vi.fn(),
  extras: null as unknown as HomeExtras,
  exits: new Map<string, () => void>(),
}));
type Props = {
  children?: ReactNode; label?: string; accessibilityLabel?: string; disabled?: boolean; visible?: boolean;
  onExited?: () => void; placeholder?: string; value?: string; onChangeText?: (text: string) => void;
  onPress?: () => void; footer?: ReactNode; title?: string;
};
function button({ onPress, disabled, accessibilityLabel, children, label }: Props) {
  return createElement("button", { disabled, onClick: onPress, "aria-label": accessibilityLabel }, label ?? children);
}
function input({ placeholder, accessibilityLabel, label, value, onChangeText }: Props) {
  return createElement("input", { value, "aria-label": label ?? accessibilityLabel ?? placeholder,
    onChange: (e: { target: { value: string } }) => onChangeText?.(e.target.value) });
}
function block({ children }: Props) { return createElement("div", {}, children); }
const flush = () => act(async () => { await Promise.resolve(); });
/** A menu or sheet runs what you picked once it has gone: let it go. */
const exit = (label: string) => act(async () => { mocks.exits.get(label)?.(); });

vi.mock("@react-native-community/netinfo", () => ({ default: { addEventListener: () => () => {} } }));
vi.mock("expo-file-system/legacy", () => ({ cacheDirectory: null }));
vi.mock("react-native", () => ({
  AppState: { currentState: "active", addEventListener: () => ({ remove: vi.fn() }) },
  Pressable: button, Text: block, ScrollView: block, View: block, TextInput: input,
  ActivityIndicator: () => null, RefreshControl: () => null, Alert: { alert: mocks.alert }, Platform: { OS: "android" },
  Linking: { openURL: mocks.open }, Share: { share: mocks.share },
  useWindowDimensions: () => ({ width: mocks.width, fontScale: 1 }),
  FlatList: ({ data, numColumns, renderItem, ListEmptyComponent, ListHeaderComponent }: {
    numColumns?: number; data: unknown[]; renderItem: (row: { item: unknown; index: number }) => ReactNode;
    ListEmptyComponent?: ReactNode; ListHeaderComponent?: ReactNode;
  }) => createElement("div", { "data-testid": "documents", "data-columns": numColumns ?? 1 }, ListHeaderComponent, data.length
    ? data.map((item, index) => createElement("div", { key: index }, renderItem({ item, index })))
    : ListEmptyComponent),
}));
vi.mock("@/components/ui", () => ({
  Button: button, SectionLabel: block, useFocusWhenOpen: () => null,
  SheetModal: ({ visible, title, children, footer, onExited }: Props) => {
    if (onExited) mocks.exits.set(title!, onExited);
    return visible ? createElement("div", { role: "dialog", "aria-label": title }, title, children, footer) : null;
  },
}));
vi.mock("@/components/home", () => ({
  HomeHeader: ({ title, count, titleAction, children }: Props & { count?: string; titleAction?: ReactNode }) =>
    createElement("header", {}, createElement("h1", {}, title), createElement("span", { "data-testid": "count" }, count), titleAction, children),
  ListPanel: block,
  EmptyState: ({ title, action }: Props & { action?: ReactNode }) => createElement("div", {}, title, action),
  SearchField: input,
}));
vi.mock("@/components/homeIcons", () => ({ HomeIcon: () => null }));
vi.mock("@/components/popover", () => ({
  measureAnchor: async () => null,
  Popover: ({ visible, label, children, onExited }: Props & { label: string }) => {
    if (onExited) mocks.exits.set(label, onExited);
    return visible ? createElement("div", { role: "menu", "aria-label": label }, children) : null;
  },
  MenuRows: ({ rows, onPick, onExplain }: { rows: MenuRow[]; onPick: (run: () => void) => void; onExplain: (reason: string) => void }) =>
    createElement("div", {}, rows.map((row) => "separator" in row ? createElement("hr", { key: row.key })
      : createElement("button", { key: row.key, "aria-label": row.label, disabled: row.disabled && !row.reason,
        onClick: () => (row.reason ? onExplain(row.reason) : onPick(row.run)) }, row.label))),
}));
vi.mock("./DocumentRow", () => {
  const row = ({ row, selecting, checked, onOpen, onToggle, onMore }: {
    row: HomeRow; selecting: boolean; checked: boolean; onOpen: () => void; onToggle: () => void; onMore: (anchor: null) => void;
  }) => createElement("div", { "data-testid": "row", "data-labels": row.labels.join(",") },
    createElement("button", { "aria-label": `More for ${row.doc.name}`, onClick: () => onMore(null) }),
    createElement("button", { "aria-pressed": selecting ? checked : undefined, onClick: () => (selecting ? onToggle() : onOpen()) }, row.doc.name));
  return { DocumentRow: row, DocumentTile: row };
});
vi.mock("./ShowSortMenu", async (importOriginal) => {
  const real = await importOriginal<typeof import("./ShowSortMenu")>();
  return {
    ...real,
    ShowSortControl: ({ onPick, show, sort, labels, projects, viewCounts, canExport }: Parameters<typeof real.ShowSortControl>[0]) => {
      const pick = (text: string, value: Parameters<typeof onPick>[0]) => createElement("button", { key: text, onClick: () => onPick(value) }, text);
      return createElement("div", { "data-testid": "show-sort", "data-label": real.showButtonLabel(show, sort, new Map()).text,
        "data-counts": JSON.stringify(viewCounts) },
        pick("All files", { kind: "view", view: "all" }),
        pick("Shared by me", { kind: "view", view: "sent" }),
        pick("Shared with me", { kind: "view", view: "received" }),
        ...labels.map(({ label }) => pick(`Label ${label}`, { kind: "label", label })),
        ...projects.map(({ key, name }) => pick(`Project ${name}`, { kind: "project", key })),
        pick("Edited today", { kind: "edited", range: "today" }),
        ...HOME_SORTS.map(([key, text]) => pick(`Sort ${text}`, { kind: "sort", key })),
        ...LIST_SIZES.map(([size, text]) => pick(text, { kind: "size", size })),
        canExport ? pick("Export list (CSV)", { kind: "export" }) : null);
    },
  };
});
vi.mock("./DetailsSheet", () => ({
  DetailsSheet: ({ row, onOpen, onShare, onDownload }: { row: HomeRow | null; onOpen: (row: HomeRow) => void; onShare: (row: HomeRow) => void; onDownload: (row: HomeRow) => void }) =>
    row ? createElement("div", { role: "dialog", "aria-label": "Document details" }, row.doc.name,
      createElement("button", { onClick: () => onOpen(row) }, "Open file"),
      createElement("button", { onClick: () => onShare(row) }, "Share file"),
      createElement("button", { onClick: () => onDownload(row) }, "Download file")) : null,
}));
vi.mock("./LabelsPopover", () => ({
  LabelsPopover: ({ docs, onAdd }: { docs: Array<{ id: string; name: string }> | null; onAdd: (ids: string[], labels: string[]) => void }) =>
    docs ? createElement("div", { role: "dialog", "aria-label": "Labels" },
      createElement("button", { onClick: () => onAdd(docs.map((doc) => doc.id), parseLabelInput("Fire, Level 2")) }, "Add Fire")) : null,
}));
vi.mock("./SwipeRow", () => ({ closeOpenSwipeRow: vi.fn() }));
vi.mock("./useHomeExtras", () => ({
  useHomeExtras: () => ({ extras: mocks.extras, addLabels: mocks.addLabels, removeLabel: mocks.removeLabel, noteOpened: mocks.noteOpened }),
}));
vi.mock("./planDownload", () => ({ downloadDocuments: mocks.download }));
vi.mock("lucide-react-native", () => ({ Archive: () => null, FileText: () => null, Search: () => null, Share2: () => null }));
vi.mock("@/appearance", () => ({ makeStyles: () => () => ({}), useTheme: () => ({ colors: {}, type: {} }) }));
vi.mock("@/theme", () => ({ fonts: {}, radii: {} }));
vi.mock("@/lib/motion", () => ({ useLayoutGlide: vi.fn(), useReduceMotion: () => false }));
vi.mock("@/storage/localDatabase", () => ({
  createWalkthrough: mocks.createWalk, renameWalkthrough: mocks.rename,
  readyForDocumentActions: mocks.readyForActions, documentShareState: mocks.state, listNodes: mocks.nodes, listNodeTypes: async () => [],
  listNotes: async () => [{ node_id: "n", text: "=SUM(1+2)" }, { node_id: null, text: "Whole walk" }],
  listCachedWalkthroughs: mocks.list, initializeLocalDatabase: async () => {},
}));
vi.mock("@/sync/syncQueue", () => ({ syncOutbox: async () => ({ outcome: "offline" }), cacheRemoteWalkthroughs: vi.fn() }));
vi.mock("../capture/activeAudioCapture", () => ({ activeAudioCapture: { getSnapshot: mocks.recorder } }));
vi.mock("./documentViews", () => ({ sharedDocumentIds: mocks.sharedIds }));
vi.mock("./archive", () => ({ setDocumentArchived: mocks.archive }));
vi.mock("./DashboardSyncStatus", () => ({ DashboardSyncStatus: () => null }));
vi.mock("expo-clipboard", () => ({ setStringAsync: mocks.copy }));
vi.mock("@react-native-async-storage/async-storage", () => ({ default: { getItem: mocks.getItem, setItem: mocks.setItem } }));
vi.mock("@/lib/supabase", () => ({ supabase: {} }));

const first = { id: "11111111-1111-4111-8111-111111111111", name: "First floor", updated_at: "2026-12-01T10:00:00Z", owner_id: "me" };
const second = { id: "22222222-2222-4222-8222-222222222222", name: "Second floor", updated_at: "2026-12-02T10:00:00Z", owner_id: "me" };
const session = { user: { id: "me" } } as Session;
const props = { avatar: "A", onAvatar: vi.fn(), session, onOpenWalkthrough: vi.fn() };
const names = () => screen.queryAllByTestId("row").map((row) => row.querySelectorAll("button")[1]!.textContent);
const showSort = () => screen.getByTestId("show-sort");
const menuFor = (name: string) => fireEvent.click(screen.getByLabelText(`More for ${name}`));

beforeEach(() => {
  vi.clearAllMocks();
  mocks.exits.clear();
  mocks.width = 390;
  mocks.extras = NO_EXTRAS;
  mocks.readyForActions.mockResolvedValue(true);
  mocks.recorder.mockReturnValue({ active: null });
  mocks.setItem.mockResolvedValue(undefined);
  mocks.getItem.mockResolvedValue(null);
  mocks.state.mockResolvedValue({ localOnly: false, unsent: 0 });
  mocks.open.mockResolvedValue(undefined);
  mocks.share.mockResolvedValue(undefined);
  mocks.copy.mockResolvedValue(undefined);
  mocks.list.mockResolvedValue([first, second]);
  mocks.sharedIds.mockResolvedValue(new Set());
  mocks.download.mockResolvedValue({ done: 1, failed: 0 });
});
afterEach(cleanup);

it("lists Documents as Survey does: newest edit first, the count beside the title, Search · Show / Sort · New / Import", async () => {
  render(createElement(DashboardScreen, props));
  await screen.findByText(first.name);
  expect(names()).toEqual(["Second floor", "First floor"]);
  expect(screen.getByTestId("count").textContent).toBe("2 files");
  expect(screen.getByLabelText("Search documents and labels")).toBeTruthy();
  expect(showSort().getAttribute("data-label")).toBe("Last edited");
  expect(screen.getByText("New / Import")).toBeTruthy();
  // No Archive row in the list: Archive lives in the avatar's menu.
  expect(screen.queryByLabelText("Open Archive")).toBeNull();
  fireEvent.click(screen.getByText("Sort File"));
  expect(names()).toEqual(["First floor", "Second floor"]);
  expect(showSort().getAttribute("data-label")).toBe("File");
  fireEvent.click(screen.getByText("Sort File"));
  expect(names()).toEqual(["Second floor", "First floor"]);
});

it("opens a document with a tap and records it as Last opened", async () => {
  render(createElement(DashboardScreen, props));
  fireEvent.click(await screen.findByText(second.name));
  expect(mocks.noteOpened).toHaveBeenCalledWith(second.id);
  expect(props.onOpenWalkthrough).toHaveBeenCalledWith(second);
});

it("searches names and labels, and Show narrows to a label, a project or an edit range", async () => {
  mocks.extras = {
    ...NO_EXTRAS,
    labels: new Map([[first.id, ["Fire"]]]),
    projects: new Map([[second.id, { id: "p1", name: "School" }]]),
  };
  render(createElement(DashboardScreen, props));
  await screen.findByText(first.name);
  fireEvent.change(screen.getByLabelText("Search documents and labels"), { target: { value: "fire" } });
  expect(names()).toEqual(["First floor"]);
  fireEvent.change(screen.getByLabelText("Search documents and labels"), { target: { value: "missing" } });
  expect(screen.getByText(/No document matches/)).toBeTruthy();
  fireEvent.change(screen.getByLabelText("Search documents and labels"), { target: { value: "" } });
  fireEvent.click(screen.getByText("Label Fire"));
  expect(names()).toEqual(["First floor"]);
  expect(showSort().getAttribute("data-label")).toBe("Fire");
  fireEvent.click(screen.getByText("Label Fire"));
  fireEvent.click(screen.getByText("Project School"));
  expect(names()).toEqual(["Second floor"]);
  fireEvent.click(screen.getByText("Project School"));
  fireEvent.click(screen.getByText("Edited today"));
  expect(screen.getByText("No files match these filters")).toBeTruthy();
  fireEvent.click(screen.getByText("Show all files"));
  expect(names()).toEqual(["Second floor", "First floor"]);
});

it("filters incoming and outgoing shares, counts them, and exports only what is shown", async () => {
  mocks.list.mockResolvedValue([first, { ...second, owner_id: "other" }]);
  mocks.sharedIds.mockResolvedValue(new Set([first.id, second.id]));
  render(createElement(DashboardScreen, props));
  await screen.findByText(first.name);
  await vi.waitFor(() => expect(JSON.parse(showSort().getAttribute("data-counts")!)).toEqual({ all: 2, sent: 1, received: 1 }));
  fireEvent.click(screen.getByText("Shared with me"));
  expect(names()).toEqual(["Second floor"]);
  fireEvent.click(screen.getByText("Shared by me"));
  expect(names()).toEqual(["First floor"]);
  await act(async () => { fireEvent.click(screen.getByText("Export list (CSV)")); });
  expect(mocks.share.mock.calls[0][0].message).toContain(first.name);
  expect(mocks.share.mock.calls[0][0].message).not.toContain(second.name);
});

it("offers a retry when sharing details fail and a way back when a view is empty", async () => {
  mocks.sharedIds.mockRejectedValue(new Error("offline"));
  render(createElement(DashboardScreen, props));
  await screen.findByText(first.name);
  fireEvent.click(screen.getByText("Shared by me"));
  const retry = await screen.findByText("Retry");
  mocks.sharedIds.mockResolvedValue(new Set());
  fireEvent.click(retry);
  fireEvent.click(await screen.findByText("Show all files"));
  expect(screen.getByText(first.name)).toBeTruthy();
});

it("has Survey's row menu, and each row runs once the menu has gone", async () => {
  render(createElement(DashboardScreen, props));
  await screen.findByText(first.name);
  menuFor(first.name);
  const menu = screen.getByRole("menu", { name: "Document actions" });
  expect(within(menu).getAllByRole("button").map((b) => b.textContent)).toEqual([
    "Details", "Rename", "Copy", "Paste", "Add label…", "Download", "Send to Survey", "Send to Plot", "Share", "Delete",
  ]);
  fireEvent.click(within(menu).getByText("Details"));
  expect(screen.queryByRole("dialog", { name: "Document details" })).toBeNull();
  await exit("Document actions");
  const details = screen.getByRole("dialog", { name: "Document details" });
  fireEvent.click(within(details).getByText("Download file"));
  expect(mocks.download).toHaveBeenCalledWith([first], expect.any(Function));
  fireEvent.click(within(details).getByText("Open file"));
  expect(mocks.noteOpened).toHaveBeenCalledWith(first.id);
});

it("renames from the menu and keeps a committed name after a failed list refresh", async () => {
  render(createElement(DashboardScreen, props));
  await screen.findByText(first.name);
  menuFor(first.name);
  fireEvent.click(screen.getByLabelText("Rename"));
  await exit("Document actions");
  fireEvent.change(screen.getByLabelText("Document name"), { target: { value: "  East hall  " } });
  mocks.list.mockRejectedValueOnce(new Error("Cache unavailable"));
  const save = screen.getByText("Save");
  await act(async () => { save.click(); save.click(); });
  expect(mocks.rename).toHaveBeenCalledOnce();
  expect(mocks.rename).toHaveBeenCalledWith({ ownerId: "me", previousName: first.name, name: "East hall", id: first.id });
  expect(screen.getByText("East hall")).toBeTruthy();
  expect(screen.queryByLabelText("Document name")).toBeNull();
});

it("puts labels on from the menu", async () => {
  render(createElement(DashboardScreen, props));
  await screen.findByText(first.name);
  menuFor(first.name);
  fireEvent.click(screen.getByLabelText("Add label…"));
  await exit("Document actions");
  fireEvent.click(within(screen.getByRole("dialog", { name: "Labels" })).getByText("Add Fire"));
  expect(mocks.addLabels).toHaveBeenCalledWith([first.id], ["Fire", "Level 2"]);
});

it("deletes to Archive with Undo, and explains Delete on someone else's document instead of running it", async () => {
  mocks.list.mockResolvedValue([first, { ...second, owner_id: "other" }]);
  mocks.archive.mockResolvedValueOnce("2026-12-10").mockResolvedValueOnce(null);
  render(createElement(DashboardScreen, props));
  await screen.findByText(first.name);
  menuFor(second.name);
  fireEvent.click(screen.getByLabelText("Delete"));
  await screen.findByText("Only the owner can delete this document.");
  expect(mocks.archive).not.toHaveBeenCalled();
  menuFor(first.name);
  fireEvent.click(screen.getByLabelText("Delete"));
  await exit("Document actions");
  await screen.findByText("Moved to Archive");
  expect(mocks.archive).toHaveBeenCalledWith("me", first, true);
  expect(names()).toEqual(["Second floor"]);
  await act(async () => { fireEvent.click(screen.getByLabelText("Undo")); });
  expect(mocks.archive).toHaveBeenLastCalledWith("me", first, false);
  await vi.waitFor(() => expect(names()).toEqual(["Second floor", "First floor"]));
});

it("shows the Archive with its own search, and Restore brings a document back", async () => {
  mocks.list.mockResolvedValue([first, { ...second, archived_at: "2026-12-11T00:00:00Z" }]);
  mocks.archive.mockResolvedValue(null);
  render(createElement(DashboardScreen, { ...props, archive: true }));
  await screen.findByText(second.name);
  expect(screen.getByText("Archive")).toBeTruthy();
  expect(screen.getByTestId("count").textContent).toBe("1 item");
  expect(screen.queryByText(first.name)).toBeNull();
  fireEvent.change(screen.getByLabelText("Search archive"), { target: { value: "missing" } });
  expect(screen.getByText("No archived documents match.")).toBeTruthy();
  fireEvent.change(screen.getByLabelText("Search archive"), { target: { value: "second" } });
  await act(async () => { fireEvent.click(screen.getByText("Restore")); });
  expect(mocks.archive).toHaveBeenCalledWith("me", expect.objectContaining({ id: second.id }), false);
  await screen.findByText("Nothing in Archive");
});

it("puts Select mode's actions in row two: All, Duplicate, Share, Delete, More; Done ends it", async () => {
  render(createElement(DashboardScreen, props));
  await screen.findByText(first.name);
  fireEvent.click(screen.getByLabelText("Select"));
  expect(screen.queryByLabelText("Search documents and labels")).toBeNull();
  expect(screen.getByTestId("count").textContent).toBe("0 selected");
  fireEvent.click(screen.getByLabelText("Share"));
  await screen.findByText("Select documents first.");
  fireEvent.click(screen.getByText(first.name));
  expect(screen.getByTestId("count").textContent).toBe("1 selected");
  await act(async () => { fireEvent.click(screen.getByLabelText("Share")); });
  expect(mocks.share).toHaveBeenCalledWith({ message: expect.stringContaining(first.id) });
  expect(mocks.share.mock.calls[0][0].message).not.toContain(second.id);
  fireEvent.click(screen.getByLabelText("Select all"));
  expect(screen.getByTestId("count").textContent).toBe("2 selected");
  fireEvent.click(screen.getByLabelText("Duplicate"));
  await screen.findByText("Duplicate one document at a time on the phone.");
  fireEvent.click(screen.getByLabelText("More actions"));
  await flush();
  fireEvent.click(within(screen.getByRole("menu", { name: "More actions" })).getByLabelText("Download"));
  await exit("More actions");
  expect(mocks.download).toHaveBeenCalledWith([first, second], expect.any(Function));
  fireEvent.click(screen.getByLabelText("Done"));
  expect(screen.getByLabelText("Search documents and labels")).toBeTruthy();
});

it("deletes a picked set to Archive and leaves the ones that aren't synced", async () => {
  mocks.readyForActions.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
  mocks.archive.mockResolvedValueOnce("2026-12-10");
  render(createElement(DashboardScreen, props));
  await screen.findByText(first.name);
  fireEvent.click(screen.getByLabelText("Select"));
  fireEvent.click(screen.getByLabelText("Select all"));
  await act(async () => { fireEvent.click(screen.getByLabelText("Delete")); });
  await vi.waitFor(() => expect(mocks.alert).toHaveBeenCalledOnce());
  expect(mocks.archive).toHaveBeenCalledOnce();
  expect(mocks.alert.mock.calls[0][1]).toMatch(/Archived 1 of 2/);
  expect(names()).toHaveLength(1);
});

it("hands Duplicate and Send to the web only after a press, never while recording or unsynced", async () => {
  render(createElement(DashboardScreen, props));
  await screen.findByText(first.name);
  async function send() {
    menuFor(first.name);
    fireEvent.click(screen.getByLabelText("Send to Survey"));
    await exit("Document actions");
    await vi.waitFor(() => expect(mocks.readyForActions).toHaveBeenCalledWith("me", first.id));
    mocks.readyForActions.mockClear();
  }
  mocks.readyForActions.mockResolvedValueOnce(false);
  await send();
  await screen.findByText(/Finish recordings and sync/);
  mocks.recorder.mockReturnValueOnce({ active: { walkthroughId: first.id } });
  await send();
  expect(mocks.open).not.toHaveBeenCalled();
  await send();
  await vi.waitFor(() => expect(mocks.open).toHaveBeenCalledOnce());
  expect(new URL(mocks.open.mock.calls[0][0]).search).toBe("?documentActions=" + first.id);
  // Copy then Paste is Survey's duplicate: Paste waits for a Copy.
  menuFor(first.name);
  expect(screen.getByLabelText<HTMLButtonElement>("Paste").disabled).toBe(true);
  fireEvent.click(screen.getByLabelText("Copy"));
  await exit("Document actions");
  menuFor(second.name);
  expect(screen.getByLabelText<HTMLButtonElement>("Paste").disabled).toBe(false);
});

it("shares a link or the on-device node list from Share, protecting spreadsheet cells", async () => {
  mocks.nodes.mockResolvedValue([{ id: "n", title: "Lobby\n2", location: "=1+1", page_index: 2 }]);
  render(createElement(DashboardScreen, props));
  await screen.findByText(first.name);
  menuFor(first.name);
  fireEvent.click(screen.getByLabelText("Share"));
  await exit("Document actions");
  const sheet = screen.getByRole("dialog", { name: "Share" });
  await act(async () => { fireEvent.click(within(sheet).getByText("Copy link")); });
  expect(mocks.copy.mock.calls[0][0]).toContain(first.id);
  await act(async () => { fireEvent.click(within(sheet).getByText("Share node list")); });
  const text = mocks.share.mock.calls.at(-1)![0].message;
  expect(text).toContain("\t3\tLobby 2\t\t'=1+1\t'=SUM(1+2)");
  expect(text).not.toContain("Whole walk");
});

it("keeps the phone's list size per user: Tiles in two columns, the list sizes in one", async () => {
  render(createElement(DashboardScreen, props));
  await screen.findByText(first.name);
  const columns = () => screen.getByTestId("documents").getAttribute("data-columns");
  for (const [label, size] of [["Tiles", "tiles"], ["Large list", "large"], ["Compact list", "compact"], ["Medium list", "medium"]]) {
    fireEvent.click(screen.getByText(label));
    expect(mocks.setItem).toHaveBeenCalledWith("walkthrough.listSize.me", size);
    expect(columns()).toBe(size === "tiles" ? "2" : "1");
  }
  mocks.width = 768;
  cleanup();
  render(createElement(DashboardScreen, props));
  await screen.findByText(first.name);
  fireEvent.click(screen.getByText("Tiles"));
  expect(mocks.setItem).toHaveBeenCalledWith("walkthrough.homeLayout.me", "grid");
  expect(columns()).toBe("4");
});

it("opens New / Import, cancels without a write and still offers a blank document", async () => {
  render(createElement(DashboardScreen, props));
  await screen.findByText(first.name);
  fireEvent.click(screen.getByText("New / Import"));
  for (const label of ["Survey", "Plot", "File from this device", "Google Drive", "OneDrive / SharePoint"]) {
    expect(screen.getByRole("button", { name: label })).toBeTruthy();
  }
  fireEvent.click(screen.getByText("Cancel"));
  fireEvent.click(screen.getByText("New / Import"));
  fireEvent.click(within(screen.getByRole("dialog")).getByText("New document"));
  expect(screen.getByLabelText("Document name")).toBeTruthy();
  fireEvent.click(screen.getByText("Cancel"));
  expect(mocks.open).not.toHaveBeenCalled();
  expect(props.onOpenWalkthrough).not.toHaveBeenCalled();
});

it("creates and opens one document from an empty list after checking the name", async () => {
  mocks.list.mockResolvedValue([]);
  mocks.createWalk.mockRejectedValueOnce(new Error("Storage full")).mockResolvedValueOnce(first);
  render(createElement(DashboardScreen, props));
  await screen.findByText("No documents yet");
  fireEvent.click(screen.getByText("New / Import"));
  fireEvent.click(within(screen.getByRole("dialog")).getByText("New document"));
  const field = screen.getByLabelText("Document name") as HTMLInputElement;
  fireEvent.change(field, { target: { value: "a".repeat(300) } });
  fireEvent.click(screen.getByText("Create"));
  expect(screen.getByText(/up to 200 characters/)).toBeTruthy();
  fireEvent.change(field, { target: { value: first.name } });
  fireEvent.click(screen.getByText("Create"));
  await screen.findByText("Storage full");
  const create = screen.getByText("Create");
  await act(async () => { create.click(); create.click(); });
  expect(mocks.createWalk).toHaveBeenCalledTimes(2);
  expect(props.onOpenWalkthrough).toHaveBeenCalledExactlyOnceWith(first);
  expect(mocks.noteOpened).toHaveBeenCalledWith(first.id);
});

it("does not share an old account's links if the account changes while checking sync", async () => {
  const pending = Promise.withResolvers<{ localOnly: boolean; unsent: number }>();
  mocks.state.mockReturnValueOnce(pending.promise);
  const { unmount } = render(createElement(DashboardScreen, props));
  await screen.findByText(first.name);
  fireEvent.click(screen.getByLabelText("Select"));
  fireEvent.click(screen.getByText(first.name));
  fireEvent.click(screen.getByLabelText("Share"));
  unmount();
  await act(async () => pending.resolve({ localOnly: false, unsent: 0 }));
  expect(mocks.share).not.toHaveBeenCalled();
});
