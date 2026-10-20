// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { addWalkthroughEventListener } from "@/lib/walkthrough-events";
import type { WalkthroughDetails } from "@/lib/walkthroughs";
import { WalkthroughViewer } from "./walkthrough-viewer";

vi.mock("./page-links/page-preview-session", () => ({
  createPagePreviewSession: () => ({
    request: async (sheet: { pageIndex: number }) => ({ src: `data:image/png;base64,fixture-${sheet.pageIndex}`, width: 1200, height: 800 }),
    dispose: vi.fn(),
  }),
}));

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

vi.mock("./pin-layer/tiptap-editor", async () => {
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

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("renders a walkthrough-like viewer and opens a pin notes workflow", async () => {
    const noteEvents: CustomEvent[] = [];
    const removeNotesChanged = addWalkthroughEventListener(
      "walkthrough.notes.changed",
      (event) => noteEvents.push(event),
    );

    try {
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

      const page = document.querySelector<HTMLElement>('[data-page-key="floor-1:0"]')!;
      const pin = await within(page).findByRole(
        "button",
        { name: "Pin Kitchen sink note" },
        { timeout: 5000 },
      );
      fireEvent.doubleClick(pin);

      const popup = await screen.findByTestId("pin-popup");
      expect(popup).toHaveAttribute("data-pin-id", "node-1");

      fireEvent.click(within(popup).getByRole("button", { name: "Add notes" }));

      const notesEditor = await within(popup).findByLabelText("Type notes for this pin…");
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
    } finally {
      removeNotesChanged();
    }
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

  function linkedFixture() {
    const data = walkthroughFixture();
    data.floors.push({ ...data.floors[0], id: "floor-2", active_asset_id: "asset-2",
      floor_assets: [{ ...data.floors[0].floor_assets[0], id: "asset-2", format: "png", signedUrl: "/synthetic-second-image.png" }] });
    return data;
  }

  function viewerToolbar() {
    return within(screen.getByTestId("viewer-toolbar"));
  }

  function pageLinkOverlay() {
    return within(screen.getByTestId("viewer-page-link-overlay"));
  }

  // Full viewer mount, link edits, navigation, storage and reopen need a bounded integration allowance.
  it("runs page linking in the real host while preserving the mounted canvas, annotation selection and view", async () => {
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(1280);
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(800);
    const data = linkedFixture();
    window.sessionStorage.setItem(`walkthrough.viewerSession.v1:${data.id}`, JSON.stringify({
      activeTool: "select", activePageKey: "floor-1:0", zoomMode: "custom", transform: { tx: 120, ty: -400, scale: 1.6 },
    }));
    render(<WalkthroughViewer initialData={data} />);
    const viewport = screen.getByTestId("viewer-viewport");
    const canvasShell = viewport.parentElement!.parentElement!;
    canvasShell.scrollLeft = 83;
    const originalPage = document.querySelector<HTMLElement>('[data-page-key="floor-1:0"]')!;
    const originalImages = screen.getAllByTestId("image-renderer");
    const pin = await within(originalPage).findByRole("button", { name: "Pin Kitchen sink note" });
    fireEvent.doubleClick(pin);
    const popup = await screen.findByTestId("pin-popup");
    fireEvent.click(viewerToolbar().getByRole("button", { name: "Link pages" }));
    expect(viewport).toHaveAttribute("inert");
    expect(viewport).toHaveAttribute("aria-hidden", "true");
    expect(screen.getByTestId("viewer-page-link-overlay")).toBeInTheDocument();
    canvasShell.scrollLeft = 404; // even programmatic scroll must not leak into the original view
    fireEvent.click(pageLinkOverlay().getByRole("button", { name: "Connect page right" }));
    fireEvent.click(pageLinkOverlay().getByRole("button", { name: /^Page 2,/ }));
    fireEvent.click(pageLinkOverlay().getByRole("button", { name: "Continue" }));
    fireEvent.click(pageLinkOverlay().getByRole("button", { name: "Add pending connection" }));
    fireEvent.click(await pageLinkOverlay().findByRole("button", { name: "Manage right connection to Page 2" }));
    fireEvent.click(pageLinkOverlay().getByRole("button", { name: "Open Page 2" }));
    expect(pageLinkOverlay().getByRole("button", { name: "Manage left connection to Page 1" })).toBeInTheDocument();
    fireEvent.click(pageLinkOverlay().getByRole("button", { name: "Done" }));
    expect(viewport).not.toHaveAttribute("inert");
    expect(canvasShell.scrollLeft).toBe(83);
    expect(document.querySelector('[data-page-key="floor-1:0"]')).toBe(originalPage);
    expect(screen.getAllByTestId("image-renderer")[0]).toBe(originalImages[0]);
    expect(screen.getByTestId("pin-popup")).toBe(popup);
    await waitFor(() => expect(window.sessionStorage.getItem(`walkthrough.viewerSession.v1:${data.id}`)).toContain('"scale":1.6'));
    expect(mocks.createAnnotationAction).not.toHaveBeenCalled();
    expect(mocks.updateNodeAction).not.toHaveBeenCalled();
    fireEvent.click(viewerToolbar().getByRole("button", { name: "Link pages" }));
    expect(pageLinkOverlay().getByRole("button", { name: "Manage right connection to Page 2" })).toBeInTheDocument();
  }, 10_000);

  it("keeps link controls available when the sheet rail interrupts entry animation", async () => {
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(1280);
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(800);
    // Only the animation scheduler is controlled; storage, viewer hooks and clocks remain real.
    const frames = new Map<number, FrameRequestCallback>();
    let nextFrame = 1;
    vi.spyOn(globalThis, "requestAnimationFrame").mockImplementation(callback => {
      const id = nextFrame++; frames.set(id, callback); return id;
    });
    vi.spyOn(globalThis, "cancelAnimationFrame").mockImplementation(id => { frames.delete(id); });
    const data = linkedFixture();
    const { unmount } = render(<WalkthroughViewer initialData={data} />);
    try {
      const viewport = screen.getByTestId("viewer-viewport");
      const canvasShell = viewport.parentElement!.parentElement!;
      canvasShell.scrollLeft = 83;
      const originalPage = document.querySelector<HTMLElement>('[data-page-key="floor-1:0"]')!;
      const originalImages = screen.getAllByTestId("image-renderer");
      vi.spyOn(viewport, "getBoundingClientRect").mockReturnValue(DOMRect.fromRect({ x: 0, y: 0, width: 1280, height: 800 }));
      vi.spyOn(originalPage, "getBoundingClientRect").mockReturnValue(DOMRect.fromRect({ x: 96, y: 72, width: 720, height: 480 }));
      const rail = within(screen.getByTestId("floor-rail"));
      fireEvent.click(rail.getByRole("button", { name: "Expand sidebar" }));
      const linkTool = viewerToolbar().getByRole("button", { name: "Link pages" });
      linkTool.focus();
      fireEvent.click(linkTool);
      const focus = pageLinkOverlay().getByRole("region", { name: "Link pages around Page 1" });
      expect(focus).toHaveAttribute("data-arrived", "false");
      // Advance the first paint only; the second queued frame has not revealed edge controls.
      act(() => {
        const pending = [...frames.values()]; frames.clear();
        pending.forEach(callback => callback(performance.now()));
      });
      expect(focus).toHaveAttribute("data-arrived", "false");
      fireEvent.click(rail.getByRole("button", { name: /\bSheet 2\b/ }));
      const nextFocus = pageLinkOverlay().getByRole("region", { name: "Link pages around Page 2" });
      // This state controls CSS visibility and pointer access, not just whether buttons exist.
      expect(nextFocus).toHaveAttribute("data-arrived", "true");
      await waitFor(() => expect(pageLinkOverlay().getByRole("button", { name: "Connect page right" }).closest("[inert]")).toBeNull());
      fireEvent.click(pageLinkOverlay().getByRole("button", { name: "Connect page right" }));
      expect(pageLinkOverlay().getByRole("dialog", { name: "Link a page to the right" })).toBeInTheDocument();
      fireEvent.click(pageLinkOverlay().getByRole("button", { name: "Close page picker" }));
      canvasShell.scrollLeft = 404;
      fireEvent.click(pageLinkOverlay().getByRole("button", { name: "Done" }));
      expect(viewport).not.toHaveAttribute("inert");
      expect(canvasShell.scrollLeft).toBe(83);
      expect(document.querySelector('[data-page-key="floor-1:0"]')).toBe(originalPage);
      expect(screen.getAllByTestId("image-renderer")[0]).toBe(originalImages[0]);
      expect(document.activeElement).toBe(linkTool);
      expect(mocks.createAnnotationAction).not.toHaveBeenCalled();
      expect(mocks.updateNodeAction).not.toHaveBeenCalled();
    } finally {
      unmount();
      // Drain remaining global interaction notifications after owner cleanup cancels its frames.
      act(() => {
        const pending = [...frames.values()]; frames.clear();
        pending.forEach(callback => callback(performance.now()));
      });
      frames.clear();
    }
  }, 10_000);

  it("exits on another tool, readonly transition and asset replacement without duplicating canvases", async () => {
    const data = linkedFixture();
    const { rerender } = render(<WalkthroughViewer initialData={data} />);
    fireEvent.click(viewerToolbar().getByRole("button", { name: "Link pages" }));
    expect(screen.queryByTestId("viewer-page-link-overlay"), "Link mode opened before switching tools").toBeInTheDocument();
    fireEvent.click(viewerToolbar().getByRole("button", { name: "Draw tools" }));
    expect(screen.queryByTestId("viewer-page-link-overlay")).toBeNull();
    fireEvent.click(viewerToolbar().getByRole("button", { name: "Link pages" }));
    expect(screen.queryByTestId("viewer-page-link-overlay"), "Link mode reopened before the readonly transition").toBeInTheDocument();
    rerender(<WalkthroughViewer initialData={data} mode="readonly" />);
    expect(screen.queryByTestId("viewer-page-link-overlay")).toBeNull();
    expect(viewerToolbar().queryByRole("button", { name: "Link pages" })).toBeNull();
    rerender(<WalkthroughViewer initialData={data} />);
    fireEvent.click(viewerToolbar().getByRole("button", { name: "Link pages" }));
    expect(screen.queryByTestId("viewer-page-link-overlay"), "Link mode reopened after returning to edit mode, before asset replacement").toBeInTheDocument();
    const revised = { ...data, floors: data.floors.map(floor => ({ ...floor, active_asset_id: `${floor.active_asset_id}-new`,
      floor_assets: floor.floor_assets.map(asset => ({ ...asset, id: `${asset.id}-new` })) })) };
    rerender(<WalkthroughViewer initialData={revised} />);
    await waitFor(() => expect(screen.queryByTestId("viewer-page-link-overlay")).toBeNull());
    expect(screen.getAllByTestId("asset-canvas")).toHaveLength(2);
  });
});
