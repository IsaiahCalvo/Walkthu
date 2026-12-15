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
  session: vi.fn(), rows: vi.fn(), item: vi.fn(), sign: vi.fn(), eq: vi.fn(), is: vi.fn(), play: vi.fn(),
}));
function block({ children }: { children: ReactNode }) { return h("div", {}, children); }
vi.mock("react-native", () => ({ Text: block, View: block }));
vi.mock("@/appearance", () => ({ useTheme: () => ({ colors: {} }) }));
vi.mock("@/components/ui", () => ({
  SectionLabel: block,
  Button: ({ onPress, label }: { onPress: () => void; label: string }) => h("button", { onClick: onPress }, label),
}));
vi.mock("./MediaStrip", () => ({
  MediaStrip: ({ media }: { media: LocalMediaAsset[] }) => block({ children: media.map(item => item.id).join(",") }),
}));
vi.mock("expo-video", () => ({
  useVideoPlayer: mock.play, VideoView: () => h("video", { title: "Clip" }),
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
  mock.session.mockResolvedValue({ data: { session: { user: { id: "me" }, access_token: "token" } } });
  mock.rows.mockResolvedValue({ data: ["local", "cloud"].map(id => ({ id, created_at: "2026-12-01T00:00:00Z" })) });
  mock.item.mockResolvedValue({ data: { storage_path: "clip.mp4" } });
  mock.sign.mockResolvedValue({ data: { signedUrl: "https://media.example/clip" } });
  mock.play.mockReturnValue({ status: "readyToPlay", addListener: () => ({ remove() {} }) });
});
afterEach(cleanup);

it("keeps local media, deduplicates uploads and signs only after a tap", async () => {
  render(h(HubMedia, props));
  expect(screen.getByText("local")).toBeTruthy();
  const open = await screen.findByText("Open video");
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
  fireEvent.click(screen.getByText("Close video"));
  expect(screen.queryByTitle("Clip")).toBeNull();
});

it("leaves local clips accessible offline and retries listing", async () => {
  mock.rows.mockRejectedValueOnce(Error("offline"));
  render(h(HubMedia, props));
  const retry = await screen.findByText(/load web videos/);
  expect(screen.getByText("local")).toBeTruthy();
  fireEvent.click(retry);
  await screen.findByText("Open video");
  expect(mock.sign).not.toHaveBeenCalled();
});

it("checks the account again on open, and never signs a removed video", async () => {
  render(h(HubMedia, props));
  const open = await screen.findByText("Open video");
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
  fireEvent.click(await screen.findByText("Open video"));
  await screen.findByTitle("Clip");
  view.rerender(h(HubMedia, { ...props, owner: "other", media: [] }));
  expect(screen.queryByTitle("Clip")).toBeNull();
  await screen.findByText(/load web videos/);
  expect(mock.sign).toHaveBeenCalledTimes(1);
});
