// @vitest-environment jsdom

import { cleanup, render } from "@testing-library/react";
import { createRef } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { WalkthroughDetails } from "@/lib/walkthroughs";
import { WalkthroughViewerCanvasLayer } from "./walkthrough-viewer-canvas-layer";

const mocks = vi.hoisted(() => ({
  assetCanvas: vi.fn(),
  pinLayer: vi.fn(),
  strokeLayer: vi.fn(),
}));

vi.mock("./asset-canvas", () => ({
  AssetCanvas: (props: unknown) => {
    mocks.assetCanvas(props);
    return <div data-testid="asset-canvas-stub" />;
  },
}));

vi.mock("./pin-layer", () => ({
  PinLayer: (props: unknown) => {
    mocks.pinLayer(props);
    return <div data-testid="pin-layer-stub" />;
  },
}));

vi.mock("./stroke-layer/stroke-layer", () => ({
  StrokeLayer: (props: unknown) => {
    mocks.strokeLayer(props);
    return <div data-testid="stroke-layer-stub" />;
  },
}));

afterEach(cleanup);

beforeEach(() => {
  mocks.assetCanvas.mockClear();
  mocks.pinLayer.mockClear();
  mocks.strokeLayer.mockClear();
});

describe("WalkthroughViewerCanvasLayer", () => {
  it("does not rerender annotation layers for an activity-only change", () => {
    const props = createProps();
    const { rerender } = render(
      <WalkthroughViewerCanvasLayer {...props} isActive />,
    );

    rerender(<WalkthroughViewerCanvasLayer {...props} isActive={false} />);

    expect(mocks.assetCanvas).toHaveBeenCalledTimes(2);
    expect(mocks.pinLayer).toHaveBeenCalledTimes(1);
    expect(mocks.strokeLayer).toHaveBeenCalledTimes(1);
  });
});

function createProps() {
  const initialData = {
    id: "wt-1",
    floors: [
      {
        id: "floor-1",
        active_asset_id: "asset-1",
        floor_assets: [
          {
            id: "asset-1",
            signedUrl: "/floor.pdf",
          },
        ],
      },
    ],
    nodes: [],
    nodeTypes: [],
    nodeMedia: [],
    nodeAudio: [],
    globalMedia: [],
    nodeNotes: [],
    walkthroughNotes: null,
    audioRecordings: [],
    audioRanges: [],
    transcripts: [],
    transcriptCues: [],
    transcriptInsights: [],
    actionItems: [],
    annotationsByPage: {},
  } as unknown as WalkthroughDetails;

  return {
    initialData,
    activeTool: "select" as const,
    transform: { tx: 0, ty: 0, scale: 1 },
    zoomLayerRef: createRef<HTMLDivElement>(),
    viewportRef: createRef<HTMLDivElement>(),
    pdfPageCounts: {},
    selectedNodeTypeId: null,
    accountPlan: "free" as const,
    transcriptionMode: "auto" as const,
    pinLayerDispatchRef: { current: null },
    playbackSeekRef: { current: null },
    activeRecordingForUi: null,
    hasActiveRecording: false,
    mergedAudioRecordings: [],
    latestCompletedRecording: null,
    notesRailRootId: "notes-root",
    pinSidebarRootId: "sidebar-root",
    railControls: null,
    searchResultsByPage: {},
    activeSearchResultId: null,
    onPagesLoaded: vi.fn(),
    onRendererReady: vi.fn(),
    onDeleteRecording: vi.fn(),
  };
}
