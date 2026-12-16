// @vitest-environment jsdom
import { createElement as h, type ReactNode } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { RecordingPanel, recordingLabel } from "./RecordingPanel";

vi.mock("react", async () => {
  const { createRequire } = await import("node:module");
  return createRequire(createRequire(import.meta.url).resolve("react-dom/package.json"))("react");
});
const mock = vi.hoisted(() => ({
  status: vi.fn(), seek: vi.fn(), rate: vi.fn(), start: vi.fn(), pause: vi.fn(), copy: vi.fn(), transcript: vi.fn(), cues: vi.fn(),
  actions: vi.fn(), session: vi.fn(), rows: vi.fn(), item: vi.fn(), sign: vi.fn(), eq: vi.fn(), is: vi.fn(), play: vi.fn(),
}));
function block({ children }: { children: ReactNode }) { return h("div", {}, children); }
vi.mock("react-native", () => ({ Text: block, View: block,
  Pressable: ({ children, onPress, accessibilityLabel }: { children: ReactNode; onPress: () => void; accessibilityLabel: string }) =>
    h("button", { onClick: onPress, "aria-label": accessibilityLabel }, children),
}));
vi.mock("expo-clipboard", () => ({ setStringAsync: mock.copy }));
vi.mock("@/appearance", () => ({ useTheme: () => ({ colors: {} }), makeStyles: () => () => ({}) }));
vi.mock("@/components/ui", () => ({
  SectionLabel: block,
  Button: ({ onPress, label }: { onPress: () => void; label: string }) => h("button", { onClick: onPress }, label),
}));
vi.mock("@/storage/localDatabase", () => ({ database: async () => ({ getAllAsync: async () => [] }) }));
vi.mock("expo-audio", () => ({ useAudioPlayer: mock.play, useAudioPlayerStatus: mock.status }));
vi.mock("@/lib/supabase", () => ({
  supabase: { auth: { getSession: mock.session } },
  createMobileSupabaseReplayClient: () => ({
    from: (table: string) => ({ select: (fields: string) => ({
      eq: mock.eq.mockReturnThis(), is: (table === "transcripts" && fields === "id,recording_id") ?
        () => Promise.resolve({ data: [{ id: "associated", recording_id: "a" }, { id: "unrelated", recording_id: "b" }] }) :
        mock.is.mockReturnThis(), not() { return this; },
      order: () => table === "action_items" ? mock.actions() : table === "audio_recordings" ? mock.rows() : table === "transcripts"
        ? { limit: () => ({ maybeSingle: mock.transcript }) } : table === "transcript_cues" ? { range: mock.cues } : mock.item(),
    }) }),
    storage: { from: () => ({ createSignedUrl: mock.sign }) },
  }),
}));
beforeEach(() => {
  vi.clearAllMocks();
  mock.status.mockReturnValue({ currentTime: 8, duration: 60, playing: false, isLoaded: true });
  mock.play.mockReturnValue({ seekTo: mock.seek, setPlaybackRate: mock.rate, play: mock.start, pause: mock.pause });
  mock.seek.mockResolvedValue(undefined);
  mock.session.mockResolvedValue({ data: { session: { user: { id: "me" }, access_token: "test" } } });
  mock.actions.mockResolvedValue({ data: [] });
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

it("seeks within bounds, changes speed and plays only after rewinding at the end", async () => {
  const view = render(h(RecordingPanel, { walk: "w", owner: "me", summary: false }));
  fireEvent.click(await screen.findByText("Open recording"));
  await screen.findByText("0:08 / 1:00");
  fireEvent.click(screen.getByText("−15 s"));
  fireEvent.click(screen.getByText("+15 s"));
  expect(mock.seek.mock.calls).toEqual([[0], [23]]);
  fireEvent.click(screen.getByText("1.5×"));
  expect(mock.rate).toHaveBeenCalledWith(1.5);
  mock.status.mockReturnValue({ isLoaded: true, currentTime: 60, duration: 60, playing: false });
  view.rerender(h(RecordingPanel, { walk: "w", owner: "me", summary: false }));
  fireEvent.click(screen.getByText("+15 s"));
  expect(mock.seek).toHaveBeenLastCalledWith(60);
  let resolve!: () => void;
  mock.seek.mockReturnValueOnce(new Promise<void>(r => { resolve = r; }));
  fireEvent.click(screen.getByText("Play"));
  expect(mock.seek).toHaveBeenLastCalledWith(0);
  expect(mock.start).not.toHaveBeenCalled();
  resolve();
  await waitFor(() => expect(mock.start).toHaveBeenCalledOnce());
});

it("fetches timed lines on demand and seeks to a cleaned or raw line", async () => {
  mock.transcript.mockResolvedValue({ data: { id: "transcript" } });
  mock.cues.mockResolvedValue({ data: [{ cue_index: 0, start_ms: 15500, end_ms: 20100, text: "Inspect gate" }] });
  render(h(RecordingPanel, { walk: "w", owner: "me", summary: false }));
  fireEvent.click(await screen.findByText("Open recording"));
  fireEvent.click(await screen.findByText("Show transcript"));
  fireEvent.click(await screen.findByText("Inspect gate"));
  expect(mock.seek).toHaveBeenCalledWith(15.5);
  expect(mock.eq).toHaveBeenCalledWith("kind", "cleaned");
  expect(mock.eq).toHaveBeenCalledWith("recording_id", "a");
  expect(mock.eq).toHaveBeenCalledWith("transcript_id", "transcript");
  fireEvent.click(screen.getByText("Raw"));
  await waitFor(() => expect(mock.eq).toHaveBeenCalledWith("kind", "raw"));
  fireEvent.click(screen.getByText("Hide transcript"));
  expect(screen.queryByText("Inspect gate")).toBeNull();
});

it("copies structured meeting notes without losing legacy next steps", async () => {
  mock.item.mockResolvedValue({ data: [{ recording_id: "a", summary: "Reviewed", talking_points: ["Budget"], next_steps: ["Quote"] }] });
  mock.copy.mockResolvedValue(true);
  render(h(RecordingPanel, { walk: "w", owner: "me", summary: true }));
  fireEvent.click(await screen.findByText("Copy summary"));
  await screen.findByText("Copied");
  expect(mock.copy).toHaveBeenCalledWith("Key Outcomes\nReviewed\n\nDiscussion Notes\n• Budget\n\nNext Steps\n• Quote");
});

it("drops active playback on an account switch before refreshing rows", async () => {
  const view = render(h(RecordingPanel, { walk: "w", owner: "me", summary: false }));
  fireEvent.click(await screen.findByText("Open recording"));
  await screen.findByText("Play");
  view.rerender(h(RecordingPanel, { walk: "w", owner: "other", summary: false }));
  expect(screen.queryByText("Play")).toBeNull();
  await screen.findByText(/Couldn’t refresh/);
  expect(mock.sign).toHaveBeenCalledTimes(1);
});

it("limits action items in copied legacy notes to the recording's transcripts", async () => {
  mock.item.mockResolvedValue({ data: [{ recording_id: "a", summary: "Plan review" }] });
  mock.actions.mockResolvedValue({ data: [
    { transcript_id: "associated", title: "Check ceiling" },
    { transcript_id: "unrelated", title: "Other meeting" },
  ] });
  render(h(RecordingPanel, { walk: "w", owner: "me", summary: true }));
  fireEvent.click(await screen.findByText("Copy summary"));
  expect(mock.copy).toHaveBeenCalledWith("Key Outcomes\nPlan review\n\nAction Items\n• Check ceiling");
});

it("labels a take with its date, time and length, without clock seconds", () => {
  const label = recordingLabel("2026-12-16T15:04:05Z", 751_000);
  expect(label).toMatch(/ · 12:31$/);
  expect(label).not.toMatch(/:05/);
  expect(recordingLabel("2026-12-16T15:04:05Z", 3_725_000)).toMatch(/ · 1:02:05$/);
  expect(recordingLabel("2026-12-16T15:04:05Z")).not.toContain("·");
});
