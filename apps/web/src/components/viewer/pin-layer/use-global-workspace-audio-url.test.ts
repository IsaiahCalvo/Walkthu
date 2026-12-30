// @vitest-environment jsdom

import { act, renderHook, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";

const read = vi.hoisted(() => vi.fn());
vi.mock("@/app/actions/audio-actions", () => ({ getSignedReadUrlForRecordingAction: read }));

import { announcePendingRecordingUploaded } from "@/lib/pending-recording-events";
import { useGlobalWorkspaceAudioUrl } from "./use-global-workspace-audio-url";

it("drops the last recording's audio while the next one's link loads", async () => {
  let answerB: (value: unknown) => void = () => {};
  read.mockImplementation(({ recordingId }: { recordingId: string }) =>
    recordingId === "a"
      ? Promise.resolve({ ok: true, signedReadUrl: "https://files/a" })
      : new Promise((resolve) => { answerB = resolve; }),
  );
  const { result, rerender } = renderHook(({ id }) => useGlobalWorkspaceAudioUrl(id), {
    initialProps: { id: "a" },
  });
  await waitFor(() => expect(result.current.audioUrl).toBe("https://files/a"));

  rerender({ id: "b" });
  expect(result.current.audioUrl).toBeNull();
  await act(async () => answerB({ ok: true, signedReadUrl: "https://files/b" }));
  expect(result.current.audioUrl).toBe("https://files/b");
});

it("loads the audio once a take kept on this device has uploaded", async () => {
  read.mockReset();
  read.mockResolvedValue({ ok: false, reason: "Recording has no audio file yet." });
  const { result } = renderHook(() => useGlobalWorkspaceAudioUrl("a"));
  await waitFor(() => expect(result.current.audioError).toBe("Recording has no audio file yet."));

  read.mockResolvedValue({ ok: true, signedReadUrl: "https://files/a" });
  await act(async () => announcePendingRecordingUploaded("other"));
  expect(read).toHaveBeenCalledTimes(1);
  await act(async () => announcePendingRecordingUploaded("a"));
  expect(result.current).toEqual({ audioUrl: "https://files/a", audioError: null });
});

it("keeps a young link when the Audio panel opens again, so the sound plays on", async () => {
  read.mockReset();
  read.mockResolvedValueOnce({ ok: true, signedReadUrl: "https://files/a?1" });
  read.mockResolvedValueOnce({ ok: true, signedReadUrl: "https://files/a?2" });
  const now = vi.spyOn(Date, "now").mockReturnValue(1_000_000);
  const { result, rerender } = renderHook(({ open }) => useGlobalWorkspaceAudioUrl("a", open), {
    initialProps: { open: true },
  });
  await waitFor(() => expect(result.current.audioUrl).toBe("https://files/a?1"));
  rerender({ open: false });
  rerender({ open: true });
  expect(read).toHaveBeenCalledTimes(1);
  expect(result.current.audioUrl).toBe("https://files/a?1");

  // Later the link is near its end: a new one is asked for.
  now.mockReturnValue(1_000_000 + 6 * 60_000);
  rerender({ open: false });
  rerender({ open: true });
  await waitFor(() => expect(result.current.audioUrl).toBe("https://files/a?2"));
  now.mockRestore();
});
