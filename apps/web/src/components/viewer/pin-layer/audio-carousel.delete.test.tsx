// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { MediaRecord } from "@/lib/walkthroughs";

const deleteAudioAction = vi.fn();
vi.mock("@/app/actions/media-actions", () => ({
  deleteAudioAction: (...args: unknown[]) => deleteAudioAction(...args),
}));
const recordMediaDelete = vi.fn();
vi.mock("./use-media-history", () => ({ useRecordMediaDelete: () => recordMediaDelete }));
vi.mock("../viewer-mode", () => ({ useIsReadonly: () => false }));

import { AudioCarousel } from "./audio-carousel";

const clip = (id: string): MediaRecord => ({
  id,
  kind: "audio",
  node_id: "node-1",
  captured_at_ms: 1,
  storage_path: "",
  signedUrl: `/signed/${id}`,
});
const justAdded = {
  id: "local-1",
  fileName: "new.wav",
  url: "blob:new",
  status: "uploaded" as const,
  mediaId: "new",
};
const press = () => {
  fireEvent.click(screen.getByRole("button", { name: "Remove audio" }));
  fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
};

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

it("deletes a clip that was only just added", async () => {
  deleteAudioAction.mockResolvedValue({ ok: true });
  const onDeleted = vi.fn();
  const dropPreview = vi.fn();
  const { rerender } = render(<AudioCarousel items={[clip("old")]} />);
  rerender(
    <AudioCarousel
      items={[clip("old"), clip("new")]}
      pendingAudio={justAdded}
      onDeleted={onDeleted}
      onPendingAudioUnavailable={dropPreview}
    />,
  );
  press();
  expect(screen.getByText("1 / 1")).toBeInTheDocument();
  await waitFor(() => expect(onDeleted).toHaveBeenCalledWith("new"));
  expect(deleteAudioAction).toHaveBeenCalledWith({ audioId: "new" });
  expect(dropPreview).toHaveBeenCalled();
  expect(recordMediaDelete).toHaveBeenCalled();
});

it("offers no delete while the clip is still being saved", () => {
  render(
    <AudioCarousel items={[]} pendingAudio={{ ...justAdded, status: "uploading", mediaId: undefined }} />,
  );
  expect(screen.queryByRole("button", { name: "Remove audio" })).toBeNull();
});

it("brings the clip back, and says so, when the delete fails", async () => {
  deleteAudioAction.mockResolvedValue({ ok: false, reason: "x" });
  const onDeleted = vi.fn();
  render(<AudioCarousel items={[clip("old"), clip("new")]} onDeleted={onDeleted} />);
  press();
  expect(await screen.findByRole("alert")).toHaveTextContent("Couldn’t delete the audio");
  expect(screen.getByText("2 / 2")).toBeInTheDocument();
  expect(onDeleted).not.toHaveBeenCalled();
});
