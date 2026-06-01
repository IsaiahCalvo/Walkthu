import { describe, expect, it } from "vitest";
import {
  ANCHOR_VERSION,
  anchorToStableKey,
  isAnchorRef,
  isPageScopedAnchor,
  normalizePagePointAnchor,
  normalizePageRegionAnchor,
  pageKeyForAnchor,
  type DocumentAnchor,
  type PagePointAnchor,
  type PinAnchor,
  type TimeRangeAnchor,
  type TranscriptTextAnchor,
} from "./anchors";

describe("anchor helpers", () => {
  const documentAnchor: DocumentAnchor = {
    kind: "document",
    version: ANCHOR_VERSION,
    walkthroughId: "walk-1",
  };

  const pagePointAnchor: PagePointAnchor = {
    kind: "page_point",
    version: ANCHOR_VERSION,
    walkthroughId: "walk-1",
    floorId: "floor-1",
    pageIndex: 2,
    xPct: 0.123456,
    yPct: -0.25,
  };

  it("normalizes page point coordinates to clamped 4-decimal fractions", () => {
    expect(normalizePagePointAnchor(pagePointAnchor)).toEqual({
      ...pagePointAnchor,
      xPct: 0.1235,
      yPct: 0,
    });
  });

  it("normalizes page region rectangles and paths within the page box", () => {
    expect(
      normalizePageRegionAnchor({
        kind: "page_region",
        version: ANCHOR_VERSION,
        walkthroughId: "walk-1",
        floorId: "floor-1",
        pageIndex: 0,
        rects: [{ xPct: 0.8, yPct: -0.2, wPct: 0.5, hPct: 0.34567 }],
        paths: [
          [
            { xPct: 1.1111, yPct: 0.22225 },
            { xPct: -0.1, yPct: 0.99996 },
          ],
        ],
      }),
    ).toMatchObject({
      rects: [{ xPct: 0.8, yPct: 0, wPct: 0.2, hPct: 0.1457 }],
      paths: [
        [
          { xPct: 1, yPct: 0.2223 },
          { xPct: 0, yPct: 1 },
        ],
      ],
    });
  });

  it("builds stable keys from canonical anchor identity", () => {
    expect(anchorToStableKey(pagePointAnchor)).toBe("page_point:walk-1:floor-1:2:0.1235:0");
    expect(
      anchorToStableKey({
        ...pagePointAnchor,
        label: "Renamed marker",
        yPct: -0.1,
      }),
    ).toBe(anchorToStableKey(pagePointAnchor));
  });

  it("uses durable ids instead of fallback coordinates for pin stable keys", () => {
    const pinAnchor: PinAnchor = {
      kind: "pin",
      version: ANCHOR_VERSION,
      walkthroughId: "walk-1",
      nodeId: "node-1",
      fallback: {
        ...pagePointAnchor,
        xPct: 0.1,
        yPct: 0.2,
      },
    };

    expect(anchorToStableKey(pinAnchor)).toBe("pin:walk-1:node-1");
    expect(
      anchorToStableKey({
        ...pinAnchor,
        fallback: {
          ...pinAnchor.fallback,
          xPct: 0.9,
          yPct: 0.8,
        },
      }),
    ).toBe(anchorToStableKey(pinAnchor));
  });

  it("creates page keys only for page-scoped anchors", () => {
    const pageAnchor = {
      kind: "page" as const,
      version: ANCHOR_VERSION,
      walkthroughId: "walk-1",
      floorId: "floor-1",
      pageIndex: 3,
    };

    expect(isPageScopedAnchor(pageAnchor)).toBe(true);
    expect(pageKeyForAnchor(pageAnchor)).toBe("floor-1:3");
    expect(isPageScopedAnchor(documentAnchor)).toBe(false);
  });

  it("recognizes transcript text anchors with time range fallbacks", () => {
    const timeRangeAnchor: TimeRangeAnchor = {
      kind: "time_range",
      version: ANCHOR_VERSION,
      walkthroughId: "walk-1",
      recordingId: "recording-1",
      startMs: 1000,
      endMs: 2500,
    };
    const transcriptAnchor: TranscriptTextAnchor = {
      kind: "transcript_text",
      version: ANCHOR_VERSION,
      walkthroughId: "walk-1",
      transcriptId: "transcript-1",
      cueIndex: 4,
      startOffset: 3,
      endOffset: 12,
      fallback: timeRangeAnchor,
    };

    expect(isAnchorRef(transcriptAnchor)).toBe(true);
    expect(anchorToStableKey(timeRangeAnchor)).toBe("time_range:walk-1:recording-1:1000:2500");
    expect(anchorToStableKey({ ...timeRangeAnchor, endMs: null })).toBe(
      "time_range:walk-1:recording-1:1000:open",
    );
  });

  it("rejects anchors with invalid fallback contracts", () => {
    expect(
      isAnchorRef({
        kind: "pin",
        version: ANCHOR_VERSION,
        walkthroughId: "walk-1",
        nodeId: "node-1",
        fallback: {
          kind: "page",
          version: ANCHOR_VERSION,
          walkthroughId: "walk-1",
          floorId: "floor-1",
          pageIndex: 0,
        },
      }),
    ).toBe(false);
  });
});
