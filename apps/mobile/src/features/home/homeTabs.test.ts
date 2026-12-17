// @vitest-environment jsdom
import { createElement, act, type ReactNode } from "react";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Session } from "@supabase/supabase-js";
import { SettingsTab } from "./SettingsTab";
import { webSettings } from "./settingsLinks";
import { ProjectsTab } from "./ProjectsTab";
import { TemplatesTab } from "./TemplatesTab";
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
