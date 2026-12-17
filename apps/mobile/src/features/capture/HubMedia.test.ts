// @vitest-environment jsdom
import { createElement as h, type ReactNode } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { HubMedia } from "./HubMedia";
import type { LocalMediaAsset } from "@/storage/localDatabase";

vi.mock("react", async () => {
  const { createRequire } = await import("node:module");
  return createRequire(createRequire(import.meta.url).resolve("react-dom/package.json"))("react");
});
const mock = vi.hoisted(() => ({
  local: vi.fn(), release: vi.fn(), pause: vi.fn(),
  session: vi.fn(), rows: vi.fn(), item: vi.fn(), sign: vi.fn(), eq: vi.fn(), is: vi.fn(), play: vi.fn(),
}));
function block({ children }: { children: ReactNode }) { return h("div", {}, children); }
vi.mock("react-native", () => ({
  Text: block, View: block, ScrollView: block, StyleSheet: { absoluteFill: {} }, PanResponder: { create: () => ({ panHandlers: {} }) },
  Image: ({ source }: { source: { uri: string } }) => h("img", { alt: source.uri }),
  Modal: ({ visible, children }: { visible: boolean; children: ReactNode }) => visible ? h("div", {}, children) : null,
  Pressable: ({ accessibilityLabel, onPress, disabled, children }: {
    accessibilityLabel: string; onPress: () => void; disabled?: boolean; children: ReactNode | (() => ReactNode);
  }) => h("button", { "aria-label": accessibilityLabel, disabled, onClick: onPress },
    typeof children === "function" ? null : children),
}));
vi.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0 }) }));
vi.mock("expo-status-bar", () => ({ StatusBar: () => null }));
vi.mock("@/components/SurveyIcon", () => ({ SurveyIcon: () => null }));
vi.mock("@/components/toastStore", () => ({ toast: { error: vi.fn() } }));
vi.mock("@/components/ModalHosts", () => ({ ModalHosts: () => null, modalBack: (close: () => void) => close }));
vi.mock("lucide-react-native", () => ({ ImageOff: () => null, Play: () => null, X: () => null }));
vi.mock("@/theme", () => ({}));
vi.mock("@/appearance", () => ({ useTheme: () => ({ colors: {} }), makeStyles: () => () => ({}) }));
vi.mock("@/components/ui", () => ({
  Button: ({ onPress, label }: { onPress: () => void; label: string }) => h("button", { onClick: onPress }, label),
}));
vi.mock("expo-video", () => ({
  createVideoPlayer: mock.local, useVideoPlayer: mock.play, VideoView: () => h("video", { title: "Clip" }),
}));
vi.mock("@/lib/supabase", () => ({
  supabase: { auth: { getSession: mock.session } },
  createMobileSupabaseReplayClient: () => ({
    from: () => ({ select: () => ({
      eq: mock.eq.mockReturnThis(), is: mock.is.mockReturnThis(), order() { return this; },
      range: mock.rows, single: mock.item,
    }) }),
    storage: { from: () => ({ createSignedUrl: mock.sign }) },
  }),
}));

const local: LocalMediaAsset = { id: "local", walkthrough_id: "walk", node_id: null, kind: "video",
  local_path: "file:///movie", captured_at_ms: 0, synced: 1, deleted_at: null };
const props = { owner: "me", walk: "walk", media: [local] };

beforeEach(() => {
  vi.clearAllMocks();
  mock.local.mockReturnValue({ pause: mock.pause, release: mock.release });
  mock.session.mockResolvedValue({ data: { session: { user: { id: "me" }, access_token: "token" } } });
  mock.rows.mockResolvedValue({ data: ["local", "cloud"].map(id => ({ id, created_at: "2026-12-01T00:00:00Z" })) });
  mock.item.mockResolvedValue({ data: { storage_path: "clip.mp4" } });
  mock.sign.mockResolvedValue({ data: { signedUrl: "https://media.example/clip" } });
  mock.play.mockReturnValue({ status: "readyToPlay", addListener: () => ({ remove() {} }) });
});
afterEach(cleanup);

it("keeps local media, deduplicates uploads and signs only after a tap", async () => {
  render(h(HubMedia, props));
  expect(screen.getByRole("button", { name: /Video 1 of/ })).toBeTruthy();
  const open = await screen.findByRole("button", { name: "Web video 2 of 2" });
  expect(mock.eq).toHaveBeenCalledWith("walkthrough_id", "walk");
  expect(mock.eq).toHaveBeenCalledWith("kind", "video");
  expect(mock.is).toHaveBeenCalledWith("deleted_at", null);
  expect(mock.sign).not.toHaveBeenCalled();
  expect(mock.play).not.toHaveBeenCalled();
  fireEvent.click(open);
  await screen.findByTitle("Clip");
  expect(mock.eq).toHaveBeenCalledWith("id", "cloud");
  expect(mock.sign).toHaveBeenCalledWith("clip.mp4", 3600);
  expect(mock.play).toHaveBeenCalledWith("https://media.example/clip");
  fireEvent.click(screen.getByRole("button", { name: "Close viewer" }));
  expect(screen.queryByTitle("Clip")).toBeNull();
});

it("leaves local clips accessible offline and retries listing", async () => {
  mock.rows.mockRejectedValueOnce(Error("offline"));
  render(h(HubMedia, props));
  const retry = await screen.findByText(/load web videos/);
  expect(screen.getByRole("button", { name: /Video 1 of/ })).toBeTruthy();
  fireEvent.click(retry);
  await screen.findByRole("button", { name: "Web video 2 of 2" });
  expect(mock.sign).not.toHaveBeenCalled();
});

it("checks the account again on open, and never signs a removed video", async () => {
  render(h(HubMedia, props));
  const open = await screen.findByRole("button", { name: "Web video 2 of 2" });
  mock.session.mockResolvedValueOnce({ data: { session: { user: { id: "other" } } } });
  fireEvent.click(open);
  const retry = await screen.findByText(/open video · Retry/);
  expect(mock.item).not.toHaveBeenCalled();
  mock.item.mockResolvedValueOnce({ data: null, error: Error("deleted") });
  fireEvent.click(retry);
  await waitFor(() => expect(mock.item).toHaveBeenCalledTimes(1));
  expect(mock.sign).not.toHaveBeenCalled();
});

it("removes playback on account changes", async () => {
  const view = render(h(HubMedia, props));
  fireEvent.click(await screen.findByRole("button", { name: "Web video 2 of 2" }));
  await screen.findByTitle("Clip");
  view.rerender(h(HubMedia, { ...props, owner: "other", media: [] }));
  expect(screen.queryByTitle("Clip")).toBeNull();
  await screen.findByText(/load web videos/);
  expect(mock.sign).toHaveBeenCalledTimes(1);
});

it("separates node and walkthrough uploads and stops a playing clip on scope change", async () => {
  mock.rows.mockResolvedValue({ data: [{ id: "nested", created_at: "2026-12-01", node_id: "pin" }] });
  render(h(HubMedia, { ...props, media: [local, { ...local, id: "child", node_id: "pin", synced: 0 }] }));
  expect(screen.getByRole("button", { name: /Video 1 of/ })).toBeTruthy();
  expect(screen.queryByText("1 waiting to sync")).toBeNull();
  mock.item.mockResolvedValue({ data: { storage_path: "clip.mp4", node_id: "pin" } });
  fireEvent.click(screen.getByText("Nodes"));
  fireEvent.click(await screen.findByRole("button", { name: "Web video 2 of 2" }));
  await screen.findByTitle("Clip");
  expect(screen.getByRole("button", { name: "Video 1 of 2" })).toBeTruthy();
  expect(screen.getByText("1 waiting to sync")).toBeTruthy();
  fireEvent.click(screen.getByText("Walkthrough"));
  expect(screen.queryByTitle("Clip")).toBeNull();
  expect(screen.queryByRole("button", { name: /Web video/ })).toBeNull();
});

it("uses capture order for one local and remote viewer and clears the prior player", async () => {
  mock.rows.mockResolvedValue({ data: [
    { id: "older", captured_at_ms: 5, created_at: "2026-01-10" },
    { id: "newer", captured_at_ms: 25, created_at: "2026-01-01" },
  ] });
  render(h(HubMedia, { ...props, media: [{ ...local, captured_at_ms: 15 }] }));
  fireEvent.click(await screen.findByRole("button", { name: "Web video 1 of 3" }));
  await screen.findByTitle("Clip");
  expect(mock.eq).toHaveBeenCalledWith("id", "older");
  fireEvent.click(screen.getByRole("button", { name: "Next media" }));
  expect(mock.local).toHaveBeenCalledWith("file:///movie");
  fireEvent.click(screen.getByRole("button", { name: "Next media" }));
  expect(mock.release).toHaveBeenCalledOnce();
  await screen.findByTitle("Clip");
  expect(mock.eq).toHaveBeenCalledWith("id", "newer");
  // Survey's viewer wraps: Next from the last item goes to the first.
  fireEvent.click(screen.getByRole("button", { name: "Previous media" }));
  expect(mock.local).toHaveBeenCalledTimes(2);
  fireEvent.click(screen.getByRole("button", { name: "Next media" }));
  fireEvent.click(screen.getByRole("button", { name: "Next media" }));
  await screen.findByTitle("Clip");
  expect(mock.eq).toHaveBeenLastCalledWith("id", "older");
});

it("discards late video URLs on a filter change and never reopens them on return", async () => {
  let resolve!: (item: { data: { signedUrl: string } }) => void;
  mock.sign.mockReturnValueOnce(new Promise(r => { resolve = r; }));
  render(h(HubMedia, props));
  fireEvent.click(await screen.findByRole("button", { name: "Web video 2 of 2" }));
  await waitFor(() => expect(mock.sign).toHaveBeenCalledOnce());
  fireEvent.click(screen.getByText("Nodes"));
  resolve({ data: { signedUrl: "expired" } });
  fireEvent.click(screen.getByText("Walkthrough"));
  await screen.findByRole("button", { name: "Web video 2 of 2" });
  expect(mock.play).not.toHaveBeenCalled();
  expect(screen.queryByRole("button", { name: "Close viewer" })).toBeNull();
});

it("rechecks a moved clip’s scope and retries native player errors with a fresh URL", async () => {
  mock.item.mockResolvedValueOnce({ data: { node_id: "moved", storage_path: "old" } });
  render(h(HubMedia, props));
  fireEvent.click(await screen.findByRole("button", { name: "Web video 2 of 2" }));
  const retry = await screen.findByText(/open video · Retry/);
  expect(mock.sign).not.toHaveBeenCalled();
  mock.play.mockReturnValue({ status: "error", addListener: () => ({ remove() {} }) });
  fireEvent.click(retry);
  const retryNative = await screen.findByText(/play video · Retry/);
  mock.play.mockReturnValue({ status: "readyToPlay", addListener: () => ({ remove() {} }) });
  mock.sign.mockResolvedValueOnce({ data: { signedUrl: "fresh" } });
  fireEvent.click(retryNative);
  await screen.findByTitle("Clip");
  expect(mock.play).toHaveBeenLastCalledWith("fresh");
  expect(mock.sign).toHaveBeenCalledTimes(2);
});

it("retries a failed local clip without leaving the carousel", async () => {
  const remove = vi.fn();
  mock.local.mockReturnValueOnce({ status: "error", pause: mock.pause, release: mock.release, addListener: () => ({ remove }) });
  render(h(HubMedia, props));
  fireEvent.click(await screen.findByRole("button", { name: "Video 1 of 2" }));
  fireEvent.click(await screen.findByRole("button", { name: "Retry video" }));
  await screen.findByTitle("Clip");
  expect(remove).toHaveBeenCalledOnce();
  expect(mock.local).toHaveBeenCalledTimes(2);
  expect(mock.sign).not.toHaveBeenCalled();
});

it("never revives deleted uploads while merging remote pages", async () => {
  mock.rows.mockResolvedValue({ data: [{ id: "local", captured_at_ms: 10 }, { id: "cloud", captured_at_ms: 25 },
    { id: "cloud", captured_at_ms: 25 }] });
  render(h(HubMedia, { ...props, media: [{ ...local, deleted_at: "2026-12-05" }] }));
  fireEvent.click(await screen.findByRole("button", { name: "Web video 1 of 1" }));
  await screen.findByTitle("Clip");
  expect(mock.eq).toHaveBeenCalledWith("id", "cloud");
  expect(screen.queryByRole("button", { name: "Next media" })).toBeNull();
});
