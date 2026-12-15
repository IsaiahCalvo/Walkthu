// @vitest-environment jsdom
import { createElement, act, type ReactNode } from "react";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Session } from "@supabase/supabase-js";
import { SettingsTab } from "./SettingsTab";
import { webSettings } from "./settingsLinks";
import { ProjectsTab } from "./ProjectsTab";
import { TemplatesTab } from "./TemplatesTab";
import { DashboardScreen } from "../dashboard/DashboardScreen";
import { AuthScreen } from "../auth/AuthScreen";

// Render the actual screen logic using the DOM renderer's React version.
vi.mock("react", async () => {
  const { createRequire } = await import("node:module");
  const require = createRequire(import.meta.url);
  return createRequire(require.resolve("react-dom/package.json"))("react");
});

const mocks = vi.hoisted(() => ({
  sharedIds: vi.fn(), sortExit: null as null | (() => void), createWalk: vi.fn(), rename: vi.fn(), readyForActions: vi.fn(), recorder: vi.fn(), width: 390, fontScale: 1, setItem: vi.fn(), state: vi.fn(), nodes: vi.fn(), page: vi.fn(), createProject: vi.fn(), archive: vi.fn(), exit: null as null | (() => void), alert: vi.fn(), open: vi.fn(), list: vi.fn(), share: vi.fn(), copy: vi.fn(), order: vi.fn(),
  rpc: vi.fn(), session: vi.fn(), OAuth: vi.fn(), exchange: vi.fn(), getItem: vi.fn(),
}));
type Props = {
  children?: ReactNode; label?: string; accessibilityLabel?: string; disabled?: boolean;
  visible?: boolean; onExited?: () => void; placeholder?: string; value?: string; onChangeText?: (text: string) => void;
  onPress?: () => void; footer?: ReactNode; title?: string;
};
function button({ onPress, disabled, accessibilityLabel, children, label }: Props) {
  return createElement("button", { disabled, onClick: onPress, "aria-label": accessibilityLabel }, label ?? children);
}
function input({ placeholder, accessibilityLabel, value, onChangeText }: Props) {
  return createElement("input", { value, "aria-label": accessibilityLabel ?? placeholder,
    onChange: (e: { target: { value: string } }) => onChangeText?.(e.target.value) });
}
function block({ children }: Props) { return createElement("div", {}, children); }
vi.mock("@react-native-community/netinfo", () => ({ default: { addEventListener: () => () => {} } }));
vi.mock("expo-file-system/legacy", () => ({ cacheDirectory: null }));
vi.mock("react-native", () => ({
  Animated: { View: block, Value: class { interpolate() { return 1; } setValue() {} }, timing: () => ({ start() {}, stop() {} }) },
  Keyboard: { dismiss: vi.fn() },
  AppState: { currentState: "active", addEventListener: () => ({ remove: vi.fn() }) },
  Pressable: button, Text: block, ScrollView: block, KeyboardAvoidingView: block, View: block, TextInput: input,
  ActivityIndicator: () => null, RefreshControl: () => null, Alert: { alert: mocks.alert }, Platform: { OS: "android" },
  Linking: { openURL: mocks.open, getInitialURL: async () => null, addEventListener: () => ({ remove: vi.fn() }) },
  Share: { share: mocks.share }, useWindowDimensions: () => ({ width: mocks.width, fontScale: mocks.fontScale }),
  FlatList: ({ data, numColumns, renderItem, ListEmptyComponent, ListHeaderComponent }: {
    numColumns?: number;
    data: unknown[]; renderItem: (row: unknown) => ReactNode; ListEmptyComponent?: ReactNode; ListHeaderComponent?: ReactNode;
  }) => createElement("div", { "data-testid": "documents", "data-columns": numColumns }, ListHeaderComponent, data.length
    ? data.map((item, index) => createElement("div", { key: index }, renderItem({ item, index })))
    : ListEmptyComponent),
}));
vi.mock("@/components/ui", () => ({
  Button: button, SectionLabel: block, useFocusWhenOpen: () => null,
  SheetModal: ({ visible, title, children, footer, onExited }: Props) => {
    if (onExited && title === "Sort documents") mocks.sortExit = onExited;
    else if (onExited) mocks.exit = onExited;
    return visible ? createElement("div", { role: "dialog" }, title, children, footer) : null;
  },
}));
vi.mock("@/components/home", () => ({
  HomeHeader: ({ titleAction, children }: Props & { titleAction?: ReactNode }) => createElement("div", {}, titleAction, children), ListPanel: block, EmptyState: ({ title, action }: Props & { action?: ReactNode }) => createElement("div", {}, title, action), SearchField: input,
}));
vi.mock("lucide-react-native", () => ({
  ExternalLink: () => null, Archive: () => null, ChevronLeft: () => null, ChevronRight: () => null, ChevronDown: () => null, Search: () => null,
  Plus: () => null, PencilLine: () => null, ArrowDownUp: () => null, Check: () => null,
  ListChecks: () => null, CircleCheck: () => null, Circle: () => null, EllipsisVertical: () => null, FileText: () => null,
  LayoutTemplate: () => null, Folder: () => null, FolderOpen: () => null, Link: () => null, RefreshCw: () => null, Share2: () => null,
}));
vi.mock("@/appearance", () => ({ makeStyles: () => () => ({}), useTheme: () => ({ colors: {}, type: {} }) }));
vi.mock("@/theme", () => ({ fonts: {}, radii: {} }));
vi.mock("@/lib/motion", () => ({ useLayoutGlide: vi.fn(), MOTION_STATE_MS: 150, EASE_OUT: vi.fn(), useReduceMotion: () => false }));
vi.mock("@/storage/localDatabase", () => ({
  createWalkthrough: mocks.createWalk, renameWalkthrough: mocks.rename,
  readyForDocumentActions: mocks.readyForActions, documentShareState: mocks.state, listNodes: mocks.nodes, listNodeTypes: async () => [],
  listNotes: async () => [{ node_id: "n", text: "=SUM(1+2)" }, { node_id: null, text: "Whole walk" }],
  listCachedWalkthroughs: mocks.list, initializeLocalDatabase: async () => {} }));
vi.mock("@/sync/syncQueue", () => ({ syncOutbox: async () => ({ outcome: "offline" }), cacheRemoteWalkthroughs: vi.fn() }));
vi.mock("../capture/activeAudioCapture", () => ({ activeAudioCapture: { getSnapshot: mocks.recorder } }));
vi.mock("../dashboard/documentViews", async importOriginal => ({
  ...await importOriginal<typeof import("../dashboard/documentViews")>(), sharedDocumentIds: mocks.sharedIds,
}));
vi.mock("../dashboard/archive", () => ({ setDocumentArchived: mocks.archive }));
vi.mock("../dashboard/PlanThumb", () => ({ PlanThumb: () => null }));
vi.mock("../dashboard/DashboardSyncStatus", () => ({ DashboardSyncStatus: () => null }));
vi.mock("expo-constants", () => ({ default: { expoConfig: { version: "1.0" } } }));
vi.mock("expo-clipboard", () => ({ setStringAsync: mocks.copy }));
vi.mock("expo-web-browser", () => ({ maybeCompleteAuthSession: vi.fn(), openAuthSessionAsync: mocks.session }));
vi.mock("expo-linking", () => ({ createURL: () => "walkthrough://auth-callback" }));
vi.mock("expo-apple-authentication", () => ({}));
vi.mock("expo-crypto", () => ({}));
vi.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
vi.mock("react-native-svg", () => ({ default: () => null, Rect: () => null, Path: () => null }));
vi.mock("@/components/StoreLegalLinks", () => ({ StoreLegalLinks: () => null }));
vi.mock("@/components/WalkthroughLogo", () => ({ WalkthroughLogo: () => null }));
vi.mock("@react-native-async-storage/async-storage", () => ({ default: { getItem: mocks.getItem, setItem: mocks.setItem } }));
vi.mock("@/lib/supabase", () => ({ supabase: {
  schema: () => ({ rpc: mocks.rpc }), from: vi.fn().mockReturnThis(), select: vi.fn().mockReturnThis(),
  in: vi.fn().mockReturnThis(), is: vi.fn().mockReturnThis(), order: mocks.order,
  auth: { signInWithOAuth: mocks.OAuth, exchangeCodeForSession: mocks.exchange },
} }));
vi.mock("./projectPage", () => ({
  PAGE_SIZE: 50, loadProjectPage: mocks.page, createProject: mocks.createProject,
}));

const props = { avatar: "A", onAvatar: vi.fn(), userId: "me" };
const first = { id: "11111111-1111-4111-8111-111111111111", name: "First floor", updated_at: "2026-12-01" };
const second = { id: "22222222-2222-4222-8222-222222222222", name: "Second floor", updated_at: "2026-12-02" };
beforeEach(() => {
  vi.clearAllMocks();
  mocks.width = 390;
  mocks.fontScale = 1;
  mocks.readyForActions.mockResolvedValue(true);
  mocks.recorder.mockReturnValue({ active: null });
  mocks.setItem.mockResolvedValue(undefined);
  mocks.state.mockResolvedValue({ localOnly: false, unsent: 0 });
  mocks.open.mockResolvedValue(undefined);
  mocks.page.mockResolvedValue({ query: "", entries: [{ id: "p1", name: "School" }], hasNext: false });
  mocks.list.mockResolvedValue([first, second]);
  mocks.getItem.mockResolvedValue(null);
});
afterEach(cleanup);

it("filters project documents separately, opens a cached walk natively and keeps a web fallback", async () => {
  mocks.list.mockResolvedValue([first]);
  mocks.rpc.mockImplementation((name) => ({ abortSignal: async () => ({
    data: name === "list_project_walkthroughs" ? [first, second] : {},
  }) }));
  const onOpenWalkthrough = vi.fn();
  render(createElement(ProjectsTab, { ...props, onOpenWalkthrough }));
  fireEvent.click(await screen.findByText("School"));
  await screen.findByText("Open in Walkthru");
  expect(mocks.list).toHaveBeenCalledWith("me");
  fireEvent.click(screen.getByText(first.name));
  expect(onOpenWalkthrough).toHaveBeenCalledWith(first);
  expect(mocks.open).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText("Search documents"), { target: { value: "second" } });
  expect(screen.queryByText(first.name)).toBeNull();
  fireEvent.click(screen.getByText(second.name));
  expect(mocks.open).toHaveBeenCalledWith(expect.stringContaining("/survey-projects/p1/walks/" + second.id));
});

it("lets an owner collapse filtered matches and edit a category, while a shared template stays read only", async () => {
  mocks.order.mockResolvedValueOnce({ data: [
    { id: "mine", name: "Mine", owner_id: "me" }, { id: "other", name: "Shared", owner_id: "other" },
  ] }).mockResolvedValueOnce({ data: [
    { id: "cat", template_id: "mine", name: "Camera", color: "#123456", glyph: "C" },
    { id: "other-cat", template_id: "other", name: "Camera B", color: null, glyph: null },
  ] });
  render(createElement(TemplatesTab, props));
  await screen.findByText("Mine");
  fireEvent.change(screen.getByLabelText("Search templates"), { target: { value: "camera" } });
  expect(screen.queryByLabelText("Rename Shared")).toBeNull();
  expect(screen.queryByLabelText("Edit appearance of Camera B")).toBeNull();
  fireEvent.click(screen.getByText("Mine"));
  expect(screen.queryByLabelText("Rename Mine")).toBeNull();
  fireEvent.click(screen.getByText("Mine"));
  fireEvent.click(screen.getByLabelText("Edit appearance of Camera"));
  expect(screen.getByLabelText<HTMLInputElement>("Ring color").value).toBe("#123456");
  expect(screen.getByLabelText<HTMLInputElement>("Symbol or initials").value).toBe("C");
});

it("shares just the selected document links and leaves access unchanged", async () => {
  const session = { user: { id: "me" } } as Session;
  render(createElement(DashboardScreen, { ...props, session, onOpenWalkthrough: vi.fn() }));
  fireEvent.click(await screen.findByLabelText("More for First floor"));
  fireEvent.click(screen.getByLabelText("Select documents"));
  expect(screen.queryByText("Share links")).toBeNull();
  await act(async () => { mocks.exit?.(); });
  await act(async () => { fireEvent.click(screen.getByText("Share links")); });
  expect(mocks.share).toHaveBeenCalledWith({ message: expect.stringContaining(first.id) });
  expect(mocks.share.mock.calls[0][0].message).not.toContain(second.id);
  fireEvent.click(screen.getByText("Select all"));
  await act(async () => { fireEvent.click(screen.getByText("Copy links")); });
  await screen.findByText("Links copied. Access is unchanged.");
  expect(mocks.copy.mock.calls[0][0].split("\n")).toEqual([expect.stringContaining(first.id), expect.stringContaining(second.id)]);
  fireEvent.change(screen.getByLabelText("Search documents"), { target: { value: "second" } });
  fireEvent.click(screen.getByText("Deselect shown"));
  await act(async () => { fireEvent.click(screen.getByText("Copy links")); });
  expect(mocks.copy.mock.calls[1][0]).toContain(first.id);
  expect(mocks.copy.mock.calls[1][0]).not.toContain(second.id);
  fireEvent.click(screen.getByText("Select shown"));
  fireEvent.click(screen.getByLabelText("Done"));
  expect(screen.queryByText("Share links")).toBeNull();
});

it.each(["error", "reject", "missing"])("re-enables providers after a browser sign-in failure (%s)", async (failure) => {
  mocks.OAuth.mockResolvedValue({ data: { url: "https://example.invalid" } });
  if (failure === "reject") mocks.session.mockRejectedValueOnce(new Error("offline"));
  else mocks.session.mockResolvedValueOnce({ type: "success", url: "walkthrough://auth-callback?" + (failure === "error" ? "error=denied" : "") });
  render(createElement(AuthScreen));
  const button = screen.getByRole<HTMLButtonElement>("button", { name: "Continue with Google" });
  fireEvent.click(button);
  await vi.waitFor(() => expect(mocks.alert).toHaveBeenCalled());
  await vi.waitFor(() => expect(button.disabled).toBe(false));
});

it("archives and restores only owned documents while keeping shared ones available", async () => {
  const session = { user: { id: "me" } } as Session;
  const mine = { ...first, owner_id: "me" };
  mocks.list.mockResolvedValue([mine, { ...second, owner_id: "other" }]);
  mocks.archive.mockResolvedValueOnce("2026-12-10").mockResolvedValueOnce(null);
  render(createElement(DashboardScreen, { ...props, session, onOpenWalkthrough: vi.fn() }));
  fireEvent.click(await screen.findByLabelText("More for Second floor"));
  expect(screen.queryByLabelText("Archive")).toBeNull();
  fireEvent.click(screen.getByLabelText("More for First floor"));
  fireEvent.click(screen.getByLabelText("Archive"));
  await act(async () => { mocks.exit?.(); });
  expect(mocks.archive).toHaveBeenCalledWith("me", mine, true);
  expect(screen.queryByText("First floor")).toBeNull();
  expect(screen.getByText("Second floor")).toBeTruthy();
  fireEvent.click(screen.getByLabelText("Open Archive"));
  expect(screen.queryByText("Second floor")).toBeNull();
  fireEvent.change(screen.getByLabelText("Search archive"), { target: { value: "missing" } });
  expect(screen.getByText("No archived documents match.")).toBeTruthy();
  fireEvent.change(screen.getByLabelText("Search archive"), { target: { value: "first" } });
  fireEvent.click(screen.getByText("Restore"));
  await screen.findByText("Nothing in Archive");
  fireEvent.click(screen.getByText("Back to documents"));
  expect(screen.getByText("First floor")).toBeTruthy();
});

it.each(["{", "{}", '[{"id":"t","name":"Draft","categories":null}]'])(
  "offers retry instead of crashing when the offline template cache is invalid (%s)", async saved => {
    mocks.getItem.mockResolvedValueOnce(saved);
    mocks.order.mockRejectedValueOnce(new Error("offline"));
    render(createElement(TemplatesTab, props));
    await screen.findByText("Could not load templates. Pull to retry.");
    expect(screen.queryByText("Draft")).toBeNull();
    expect(mocks.getItem).toHaveBeenCalledWith("walkthrough.templates.me");
  });

it("searches the last valid per-user cache and makes the offline state clear", async () => {
  mocks.getItem.mockResolvedValueOnce(JSON.stringify([{ id: "t", name: "Floor plans", categories: [] }]));
  mocks.order.mockRejectedValueOnce(new Error("offline"));
  render(createElement(TemplatesTab, props));
  await screen.findByText("Offline. Showing the last saved copy. Pull to retry.");
  fireEvent.change(screen.getByLabelText("Search templates"), { target: { value: " FLoor " } });
  expect(screen.getByText("Floor plans")).toBeTruthy();
  fireEvent.change(screen.getByLabelText("Search templates"), { target: { value: "roof" } });
  expect(screen.queryByText("Floor plans")).toBeNull();
});

it("pages in both directions, keeps the query after going back and leaves walks accessible if other assets fail", async () => {
  mocks.page.mockImplementation(async (offset: number, query: string) => ({
    query, entries: [{ id: "p1", name: query ? "Annex" : offset === 0 ? "School" : "Hospital" }],
    hasNext: offset === 0 && !query,
  }));
  mocks.rpc.mockImplementation((name) => ({
    abortSignal: async () => name === "list_project_walkthroughs" ? { data: [first] } : { error: "offline" },
  }));
  render(createElement(ProjectsTab, { ...props, onOpenWalkthrough: vi.fn() }));
  fireEvent.click(await screen.findByText("Next"));
  await screen.findByText("Hospital");
  fireEvent.click(screen.getByText("Previous"));
  await screen.findByText("School");
  fireEvent.change(screen.getByLabelText("Search projects"), { target: { value: "Annex" } });
  fireEvent.click(await screen.findByText("Annex"));
  await screen.findByText(/Could not load Survey documents/);
  expect(screen.getByText(first.name)).toBeTruthy();
  fireEvent.click(screen.getByLabelText("Back to all projects"));
  await screen.findByText("Annex");
  expect(screen.getByDisplayValue("Annex")).toBeTruthy();
  expect(mocks.page.mock.calls.map(([offset, query]) => [offset, query])).toEqual([
    [0, ""], [50, ""], [0, ""], [0, "annex"], [0, "annex"],
  ]);
});

it("distinguishes an empty project list from no results, then opens a newly created project", async () => {
  mocks.page.mockResolvedValue({ query: "", entries: [], hasNext: false });
  mocks.createProject.mockResolvedValueOnce({ id: "p3", name: "New Annex" });
  mocks.rpc.mockImplementation(() => ({ abortSignal: async () => ({ data: [] }) }));
  render(createElement(ProjectsTab, { ...props, onOpenWalkthrough: vi.fn() }));
  await screen.findByText("No projects yet");
  fireEvent.change(screen.getByLabelText("Search projects"), { target: { value: "Annex" } });
  expect(screen.getByText(/No project matches/)).toBeTruthy();
  fireEvent.click(screen.getByText("New"));
  expect(screen.getByText<HTMLButtonElement>("Create").disabled).toBe(true);
  fireEvent.change(screen.getByLabelText("Project name"), { target: { value: "New Annex" } });
  fireEvent.click(screen.getByText("Create"));
  await screen.findByText("No documents here yet");
  expect(mocks.createProject).toHaveBeenCalledWith("me", "New Annex");
  expect(mocks.rpc).toHaveBeenCalledWith("list_project_walkthroughs", { p_project_id: "p3" });
});

async function openDocumentExport() {
  const session = { user: { id: "me" } } as Session;
  render(createElement(DashboardScreen, { ...props, session, onOpenWalkthrough: vi.fn() }));
  fireEvent.click(await screen.findByLabelText("More for First floor"));
  fireEvent.click(screen.getByLabelText("Share or export"));
  await act(async () => { mocks.exit?.(); });
}

it("shares only explicitly requested on-device node text, protects spreadsheet cells and blocks a device-only link", async () => {
  mocks.state.mockResolvedValue({ localOnly: true, unsent: 1 });
  mocks.nodes.mockResolvedValue([{ id: "n", title: "Lobby\n2", location: "=1+1", page_index: 2 }]);
  await openDocumentExport();
  expect(mocks.open).not.toHaveBeenCalled();
  expect(mocks.share).not.toHaveBeenCalled();
  expect(screen.getByText<HTMLButtonElement>("Share or export on web").disabled).toBe(true);
  fireEvent.click(screen.getByText("Share node list"));
  await vi.waitFor(() => expect(mocks.share).toHaveBeenCalledTimes(1));
  const text = mocks.share.mock.calls[0][0].message;
  expect(text.split("\n")).toHaveLength(2);
  expect(text).toContain("\t3\tLobby 2\t\t'=1+1\t'=SUM(1+2)");
  expect(text).not.toContain("Whole walk");
  expect(mocks.nodes).toHaveBeenCalledWith(first.id, "me");
});

it("warns before opening the web copy with pending changes and never sends automatically", async () => {
  mocks.state.mockResolvedValue({ localOnly: false, unsent: 2 });
  await openDocumentExport();
  expect(screen.getByText(/web copy is missing changes/)).toBeTruthy();
  expect(mocks.open).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("Share or export on web"));
  await vi.waitFor(() => expect(mocks.open).toHaveBeenCalledWith(expect.stringContaining("/walkthroughs/" + first.id + "?share=1")));
  expect(mocks.share).not.toHaveBeenCalled();
});

it("keeps rows on phones, switches grid density on tablets and opens the correct document", async () => {
  const session = { user: { id: "me" } } as Session;
  const onOpenWalkthrough = vi.fn();
  const dashboard = () => createElement(DashboardScreen, { ...props, session, onOpenWalkthrough });
  const { rerender } = render(dashboard());
  const columns = () => screen.getByTestId("documents").getAttribute("data-columns");
  await screen.findByText(first.name);
  expect(screen.queryByText("Grid view")).toBeNull();
  expect(columns()).toBe("1");
  expect(screen.queryByText("Export list")).toBeNull();
  mocks.width = 768;
  rerender(dashboard());
  expect(screen.getByText("Export list")).toBeTruthy();
  fireEvent.click(screen.getByText("Grid view"));
  expect(columns()).toBe("3");
  expect(mocks.setItem).toHaveBeenCalledWith("walkthrough.homeLayout.me", "grid");
  fireEvent.click(screen.getByText(second.name));
  expect(onOpenWalkthrough).toHaveBeenCalledWith(second);
  fireEvent.click(screen.getByLabelText("More for First floor"));
  fireEvent.click(screen.getByLabelText("Select documents"));
  await act(async () => { mocks.exit?.(); });
  fireEvent.click(screen.getByText("List view"));
  expect(columns()).toBe("1");
  await act(async () => fireEvent.click(screen.getByText("Copy links")));
  expect(mocks.copy.mock.calls[0][0]).toContain(first.id);
  expect(mocks.copy.mock.calls[0][0]).not.toContain(second.id);
  expect(onOpenWalkthrough).toHaveBeenCalledOnce();
});

it("restores a saved grid after rotation and keeps Archive in a single column", async () => {
  const session = { user: { id: "me" } } as Session;
  const dashboard = () => createElement(DashboardScreen, { ...props, session, onOpenWalkthrough: vi.fn() });
  mocks.width = 1024;
  mocks.getItem.mockResolvedValue("grid");
  mocks.list.mockResolvedValue([first, { ...second, owner_id: "me", archived_at: "2026-12-11" }]);
  const { rerender } = render(dashboard());
  const columns = () => screen.getByTestId("documents").getAttribute("data-columns");
  await screen.findByText("List view");
  expect(columns()).toBe("4");
  fireEvent.click(await screen.findByLabelText("Open Archive"));
  expect(columns()).toBe("1");
  fireEvent.click(screen.getByText("Back to documents"));
  mocks.width = 639;
  rerender(dashboard());
  expect(columns()).toBe("1");
  mocks.width = 640;
  rerender(dashboard());
  expect(columns()).toBe("3");
});

it("opens a specific owned template on demand and keeps sharing a separate web choice", async () => {
  mocks.order.mockResolvedValueOnce({ data: [
    { id: first.id, name: "My plan", owner_id: "me" },
    { id: second.id, name: "Other plan", owner_id: "other" },
  ] }).mockResolvedValueOnce({ data: [] });
  render(createElement(TemplatesTab, props));
  fireEvent.click(await screen.findByText("Other plan"));
  expect(screen.queryByLabelText("Manage Other plan on the web")).toBeNull();
  fireEvent.click(screen.getByText("My plan"));
  expect(mocks.open).not.toHaveBeenCalled();
  await act(async () => fireEvent.click(screen.getByLabelText("Manage My plan on the web")));
  expect(new URL(mocks.open.mock.calls[0][0]).search).toBe("?section=templates&template=" + first.id);
  await act(async () => fireEvent.click(screen.getByText("Manage template shares on the web")));
  expect(new URL(mocks.open.mock.calls[1][0]).search).toBe("?section=templates");
  expect(mocks.share).not.toHaveBeenCalled();
  expect(mocks.rpc).not.toHaveBeenCalled();
  mocks.open.mockRejectedValueOnce(new Error("offline"));
  await act(async () => fireEvent.click(screen.getByLabelText("Manage My plan on the web")));
  expect(mocks.alert).toHaveBeenCalledWith("Couldn’t open templates", expect.any(String));
});

it("only hands a synced document to web actions after an explicit press, never during recording or after a failed read", async () => {
  const session = { user: { id: "me" } } as Session;
  render(createElement(DashboardScreen, { ...props, session, onOpenWalkthrough: vi.fn() }));
  async function choose() {
    fireEvent.click(await screen.findByLabelText("More for First floor"));
    fireEvent.click(screen.getByLabelText("Duplicate, send or delete on web"));
    await act(async () => { mocks.exit?.(); });
    await vi.waitFor(() => expect(mocks.readyForActions).toHaveBeenCalledWith("me", first.id));
    mocks.readyForActions.mockClear();
  }
  mocks.readyForActions.mockResolvedValueOnce(false);
  await choose();
  await screen.findByText(/Finish recordings and sync/);
  mocks.recorder.mockReturnValueOnce({ active: { walkthroughId: first.id } });
  await choose();
  mocks.readyForActions.mockRejectedValueOnce(new Error("storage"));
  await choose();
  await screen.findByText(/Could not open document actions/);
  expect(mocks.open).not.toHaveBeenCalled();
  await choose();
  await vi.waitFor(() => expect(mocks.open).toHaveBeenCalledOnce());
  expect(new URL(mocks.open.mock.calls[0][0]).search).toBe("?documentActions=" + first.id);
  expect(mocks.archive).not.toHaveBeenCalled();
  expect(mocks.share).not.toHaveBeenCalled();
});

it("opens New / Import from Documents, cancels without a write and still offers a blank document", async () => {
  const session = { user: { id: "me" } } as Session;
  const onOpenWalkthrough = vi.fn();
  render(createElement(DashboardScreen, { ...props, session, onOpenWalkthrough }));
  await screen.findByText("First floor");
  fireEvent.click(screen.getByText("New / Import"));
  for (const label of ["Survey", "Plot", "File from this device", "Google Drive", "OneDrive / SharePoint"]) {
    expect(screen.getByRole("button", { name: label })).toBeTruthy();
  }
  fireEvent.click(screen.getByText("Cancel"));
  expect(screen.queryByText("Import on the web")).toBeNull();
  fireEvent.click(screen.getByText("New / Import"));
  fireEvent.click(within(screen.getByRole("dialog")).getByText("New document"));
  expect(screen.getByLabelText("Document name")).toBeTruthy();
  fireEvent.click(screen.getByText("Cancel"));
  expect(mocks.open).not.toHaveBeenCalled();
  expect(onOpenWalkthrough).not.toHaveBeenCalled();
});

it("creates and opens one offline document from an empty list after validating and retrying the name", async () => {
  const session = { user: { id: "me" } } as Session;
  mocks.list.mockResolvedValue([]);
  mocks.createWalk.mockRejectedValueOnce(new Error("Storage full")).mockResolvedValueOnce(first);
  const onOpenWalkthrough = vi.fn();
  render(createElement(DashboardScreen, { ...props, session, onOpenWalkthrough }));
  await screen.findByText("No documents yet");
  fireEvent.click(screen.getByText("New / Import"));
  fireEvent.click(within(screen.getByRole("dialog")).getByText("New document"));
  const input = screen.getByLabelText("Document name") as HTMLInputElement;
  fireEvent.change(input, { target: { value: "a".repeat(300) } });
  fireEvent.click(screen.getByText("Create"));
  expect(screen.getByText(/up to 200 characters/)).toBeTruthy();
  expect(mocks.createWalk).not.toHaveBeenCalled();
  fireEvent.change(input, { target: { value: first.name } });
  fireEvent.click(screen.getByText("Create"));
  await screen.findByText("Storage full");
  expect(input.value).toBe(first.name);
  const create = screen.getByText("Create");
  await act(async () => { create.click(); create.click(); });
  expect(mocks.createWalk).toHaveBeenCalledTimes(2);
  expect(onOpenWalkthrough).toHaveBeenCalledOnce();
  expect(onOpenWalkthrough).toHaveBeenCalledWith(first);
  expect(screen.getByText(first.name)).toBeTruthy();
});

it("clears an empty search and keeps a committed rename visible after a failed list refresh", async () => {
  const session = { user: { id: "me" } } as Session;
  render(createElement(DashboardScreen, { ...props, session, onOpenWalkthrough: vi.fn() }));
  await screen.findByText(first.name);
  const search = screen.getByLabelText("Search documents");
  fireEvent.change(search, { target: { value: "missing" } });
  expect(screen.getByText(/No document matches/)).toBeTruthy();
  fireEvent.change(search, { target: { value: "" } });
  fireEvent.click(screen.getByLabelText("More for First floor"));
  fireEvent.click(screen.getByLabelText("Rename"));
  await act(async () => { mocks.exit?.(); });
  fireEvent.change(screen.getByLabelText("Document name"), { target: { value: "  East hall  " } });
  mocks.list.mockRejectedValueOnce(new Error("Cache unavailable"));
  const save = screen.getByText("Save");
  await act(async () => { save.click(); save.click(); });
  expect(mocks.rename).toHaveBeenCalledOnce();
  expect(mocks.rename).toHaveBeenCalledWith({ ownerId: "me", previousName: first.name, name: "East hall", id: first.id });
  expect(screen.getByText("East hall")).toBeTruthy();
  expect(screen.queryByLabelText("Document name")).toBeNull();
});

it("selects from the heading and exports only the matching documents from Sort", async () => {
  const session = { user: { id: "me" } } as Session;
  render(createElement(DashboardScreen, { ...props, session, onOpenWalkthrough: vi.fn() }));
  await screen.findByText(first.name);
  fireEvent.click(screen.getByLabelText("Select"));
  expect(screen.getByText("Select all")).toBeTruthy();
  fireEvent.click(screen.getByLabelText("Done"));
  fireEvent.change(screen.getByLabelText("Search documents"), { target: { value: "second" } });
  fireEvent.click(screen.getByText("Last edited"));
  fireEvent.click(screen.getByText("Export list (CSV)"));
  expect(mocks.share).not.toHaveBeenCalled();
  await act(async () => { mocks.sortExit?.(); });
  expect(mocks.share).toHaveBeenCalledOnce();
  expect(mocks.share.mock.calls[0][0].message).toContain(second.name);
  expect(mocks.share.mock.calls[0][0].message).not.toContain(first.name);
});

it("filters incoming and outgoing shares and never includes hidden documents in an export", async () => {
  const session = { user: { id: "me" } } as Session;
  mocks.list.mockResolvedValue([{ ...first, owner_id: "me" }, { ...second, owner_id: "other" }]);
  mocks.sharedIds.mockResolvedValue(new Set([first.id, second.id]));
  render(createElement(DashboardScreen, { ...props, session, onOpenWalkthrough: vi.fn() }));
  await screen.findByText(first.name);
  fireEvent.click(screen.getByText("Last edited"));
  fireEvent.click(screen.getByText("Shared with me"));
  expect(screen.queryByText(first.name)).toBeNull();
  expect(screen.getByText(second.name)).toBeTruthy();
  fireEvent.click(screen.getByText("Shared with me"));
  fireEvent.click(screen.getByText("Shared by me"));
  await screen.findByText(first.name);
  expect(mocks.sharedIds).toHaveBeenCalledWith("me");
  expect(screen.queryByText(second.name)).toBeNull();
  fireEvent.click(screen.getByText("Shared by me"));
  fireEvent.click(screen.getByText("Export list (CSV)"));
  await act(async () => { mocks.sortExit?.(); });
  expect(mocks.share.mock.calls[0][0].message).toContain(first.name);
  expect(mocks.share.mock.calls[0][0].message).not.toContain(second.name);
});

it("offers a retry when sharing details fail and an exit when the result is empty", async () => {
  const session = { user: { id: "me" } } as Session;
  mocks.sharedIds.mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce(new Set());
  render(createElement(DashboardScreen, { ...props, session, onOpenWalkthrough: vi.fn() }));
  await screen.findByText(first.name);
  fireEvent.click(screen.getByText("Last edited"));
  fireEvent.click(screen.getByText("Shared by me"));
  fireEvent.click(await screen.findByText("Retry"));
  fireEvent.click(await screen.findByText("Show all files"));
  expect(screen.getByText(first.name)).toBeTruthy();
});

it("keeps the phone layout per user and maintains selection when switching sizes", async () => {
  const session = { user: { id: "me" } } as Session;
  render(createElement(DashboardScreen, { ...props, session, onOpenWalkthrough: vi.fn() }));
  await screen.findByText(first.name);
  fireEvent.click(screen.getByLabelText("Select"));
  fireEvent.click(screen.getByText(first.name));
  for (const [label, size] of [["Tiles", "tiles"], ["Large list", "large"], ["Compact list", "compact"], ["Medium list", "medium"]]) {
    fireEvent.click(screen.getByText("Last edited"));
    fireEvent.click(screen.getByText(label));
    expect(mocks.setItem).toHaveBeenCalledWith("walkthrough.listSize.me", size);
    expect(screen.getByTestId("documents").getAttribute("data-columns")).toBe(size === "tiles" ? "2" : "1");
  }
  await act(async () => fireEvent.click(screen.getByText("Copy links")));
  expect(mocks.copy.mock.calls[0][0]).toContain(first.id);
  expect(mocks.copy.mock.calls[0][0]).not.toContain(second.id);
});

it("opens each web settings section, retries browser failure and reports offline sync", async () => {
  const session = { user: { id: "me", email: "person@example.com" } } as Session;
  const close = vi.fn();
  render(createElement(SettingsTab, { session, onClose: close }));
  expect(screen.getByText(session.user.email!)).toBeTruthy();
  mocks.open.mockRejectedValueOnce(new Error("offline"));
  fireEvent.click(screen.getByText("Profile and signed-in devices"));
  await screen.findByText(/Could not open the browser/);
  for (const { label, tab } of webSettings) {
    await act(async () => fireEvent.click(screen.getByText(label)));
    expect(new URL(mocks.open.mock.calls.at(-1)![0]).search).toBe(`?section=settings&tab=${tab}`);
    expect(screen.queryByText(/Could not open the browser/)).toBeNull();
  }
  fireEvent.click(screen.getByText("Sync now"));
  await screen.findByText(/Offline. Changes stay on this device/);
  fireEvent.click(screen.getByLabelText("Back to Home"));
  expect(close).toHaveBeenCalledOnce();
});

it("keeps account deletion disabled for the wrong email and clears confirmation after cancellation", () => {
  const session = { user: { id: "me", email: "person@example.com" } } as Session;
  render(createElement(SettingsTab, { session, onClose: vi.fn() }));
  const open = () => fireEvent.click(screen.getByText("Delete account"));
  open();
  const confirm = () => within(screen.getByRole("dialog")).getByRole<HTMLButtonElement>("button", { name: "Delete account" });
  const field = () => screen.getByLabelText<HTMLInputElement>("Type your email to confirm");
  fireEvent.change(field(), { target: { value: "another@example.com" } });
  expect(confirm().disabled).toBe(true);
  fireEvent.change(field(), { target: { value: " Person@example.com " } });
  expect(confirm().disabled).toBe(false);
  fireEvent.click(screen.getByText("Cancel"));
  open();
  expect(field().value).toBe("");
  expect(confirm().disabled).toBe(true);
});

it("keeps phone tiles distinct from a tablet list and restores the right layout after account switch", async () => {
  const pref = new Map([["walkthrough.listSize.me", "tiles"], ["walkthrough.homeLayout.me", "grid"]]);
  mocks.getItem.mockImplementation(async (key: string) => pref.get(key) ?? null);
  mocks.setItem.mockImplementation(async (key: string, value: string) => { pref.set(key, value); });
  const dashboard = (id: string) => createElement(DashboardScreen, {
    ...props, session: { user: { id } } as Session, key: id, onOpenWalkthrough: vi.fn(),
  });
  const { rerender } = render(dashboard("me"));
  const columns = () => screen.getByTestId("documents").getAttribute("data-columns");
  await screen.findByText(first.name);
  expect(columns()).toBe("2");
  mocks.width = 768;
  rerender(dashboard("me"));
  expect(columns()).toBe("3");
  fireEvent.click(screen.getByText("Last edited"));
  fireEvent.click(screen.getByText("Compact list"));
  expect(columns()).toBe("1");
  expect(pref.get("walkthrough.homeLayout.me")).toBe("compact");
  mocks.width = 390;
  rerender(dashboard("me"));
  expect(columns()).toBe("2");
  rerender(dashboard("other"));
  await screen.findByText(first.name);
  expect(columns()).toBe("1");
});

it("does not share an old account's links if the account changes while checking sync", async () => {
  const pending = Promise.withResolvers<{ localOnly: boolean; unsent: number }>();
  mocks.state.mockReturnValueOnce(pending.promise);
  const { unmount } = render(createElement(DashboardScreen, { ...props, session: { user: { id: "me" } } as Session, onOpenWalkthrough: vi.fn() }));
  await screen.findByText(first.name);
  fireEvent.click(screen.getByLabelText("Select"));
  fireEvent.click(screen.getByText(first.name));
  fireEvent.click(screen.getByText("Copy links"));
  unmount();
  await act(async () => pending.resolve({ localOnly: false, unsent: 0 }));
  expect(mocks.copy).not.toHaveBeenCalled();
});

it.each([[320, 1], [390, 1.5]])("keeps sort and import available at width %i with font scale %f", async (width, scale) => {
  mocks.width = width;
  mocks.fontScale = scale;
  render(createElement(DashboardScreen, { ...props, session: { user: { id: "me" } } as Session, onOpenWalkthrough: vi.fn() }));
  await screen.findByText(first.name);
  fireEvent.click(screen.getByLabelText("Sort documents"));
  fireEvent.click(screen.getByText("Compact list"));
  fireEvent.click(screen.getByLabelText("New / Import"));
  expect(screen.getByText("File from this device")).toBeTruthy();
});

it("exports only selected documents and blocks archiving a mixed-owner selection", async () => {
  mocks.list.mockResolvedValue([{ ...first, owner_id: "me" }, { ...second, owner_id: "another" }]);
  render(createElement(DashboardScreen, { ...props, session: { user: { id: "me" } } as Session, onOpenWalkthrough: vi.fn() }));
  await screen.findByText(first.name);
  fireEvent.click(screen.getByLabelText("Select"));
  fireEvent.click(screen.getByText(first.name));
  await act(async () => fireEvent.click(screen.getByText("Export selected")));
  expect(mocks.share.mock.calls[0][0].message).toContain(first.name);
  expect(mocks.share.mock.calls[0][0].message).not.toContain(second.name);
  fireEvent.click(screen.getByText(second.name));
  expect(screen.queryByText("Archive selected")).toBeNull();
  expect(mocks.archive).not.toHaveBeenCalled();
});

it("confirms bulk archive and leaves unsynced selections in place", async () => {
  const mine = { ...first, owner_id: "me" };
  mocks.list.mockResolvedValue([mine, { ...second, owner_id: "me" }]);
  mocks.readyForActions.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
  mocks.archive.mockResolvedValueOnce("2026-12-10");
  render(createElement(DashboardScreen, { ...props, session: { user: { id: "me" } } as Session, onOpenWalkthrough: vi.fn() }));
  await screen.findByText(first.name);
  fireEvent.click(screen.getByLabelText("Select"));
  fireEvent.click(screen.getByText("Select all"));
  fireEvent.click(screen.getByText("Archive selected"));
  expect(mocks.archive).not.toHaveBeenCalled();
  expect(mocks.alert.mock.calls[0][0]).toBe("Archive 2 documents?");
  await act(async () => {
    mocks.alert.mock.calls[0][2][1].onPress();
    await vi.waitFor(() => expect(mocks.alert).toHaveBeenCalledTimes(2));
  });
  expect(mocks.archive).toHaveBeenCalledExactlyOnceWith("me", mine, true);
  expect(screen.queryByText(first.name)).toBeNull();
  expect(screen.getByText(second.name)).toBeTruthy();
  expect(mocks.alert.mock.calls[1][1]).toMatch(/Archived 1 of 2/);
});
