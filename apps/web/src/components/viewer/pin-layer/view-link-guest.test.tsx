// @vitest-environment jsdom
// KAL-1005: a guest on a view link who pressed Audio or Summary landed on the
// sign-in page: the panel asked for the deleted recordings, which needs an
// account. The Node card also offered guests Record, Upload and Remove.
import { cleanup, render, renderHook, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { ViewerModeProvider, type ViewerModeContextValue } from "../viewer-mode";
import { NodeTitleInput } from "./node-title-input";
import { DeferredTipTapEditor } from "./deferred-tiptap-editor";
import { NodeSuiteRow } from "./node-suite-row";
import { PopupIconRow } from "./popup-icon-row";
import { PopupAudioTabPanel, PopupMediaTabPanel } from "./popup-tab-panels";
import { useGlobalWorkspaceAudio } from "./use-global-workspace-audio";

const list = vi.hoisted(() => vi.fn(async () => ({ ok: true, recordings: [] })));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/app/actions/recording-deletion-actions", () => ({
  listDeletedWalkthroughRecordingsAction: list,
  restoreWalkthroughRecordingAction: vi.fn(),
}));

afterEach(() => {
  cleanup();
  list.mockClear();
});

const as = (value: ViewerModeContextValue) =>
  function Mode({ children }: { children: ReactNode }) {
    return <ViewerModeProvider value={value}>{children}</ViewerModeProvider>;
  };
const guest = as({ mode: "readonly" });

function openAudio(wrapper: ReturnType<typeof as>) {
  const base = {
    activeTab: "audio",
    walkthroughId: "walk-1",
    audioRecordings: [],
    transcripts: [],
    transcriptCues: [],
    transcriptInsights: [],
    actionItems: [],
  };
  renderHook(
    () => useGlobalWorkspaceAudio(base as unknown as Parameters<typeof useGlobalWorkspaceAudio>[0]),
    { wrapper },
  );
}

it("asks for the deleted recordings for people with an account only", () => {
  openAudio(guest);
  expect(list).not.toHaveBeenCalled();
  openAudio(as({ mode: "readonly", invite: true }));
  expect(list).toHaveBeenCalledTimes(1);
  openAudio(as({ mode: "edit" }));
  expect(list).toHaveBeenCalledTimes(2);
});

it("a guest's Node card has nothing that changes the walk", () => {
  const nothing = vi.fn();
  const audio = (
    <PopupAudioTabPanel
      activeRecording={null}
      audioCarouselRecording={undefined}
      audioError={null}
      audioFileInputRef={{ current: null }}
      audioRanges={[{ id: "r", recording_id: "rec", node_id: "n", start_ms: 0, end_ms: 9, duration_ms: 9 }]}
      audioRecording={false}
      audioUploading={false}
      clearPendingAudioPreview={nothing}
      hasAudio
      latestCompletedRecording={{ id: "rec" } as never}
      nodeAudio={[{ id: "a", kind: "audio", node_id: "n", signedUrl: "blob:a" } as never]}
      nodeId="n"
      onAudioDeleted={nothing}
      pendingAudioPreview={null}
      startRecording={nothing}
      stopRecording={nothing}
    />
  );
  const media = (
    <PopupMediaTabPanel
      fileInputRef={{ current: null }}
      nodeMedia={[]}
      onDismissMediaUpload={nothing}
      onGlobalMediaLinkPanel={nothing}
      onMediaDeleted={nothing}
      onOpenLightbox={nothing}
      onRetryMediaUpload={nothing}
      pendingMediaUploads={[]}
    />
  );
  const card = (
    <>
      {audio}
      {media}
      <NodeTitleInput aria-label="Tag" value="C-1" onValueChange={nothing} />
    </>
  );
  const edits = /^(Record|Upload|From this walk|Remove audio|Delete range)$/;

  const { unmount } = render(card, { wrapper: as({ mode: "edit" }) });
  expect(screen.getAllByRole("button", { name: edits })).toHaveLength(6);
  unmount();

  render(card, { wrapper: guest });
  expect(screen.queryAllByRole("button", { name: edits })).toHaveLength(0);
  expect(screen.getByRole("textbox", { name: "Tag" }).hasAttribute("readonly")).toBe(true);
});

it("a guest's Node card shows no empty box to fill, and says when there are no notes", () => {
  const nothing = vi.fn();
  const node = (location: string | null, building: string | null = null) => ({ id: `n-${location}-${building}`, location, building, wing: null, floorLabel: null });
  const card = (at: ReturnType<typeof node>) => (
    <>
      <NodeSuiteRow walkthroughId="w" node={at} />
      <DeferredTipTapEditor content='{"type":"doc","content":[{"type":"paragraph"}]}' placeholder="Type notes" density="compact" onChange={nothing} />
      <PopupIconRow onNotes={nothing} onAudio={nothing} onMedia={nothing} />
    </>
  );
  const first = render(card(node(null)), { wrapper: guest });
  expect(screen.queryByLabelText("Location")).toBeNull();
  expect(screen.queryByTestId("node-suite-row")).toBeNull();
  expect(screen.getByText("No notes yet")).toBeTruthy();
  expect(screen.queryByRole("button", { name: /^Add/ })).toBeNull();
  first.unmount();

  const placed = render(card(node("Lobby")), { wrapper: guest });
  expect((screen.getByLabelText("Location") as HTMLInputElement).value).toBe("Lobby");
  placed.unmount();

  const paged = render(card(node(null, "North")), { wrapper: guest });
  expect(screen.queryByLabelText("Location")).toBeNull();
  expect(screen.getByTestId("node-page-location").textContent).toContain("North");
  paged.unmount();

  render(card(node(null)), { wrapper: as({ mode: "edit" }) });
  expect(screen.getByLabelText("Location")).toBeTruthy();
  expect(screen.queryByText("No notes yet")).toBeNull();
  expect(screen.getByRole("button", { name: "Add notes" })).toBeTruthy();
});
