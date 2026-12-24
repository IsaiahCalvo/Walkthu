// @vitest-environment jsdom
// The walkthrough viewer under Survey's page engine (KAL-953), mounted whole:
// the chrome, the rail, the engine's pages and a Node on its page. The same
// fixture and mocks as walkthrough-viewer.smoke.test.tsx. jsdom draws
// nothing, so this checks that the parts mount and find each other.

import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { WalkthroughDetails } from "@/lib/walkthroughs";
import { WALKTHROUGH_VIEWER_INTERACTION_EVENT } from "@/lib/walkthrough-events";
import { EngineWalkthroughViewer } from "./engine-walkthrough-viewer";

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

vi.mock("@/lib/pin-audio", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/pin-audio")>()),
  uploadPinAudio: mocks.uploadPinAudio,
}));

vi.mock("@/lib/walkthrough-audio", () => ({
  sendRecordingStoppedNote: vi.fn(),
  startWalkthroughRecorder: mocks.startWalkthroughRecorder,
  uploadWalkthroughRecording: vi.fn(),
}));

// Comment pins read the comments from the server.
vi.mock("../comments/page-pins", () => ({ PagePins: () => null }));
vi.mock("../pin-layer/tiptap-editor", async () => {
  const React = await import("react");
  return {
    TipTapEditor: ({
      content,
      onChange,
      placeholder,
    }: {
      content: string | null;
      onChange: (json: string) => void;
      placeholder: string;
    }) => {
      const [value, setValue] = React.useState(() => textFromTipTapJson(content));
      React.useEffect(() => {
        setValue(textFromTipTapJson(content));
      }, [content]);
      return React.createElement("textarea", {
        "aria-label": placeholder,
        "data-testid": "mock-tiptap-editor",
        value,
        onChange: (event: React.ChangeEvent<HTMLTextAreaElement>) => {
          const nextValue = event.currentTarget.value;
          setValue(nextValue);
          onChange(tipTapTextJson(nextValue));
        },
      });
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

describe("Walkthrough viewer smoke under Survey's page engine", () => {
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
      snapshot: vi.fn(() => null),
    });
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("mounts the viewer on the engine and puts the Node on its page", async () => {
    // The photo floor decodes to a 1200 x 800 bitmap.
    vi.stubGlobal("fetch", vi.fn(async () => new Response("png", { status: 200 })));
    vi.stubGlobal("createImageBitmap", vi.fn(async () => ({ width: 1200, height: 800, close() {} })));
    if (!window.matchMedia) {
      vi.stubGlobal("matchMedia", (query: string) => ({
        matches: false,
        media: query,
        addEventListener() {},
        removeEventListener() {},
        addListener() {},
        removeListener() {},
      }));
    }

    await act(async () => {
      render(<EngineWalkthroughViewer initialData={walkthroughFixture()} />);
    });

    expect(screen.getByTestId("walkthrough-viewer")).toHaveAttribute("data-viewer-engine", "survey");
    expect(screen.getByTestId("viewer-top-bar")).toHaveTextContent("Smoke Test Walkthrough");
    expect(screen.getByTestId("floor-rail")).toBeInTheDocument();
    expect(screen.getByTestId("survey-page-engine")).toBeInTheDocument();
    // A one-page plan has no scroll room: the plan itself lifts over the
    // phone keyboard so a box typed low on the page stays in view.
    expect(screen.getByTestId("viewer-viewport")).toHaveAttribute("data-keyboard-room", "");
    // None of the react-pdf viewer's page layer.
    expect(screen.queryByTestId("asset-canvas")).not.toBeInTheDocument();

    const page = await waitFor(() => {
      const box = document.querySelector<HTMLElement>('[data-survey-engine-page][data-page-key="floor-1:0"]');
      expect(box).not.toBeNull();
      return box!;
    }, { timeout: 5000 });
    // The photo at its own pixel size, as the react-pdf viewer showed it.
    expect(page.style.width).toBe("1200px");
    expect(page.style.height).toBe("800px");

    const pin = await screen.findByRole("button", { name: "Node Kitchen sink note" }, { timeout: 5000 });
    expect(page.contains(pin)).toBe(true);

    // The marks layer hears a finished zoom, to keep its labels one size.
    const zoomed = vi.fn();
    window.addEventListener(WALKTHROUGH_VIEWER_INTERACTION_EVENT, zoomed);
    await act(async () => {
      fireEvent.click(screen.getAllByRole("button", { name: "Zoom in" })[0]!);
    });
    await waitFor(() => expect(zoomed).toHaveBeenCalled(), { timeout: 5000 });
    window.removeEventListener(WALKTHROUGH_VIEWER_INTERACTION_EVENT, zoomed);
  });
});
