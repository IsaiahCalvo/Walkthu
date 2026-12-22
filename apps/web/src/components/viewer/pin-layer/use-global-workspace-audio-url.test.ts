// @vitest-environment jsdom

import { act, renderHook, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";

const read = vi.hoisted(() => vi.fn());
vi.mock("@/app/actions/audio-actions", () => ({ getSignedReadUrlForRecordingAction: read }));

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
