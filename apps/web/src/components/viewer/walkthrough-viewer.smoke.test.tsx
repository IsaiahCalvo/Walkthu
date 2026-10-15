// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { addWalkthroughEventListener } from "@/lib/walkthrough-events";
import type { WalkthroughDetails } from "@/lib/walkthroughs";
import type { NotesEditorProps } from "../notes/notes-editor";
import { draftKey } from "./pin-layer/pin-draft-persistence";
import { WalkthroughViewer } from "./walkthrough-viewer";

const mocks = vi.hoisted(() => ({
  refresh: vi.fn(),
  renameWalkthroughAction: vi.fn(),
  createNodeAction: vi.fn(),
  updateNodeAction: vi.fn(),
  deleteNodeAction: vi.fn(),
  upsertNodeNotesAction: vi.fn(),
  upsertWalkthroughNotesAction: vi.fn(),
  getSignedReadUrlForMediaAssetAction: vi.fn(),
  deleteMediaAction: vi.fn(),
  deleteAudioAction: vi.fn(),
  createSignedUploadUrlForPinMediaAction: vi.fn(),
  createSignedUploadUrlForWalkthroughMediaAction: vi.fn(),
  attachMediaAction: vi.fn(),
  attachAudioAction: vi.fn(),
  startWalkthroughRecordingAction: vi.fn(),
  pauseWalkthroughRecordingAction: vi.fn(),
  resumeWalkthroughRecordingAction: vi.fn(),
  endWalkthroughRecordingAction: vi.fn(),
  getSignedReadUrlForRecordingAction: vi.fn(),
  deleteWalkthroughRecordingAction: vi.fn(),
  markAudioRangeAction: vi.fn(),
  transcribeWalkthroughAudioAction: vi.fn(),
  updateTranscriptCuesAction: vi.fn(),
  updateMeetingNotesDocumentAction: vi.fn(),
  createAnnotationAction: vi.fn(),
  deleteAnnotationAction: vi.fn(),
  createShareLinkAction: vi.fn(),
  listShareLinksAction: vi.fn(),
  revokeShareLinkAction: vi.fn(),
  inviteViewerAction: vi.fn(),
  uploadPinMedia: vi.fn(),
  uploadPinAudio: vi.fn(),
  startWalkthroughRecorder: vi.fn(),
}));

vi.mock("next/dynamic", () => ({
  default: () => function DynamicComponentStub() {
    return null;
  },
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: mocks.refresh }),
}));

vi.mock("@/app/actions/walkthrough-management-actions", () => ({
  renameWalkthroughAction: mocks.renameWalkthroughAction,
}));

vi.mock("@/app/actions/node-actions", () => ({
  createNodeAction: mocks.createNodeAction,
  updateNodeAction: mocks.updateNodeAction,
  deleteNodeAction: mocks.deleteNodeAction,
  upsertNodeNotesAction: mocks.upsertNodeNotesAction,
  upsertWalkthroughNotesAction: mocks.upsertWalkthroughNotesAction,
}));

vi.mock("@/app/actions/media-actions", () => ({
  getSignedReadUrlForMediaAssetAction: mocks.getSignedReadUrlForMediaAssetAction,
  deleteMediaAction: mocks.deleteMediaAction,
  deleteAudioAction: mocks.deleteAudioAction,
  createSignedUploadUrlForPinMediaAction: mocks.createSignedUploadUrlForPinMediaAction,
  createSignedUploadUrlForWalkthroughMediaAction:
    mocks.createSignedUploadUrlForWalkthroughMediaAction,
  attachMediaAction: mocks.attachMediaAction,
  attachAudioAction: mocks.attachAudioAction,
}));

vi.mock("@/app/actions/audio-actions", () => ({
  startWalkthroughRecordingAction: mocks.startWalkthroughRecordingAction,
  pauseWalkthroughRecordingAction: mocks.pauseWalkthroughRecordingAction,
  resumeWalkthroughRecordingAction: mocks.resumeWalkthroughRecordingAction,
  endWalkthroughRecordingAction: mocks.endWalkthroughRecordingAction,
  getSignedReadUrlForRecordingAction: mocks.getSignedReadUrlForRecordingAction,
  deleteWalkthroughRecordingAction: mocks.deleteWalkthroughRecordingAction,
  markAudioRangeAction: mocks.markAudioRangeAction,
}));

vi.mock("@/app/actions/transcript-actions", () => ({
  transcribeWalkthroughAudioAction: mocks.transcribeWalkthroughAudioAction,
  updateTranscriptCuesAction: mocks.updateTranscriptCuesAction,
  updateMeetingNotesDocumentAction: mocks.updateMeetingNotesDocumentAction,
}));

vi.mock("@/app/actions/annotation-actions", () => ({
  createAnnotationAction: mocks.createAnnotationAction,
  deleteAnnotationAction: mocks.deleteAnnotationAction,
}));

vi.mock("@/app/actions/share-actions", () => ({
  createShareLinkAction: mocks.createShareLinkAction,
  listShareLinksAction: mocks.listShareLinksAction,
  revokeShareLinkAction: mocks.revokeShareLinkAction,
  inviteViewerAction: mocks.inviteViewerAction,
}));

vi.mock("@/lib/pin-media", () => ({
  uploadPinMedia: mocks.uploadPinMedia,
  uploadWalkthroughMedia: vi.fn(),
}));

vi.mock("@/lib/pin-audio", () => ({
  uploadPinAudio: mocks.uploadPinAudio,
  normalizeAudioMime: (mime: string) => mime.split(";")[0].trim().toLowerCase(),
}));

vi.mock("@/lib/walkthrough-audio", () => ({
  startWalkthroughRecorder: mocks.startWalkthroughRecorder,
}));

vi.mock("../notes/deferred-notes-editor", async () => {
  const React = await import("react");
  const { useIsReadonly } = await import("./viewer-mode");
  const { useNotesSourceReady } = await import("../notes/notes-source-state");
  return {
    DeferredNotesEditor: ({
      content,
      onChange,
      placeholder,
      documentId,
      saveState,
      readOnly,
    }: NotesEditorProps) => {
      const readonly = useIsReadonly() || readOnly === true;
      const sourceReady = useNotesSourceReady();
      if (!sourceReady && !content) return React.createElement("div", { role: "status" }, "Loading saved notes…");
      return React.createElement("div", null,
        React.createElement("textarea", {
          "aria-label": placeholder,
          "data-testid": "mock-notes-editor",
          "data-document-id": documentId,
          "data-save-state": saveState,
          readOnly: readonly,
          value: textFromTipTapJson(content),
          onChange: (event: React.ChangeEvent<HTMLTextAreaElement>) => {
            if (!readonly) onChange(tipTapTextJson(event.currentTarget.value));
          },
        }),
        React.createElement("output", { "aria-label": "Notes save status" }, readonly ? "View only" : saveState),
      );
    },
  };
});

function textFromTipTapJson(json: string | null): string {
  if (!json) return "";
  try {
    const parsed = JSON.parse(json) as { content?: Array<{ content?: Array<{ text?: string }> }> };
    return parsed.content?.[0]?.content?.[0]?.text ?? "";
  } catch {
    return "";
  }
}

function tipTapTextJson(text: string): string {
  return JSON.stringify({
    type: "doc",
    content: [
      {
        type: "paragraph",
        content: text ? [{ type: "text", text }] : [],
      },
    ],
  });
}

class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}

class IntersectionObserverStub {
  private callback: IntersectionObserverCallback;

  constructor(callback: IntersectionObserverCallback) {
    this.callback = callback;
  }

  observe(target: Element) {
    this.callback(
      [
        {
          target,
          isIntersecting: true,
          intersectionRatio: 1,
          boundingClientRect: target.getBoundingClientRect(),
        } as IntersectionObserverEntry,
      ],
      this as unknown as IntersectionObserver,
    );
  }

  unobserve() {}
  disconnect() {}
  takeRecords() {
    return [];
  }
}

function walkthroughFixture(): WalkthroughDetails {
  return {
    id: "walkthrough-smoke",
    name: "Smoke Test Walkthrough",
    address: "123 Fixture Ave",
    status: "active",
    updated_at: "2026-05-29T12:00:00.000Z",
    owner_id: "owner-smoke",
    floors: [
      {
        id: "floor-1",
        name: "Level 1",
        level_index: 0,
        active_asset_id: "asset-1",
        floor_assets: [
          {
            id: "asset-1",
            kind: "floor_plan",
            format: "png",
            storage_path: "fixtures/smoke-floor.png",
            original_filename: "smoke-floor.png",
            width: 1200,
            height: 800,
            signedUrl: "https://example.test/smoke-floor.png",
          },
        ],
      },
    ],
    shares: [],
    nodes: [
      {
        id: "node-1",
        floor_id: "floor-1",
        nodeTypeId: "type-1",
        title: "Kitchen sink note",
        pageIndex: 0,
        xPct: 0.42,
        yPct: 0.58,
        updated_at: "2026-05-29T12:00:00.000Z",
        created_during_recording_id: null,
      },
    ],
    nodeTypes: [
      {
        id: "type-1",
        template_id: "template-1",
        walkthrough_id: null,
        name: "Issue",
        color: "#0f766e",
        fill_color: "#ffffff",
        text_color: "#0f766e",
        glyph: "I",
        icon_storage_path: null,
        icon_mode: "inset",
        icon_offset_x: 0,
        icon_offset_y: 0,
        icon_scale: 1,
        iconSignedUrl: null,
      },
    ],
    templates: [
      {
        id: "template-1",
        name: "Punch",
        description: null,
        nodeTypes: [],
      },
    ],
    mediaAssets: [],
    notes: [],
    audioRecordings: [],
    transcripts: [],
    transcriptCues: [],
    transcriptInsights: [],
    actionItems: [],
    nodeMedia: {},
    nodeAudio: {},
    globalMedia: [],
    nodeNotes: {},
    walkthroughNotes: null,
    activeRecording: null,
    latestCompletedRecording: null,
    hasCleanedTranscript: false,
    audioRanges: [],
    annotationsByPage: {},
  };
}

describe("Walkthrough viewer smoke", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.sessionStorage.clear();
    window.localStorage.clear();
    Object.defineProperty(globalThis, "ResizeObserver", {
      value: ResizeObserverStub,
      configurable: true,
    });
    Object.defineProperty(globalThis, "IntersectionObserver", {
      value: IntersectionObserverStub,
      configurable: true,
    });
    Object.defineProperty(globalThis, "CSS", {
      value: { escape: (value: string) => value.replace(/"/g, '\\"') },
      configurable: true,
    });
    Object.defineProperty(navigator, "mediaDevices", {
      value: {
        getUserMedia: vi.fn(async () => ({
          getTracks: () => [],
        })),
      },
      configurable: true,
    });

    mocks.renameWalkthroughAction.mockResolvedValue({ ok: true, updatedAt: "now" });
    mocks.createNodeAction.mockResolvedValue({
      ok: true,
      node: {
        id: "node-created",
        title: "Node 2",
        pageIndex: 0,
        xPct: 0.2,
        yPct: 0.3,
        floorId: "floor-1",
        walkthroughId: "walkthrough-smoke",
        nodeTypeId: null,
        updatedAt: "2026-05-29T12:00:00.000Z",
        createdDuringRecordingId: null,
      },
    });
    mocks.updateNodeAction.mockResolvedValue({ ok: true, updatedAt: "now" });
    mocks.deleteNodeAction.mockResolvedValue({ ok: true });
    mocks.upsertNodeNotesAction.mockResolvedValue({ ok: true });
    mocks.upsertWalkthroughNotesAction.mockResolvedValue({ ok: true });
    mocks.getSignedReadUrlForMediaAssetAction.mockResolvedValue({
      ok: true,
      signedReadUrl: "https://example.test/media",
    });
    mocks.listShareLinksAction.mockResolvedValue({ ok: true, active: [], revoked: [] });
    mocks.createShareLinkAction.mockResolvedValue({
      ok: true,
      link: {
        id: "share-1",
        token: "token",
        url: "https://example.test/shared/token",
        created_at: "2026-05-29T12:00:00.000Z",
        expires_at: null,
        revoked_at: null,
      },
    });
    mocks.revokeShareLinkAction.mockResolvedValue({ ok: true });
    mocks.inviteViewerAction.mockResolvedValue({ ok: true });
    mocks.startWalkthroughRecorder.mockReturnValue({
      pause: vi.fn(),
      resume: vi.fn(),
      stop: vi.fn(async () => new Blob(["audio"], { type: "audio/webm" })),
      abort: vi.fn(),
    });
  });

  afterEach(async () => {
    await act(async () => { cleanup(); });
  });

  it("passes live full-source readiness through the global Notes portal without an initialization save", async () => {
    const initial = { ...walkthroughFixture(), detailLevel: "initial" as const };
    const view = render(<WalkthroughViewer initialData={initial} />);
    const notes = await screen.findByRole("button", { name: "Notes" });
    fireEvent.click(notes);
    expect(await screen.findByText("Loading saved notes…")).toBeInTheDocument();
    expect(screen.queryByTestId("mock-notes-editor")).toBeNull();
    expect(mocks.upsertWalkthroughNotesAction).not.toHaveBeenCalled();
    const full: WalkthroughDetails = { ...initial, detailLevel: "full", walkthroughNotes: {
      id: "walkthrough-note-1", text: tipTapTextJson("Saved content delivered after initial metadata"),
      node_id: null, floor_id: null, walkthrough_id: initial.id, input_kind: "typed", updated_at: initial.updated_at,
    } };
    view.rerender(<WalkthroughViewer initialData={full} />);
    await waitFor(() => expect(screen.getByTestId("mock-notes-editor")).toHaveValue("Saved content delivered after initial metadata"));
    expect(screen.queryByText("Loading saved notes…")).toBeNull();
    expect(mocks.upsertWalkthroughNotesAction).not.toHaveBeenCalled();
    expect(mocks.upsertNodeNotesAction).not.toHaveBeenCalled();
  });

  it("renders a walkthrough-like viewer and opens a pin notes workflow", async () => {
    let acknowledgeSave!: (value: { ok: true }) => void;
    const saveAcknowledgement = new Promise<{ ok: true }>((resolve) => { acknowledgeSave = resolve; });
    mocks.upsertNodeNotesAction.mockReturnValueOnce(saveAcknowledgement);
    const noteEvents: CustomEvent[] = [];
    const removeNotesChanged = addWalkthroughEventListener(
      "walkthrough.notes.changed",
      (event) => noteEvents.push(event),
    );

    render(<WalkthroughViewer initialData={walkthroughFixture()} />);

    expect(screen.getByTestId("walkthrough-viewer")).toBeInTheDocument();
    expect(screen.getByTestId("viewer-top-bar")).toHaveTextContent(
      "Smoke Test Walkthrough",
    );
    expect(screen.getByTestId("viewer-viewport")).toHaveClass(
      "right-[max(var(--notes-rail-width,0px),var(--pin-sidebar-width,0px))]",
    );
    expect(
      document.getElementById("viewer-notes-rail-root-walkthrough-smoke"),
    ).toHaveClass(
      "w-[var(--notes-rail-width,0px)]",
    );
    expect(screen.getByTestId("asset-canvas")).toHaveAttribute("data-format", "png");
    expect(screen.getByTestId("image-renderer")).toHaveAttribute(
      "alt",
      "smoke-floor.png",
    );
    expect(screen.getByTestId("floor-rail")).toBeInTheDocument();
    expect(screen.getByTestId("viewer-toolbar")).toBeInTheDocument();

    const pin = await screen.findByRole(
      "button",
      { name: "Pin Kitchen sink note" },
      { timeout: 5000 },
    );
    fireEvent.doubleClick(pin);

    const popup = await screen.findByTestId("pin-popup");
    expect(popup).toHaveAttribute("data-pin-id", "node-1");

    fireEvent.click(screen.getByRole("button", { name: "Add notes" }));

    const notesEditor = await screen.findByLabelText("Type notes for this pin…");
    const key = draftKey.node("walkthrough-smoke", "node-1", "notes");
    expect(notesEditor).toHaveAttribute("data-document-id", key);
    fireEvent.change(notesEditor, {
      target: { value: "Observed leak under fixture sink" },
    });

    await waitFor(() => {
      expect(notesEditor).toHaveValue("Observed leak under fixture sink");
    });
    expect(noteEvents).toHaveLength(1);
    expect(noteEvents[0].detail).toMatchObject({
      walkthroughId: "walkthrough-smoke",
      scope: "node",
      id: "node-1",
      delta: 1,
    });
    const serialized = tipTapTextJson("Observed leak under fixture sink");
    expect(notesEditor).toHaveAttribute("data-save-state", "pending");
    expect(window.localStorage.getItem(key)).toBe(serialized);
    await waitFor(() => {
      expect(mocks.upsertNodeNotesAction).toHaveBeenCalledExactlyOnceWith({ nodeId: "node-1", text: serialized });
    }, { timeout: 5000 });
    expect(notesEditor).toHaveAttribute("data-save-state", "saving");
    expect(window.localStorage.getItem(key)).toBe(serialized);
    await act(async () => { acknowledgeSave({ ok: true }); });
    expect(notesEditor).toHaveAttribute("data-save-state", "saved");
    expect(window.localStorage.getItem(key)).toBeNull();

    removeNotesChanged();
  });

  it("renders image floor pages as positioning targets for selection overlays", () => {
    render(<WalkthroughViewer initialData={walkthroughFixture()} />);

    const page = document.querySelector<HTMLElement>('[data-page-key="floor-1:0"]');
    expect(page).toBeInTheDocument();
    expect(page).toHaveStyle({
      position: "relative",
      overflow: "hidden",
    });
  });

  it("zooms the floor canvas with two fingers and consumes the browser pinch", async () => {
    render(<WalkthroughViewer initialData={walkthroughFixture()} />);
    const viewport = screen.getByTestId("viewer-viewport");
    const layer = viewport.firstElementChild as HTMLElement;
    const before = layer.style.transform;
    const touch = (identifier: number, clientX: number) => ({ identifier, clientX, clientY: 180, target: viewport });
    const send = (type: string, touches: ReturnType<typeof touch>[]) => {
      const event = new Event(type, { bubbles: true, cancelable: true });
      Object.defineProperty(event, "touches", { value: touches });
      Object.defineProperty(event, "targetTouches", { value: touches });
      act(() => { viewport.dispatchEvent(event); });
      return event;
    };
    send("touchstart", [touch(1, 100)]);
    const start = send("touchstart", [touch(1, 100), touch(2, 200)]);
    const move = send("touchmove", [touch(1, 100), touch(2, 300)]);
    await waitFor(() => expect(layer.style.transform).not.toBe(before));
    expect(start.defaultPrevented).toBe(true);
    expect(move.defaultPrevented).toBe(true);
    expect(viewport.style.touchAction).toBe("none");
    send("touchend", []);
  });

  it("opens shared pin notes without exposing or saving an owner recovery draft", async () => {
    const key = draftKey.node("walkthrough-smoke", "node-1", "notes");
    const privateDraft = tipTapTextJson("Owner-only recovery draft");
    window.localStorage.setItem(key, privateDraft);
    render(<WalkthroughViewer initialData={walkthroughFixture()} mode="readonly" />);
    const pin = await screen.findByRole("button", { name: "Pin Kitchen sink note" }, { timeout: 5000 });
    fireEvent.doubleClick(pin);
    await screen.findByTestId("pin-popup");
    fireEvent.click(screen.getByRole("button", { name: "Add notes" }));
    const notesEditor = await screen.findByLabelText("Type notes for this pin…");
    expect(notesEditor).toHaveValue("");
    expect(notesEditor).toHaveAttribute("readonly");
    expect(notesEditor).toHaveAttribute("data-document-id", key);
    expect(screen.getByLabelText("Notes save status")).toHaveTextContent("View only");
    fireEvent.change(notesEditor, { target: { value: "Unauthorized edit" } });
    await act(async () => { window.dispatchEvent(new Event("pagehide")); });
    expect(mocks.upsertNodeNotesAction).not.toHaveBeenCalled();
    expect(mocks.upsertWalkthroughNotesAction).not.toHaveBeenCalled();
    expect(window.localStorage.getItem(key)).toBe(privateDraft);
  });
});
