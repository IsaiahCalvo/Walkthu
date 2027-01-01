// @vitest-environment jsdom
import { createElement, act, type ReactNode } from "react";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Session } from "@supabase/supabase-js";
import { ProjectsTab } from "./ProjectsTab";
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
  auth: { signInWithOAuth: mocks.OAuth, exchangeCodeForSession: mocks.exchange,
    onAuthStateChange: () => ({ data: { subscription: { unsubscribe: vi.fn() } } }) },
} }));
vi.mock("@/features/auth/passkey", () => ({ passkeysAreOnHere: async () => false }));
vi.mock("@/features/auth/HumanCheck", () => ({ useHumanCheck: () => [null, vi.fn()] }));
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

it.each(["error", "reject", "missing"])("re-enables providers after a browser sign-in failure (%s)", async (failure) => {
  mocks.OAuth.mockResolvedValue({ data: { url: "https://example.invalid" } });
  if (failure === "reject") mocks.session.mockRejectedValueOnce(new Error("offline"));
  else mocks.session.mockResolvedValueOnce({ type: "success", url: "walkthrough://auth-callback?" + (failure === "error" ? "error=denied" : "") });
  render(createElement(AuthScreen));
  const button = screen.getByRole<HTMLButtonElement>("button", { name: "Continue with Google" });
  fireEvent.click(button);
  // The failure shows in the card's error box (SH-15), never a system alert.
  await screen.findByText(/denied|did not return a code|Could not open or complete sign-in/);
  expect(mocks.alert).not.toHaveBeenCalled();
  await vi.waitFor(() => expect(button.disabled).toBe(false));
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
