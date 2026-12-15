// @vitest-environment jsdom
import { createElement as h, type ReactNode } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { RecordingPanel } from "./RecordingPanel";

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
vi.mock("@/storage/localDatabase", () => ({ database: async () => ({ getAllAsync: async () => [] }) }));
vi.mock("expo-audio", () => ({ useAudioPlayer: mock.play, useAudioPlayerStatus: () => ({ isLoaded: true }) }));
vi.mock("@/lib/supabase", () => ({
  supabase: { auth: { getSession: mock.session } },
  createMobileSupabaseReplayClient: () => ({
    from: (table: string) => ({ select: () => ({
      eq: mock.eq.mockReturnThis(), is: mock.is.mockReturnThis(), not() { return this; },
      order: () => table === "audio_recordings" ? mock.rows() : mock.item(),
    }) }),
    storage: { from: () => ({ createSignedUrl: mock.sign }) },
  }),
}));
beforeEach(() => {
  vi.clearAllMocks();
  mock.session.mockResolvedValue({ data: { session: { user: { id: "me" }, access_token: "test" } } });
  mock.rows.mockResolvedValue({ data: [{ id: "a", storage_path: "a.m4a", started_at: "2026-01-01" }] });
  mock.sign.mockResolvedValue({ data: { signedUrl: "signed-audio" } });
});
afterEach(cleanup);

it("loads a signed recording only on request and releases playback on close", async () => {
  render(h(RecordingPanel, { walk: "w", owner: "me", summary: false }));
  const open = await screen.findByText("Open recording");
  expect(mock.sign).not.toHaveBeenCalled();
  fireEvent.click(open);
  await screen.findByText("Play");
  expect(mock.play).toHaveBeenCalledWith("signed-audio");
  fireEvent.click(screen.getByText("Close recording"));
  expect(screen.queryByText("Play")).toBeNull();
});

it("shows the saved meeting text ahead of the original generated summary", async () => {
  mock.item.mockResolvedValue({ data: [{ recording_id: "a", summary: "Original", document_json: {
    content: [{ type: "paragraph", content: [{ text: "Revised" }] }],
  } }] });
  render(h(RecordingPanel, { walk: "w", owner: "me", summary: true }));
  await screen.findByText("Revised");
  expect(mock.eq).toHaveBeenCalledWith("walkthrough_id", "w");
  expect(mock.sign).not.toHaveBeenCalled();
});

it("does not load stale account data after switching", async () => {
  render(h(RecordingPanel, { walk: "w", owner: "other", summary: true }));
  await waitFor(() => expect(screen.getByText(/Couldn’t refresh/)).toBeTruthy());
  expect(mock.rows).not.toHaveBeenCalled();
});
