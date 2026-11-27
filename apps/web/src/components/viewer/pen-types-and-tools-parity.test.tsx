// @vitest-environment jsdom

import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { isFeatureOn } from "@walkthrough/shared";
import { normalizeAnnotationStroke } from "@/lib/annotation-mutation";
import { arrowheadParts } from "@/lib/markup-geometry/arrowheads";
import {
  calligraphyFactor,
  penWidthFactors,
  proPressureFactor,
  proSpeedFactor,
  variableWidthPolygon,
  variableWidthPreviewD,
} from "@/lib/markup-geometry/pen-types";
import { ENDING_GRID, LineStylePill } from "./markup-style-controls";
import { PenTypeMenu } from "./pen-type-picker";
import { AnnotationToolDock } from "./annotation-tool-dock";
import { restyledStroke } from "./stroke-layer/shape-geometry";
import { getAdaptiveSelectionHandleSpec } from "./selection/selection-handle-visibility";
import {
  addVertexHandleStyle,
  LockBadgeOverlay,
  SelectionLockBadge,
} from "./selection/selection-handle-look";

afterEach(cleanup);

describe("Walkthru shared annotation tool parity with Survey", () => {
  it("computes Survey-exact Pro and Calligraphy pen width factors and variable outlines", () => {
    expect(proPressureFactor(0.05)).toBe(0.5);
    expect(proPressureFactor(0.13)).toBeCloseTo(0.75, 4);
    expect(proPressureFactor(0.27)).toBe(1);
    expect(proSpeedFactor(0.2)).toBe(1);
    expect(proSpeedFactor(1.5)).toBe(0.5);

    expect(calligraphyFactor(90)).toBeCloseTo(1.75, 4);
    expect(calligraphyFactor(0)).toBeCloseTo(0.5, 4);
    expect(calligraphyFactor(270)).toBe(0.5);

    const pts = [
      { x: 0, y: 0, t: 0, p: 0.1, k: "pen" },
      { x: 0, y: 20, t: 20, p: 0.2, k: "pen" },
      { x: 0, y: 40, t: 40, p: 0.3, k: "pen" },
    ];
    expect(penWidthFactors(pts, "basic", 4)).toBeNull();
    const pro = penWidthFactors(pts, "pro", 4)!;
    const callig = penWidthFactors(pts, "calligraphy", 4)!;
    expect(pro).toHaveLength(3);
    expect(callig).toHaveLength(3);
    expect(callig[1]).toBeGreaterThan(1.4);

    const d = variableWidthPreviewD(pts, callig.map((f) => f * 2));
    expect(d.startsWith("M ")).toBe(true);
    expect(d.endsWith(" Z")).toBe(true);

    const poly = variableWidthPolygon(pts, callig.map((f) => f * 2));
    expect(poly.length).toBeGreaterThan(0);
  });

  it("renders PenTypeMenu with Basic, Pro, and Calligraphy tiles in the Pen tool dock", () => {
    const onPick = vi.fn();
    const { getByTestId, getAllByRole } = render(
      <PenTypeMenu value="basic" onPick={onPick} />,
    );
    const pill = getByTestId("markup-pen-type-pill");
    expect(pill.textContent).toContain("Basic");
    fireEvent.click(pill);
    const radios = getAllByRole("radio");
    expect(radios).toHaveLength(3);
    fireEvent.click(radios[2]!);
    expect(onPick).toHaveBeenCalledWith("calligraphy");

    cleanup();
    const dock = render(<AnnotationToolDock activeTool="pen" placement="command-bar" />);
    expect(dock.getByTestId("markup-pen-type-pill")).toBeTruthy();
  });

  it("restores and validates penType, penWidths, longDash, dashDot, and reverse arrowheads", () => {
    const stroke: import("@/app/actions/annotation-actions").AnnotationStroke = {
      points: [
        { xPct: 0.1, yPct: 0.1 },
        { xPct: 0.1, yPct: 0.3 },
        { xPct: 0.2, yPct: 0.5 },
      ],
      geometry: {
        type: "centerline",
        segments: [
          [
            { xPct: 0.1, yPct: 0.1 },
            { xPct: 0.1, yPct: 0.3 },
            { xPct: 0.2, yPct: 0.5 },
          ],
        ],
      },
      color: "#ff0000",
      opacity: 1,
      widthPx: 4,
    };

    const calligraphy = restyledStroke(stroke, { penType: "calligraphy" }, { width: 1000, height: 1000 });
    expect(calligraphy.penType).toBe("calligraphy");
    expect(calligraphy.penWidths).toHaveLength(3);
    const normalized = normalizeAnnotationStroke(calligraphy);
    expect(normalized.ok).toBe(true);
    if (normalized.ok) {
      expect(normalized.value.penType).toBe("calligraphy");
      expect(normalized.value.penWidths).toEqual(calligraphy.penWidths);
    }

    const backToBasic = restyledStroke(calligraphy, { penType: "basic" }, { width: 1000, height: 1000 });
    expect(backToBasic.penType).toBeUndefined();
    expect(backToBasic.penWidths).toBeUndefined();

    // Long dash & dash-dot line styles + reverse arrowheads
    const lineStroke = {
      points: [
        { xPct: 0.1, yPct: 0.1 },
        { xPct: 0.4, yPct: 0.1 },
      ],
      geometry: {
        type: "centerline" as const,
        segments: [
          [
            { xPct: 0.1, yPct: 0.1 },
            { xPct: 0.4, yPct: 0.1 },
          ],
        ],
      },
      color: "#ff0000",
      opacity: 1,
      widthPx: 3,
      lineStyle: "dashDot" as const,
      shape: {
        kind: "line" as const,
        startArrowheadStyle: "rOpenArrow" as const,
        arrowheadStyle: "rClosedArrow" as const,
      },
    };
    expect(normalizeAnnotationStroke(lineStroke).ok).toBe(true);
    expect(ENDING_GRID).toHaveLength(10);
    expect(ENDING_GRID).toContain("rOpenArrow");
    expect(ENDING_GRID).toContain("rClosedArrow");
    expect(arrowheadParts("rOpenArrow", { x: 100, y: 50 }, { x: 0, y: 50 }, 3)).toHaveLength(1);
    expect(arrowheadParts("rClosedArrow", { x: 100, y: 50 }, { x: 0, y: 50 }, 3)).toHaveLength(1);
  });

  it("offers all 5 Survey line styles in LineStylePill and enables shared tool flags on stable", () => {
    const onChange = vi.fn();
    const { getByTestId, getAllByRole } = render(
      <LineStylePill value="solid" onChange={onChange} allowCloud />,
    );
    fireEvent.click(getByTestId("markup-style-pill"));
    const options = getAllByRole("option").map((el) => el.textContent);
    expect(options).toEqual(["Solid", "Dashed", "Dotted", "Long dash", "Dash-dot", "Cloud"]);

    expect(isFeatureOn("hatch-fill", { channel: "stable" })).toBe(true);
    expect(isFeatureOn("spline-polyline", { channel: "stable" })).toBe(true);
    expect(isFeatureOn("insert-image", { channel: "stable" })).toBe(true);
  });

  it("matches Survey SelectionLockBadge, add-vertex handle, and adaptive cloud handle visibility", () => {
    const spec = getAdaptiveSelectionHandleSpec({
      bboxWidth: 120,
      bboxHeight: 16,
      screenToLocalScale: 1,
      padding: 2,
      alwaysAllHandles: true,
    });
    expect(spec.resizeHandles).toHaveLength(8);
    expect(spec.edgeHandleShape).toBe("dot");
    expect(spec.edgeDotOutset.x).toBeGreaterThan(0);
    expect(spec.rotationOffset).toBeGreaterThanOrEqual(36);

    const addStyle = addVertexHandleStyle({ x: 50, y: 50 }, 1);
    expect(addStyle.cursor).toBe("crosshair");
    expect(addStyle.width).toBe(9.25);

    const { container } = render(
      <div>
        <svg>
          <SelectionLockBadge x={20} y={20} scale={1} />
        </svg>
        <LockBadgeOverlay x={20} y={20} scale={1} />
      </div>,
    );
    const badges = container.querySelectorAll('[data-selection-lock-badge="true"]');
    expect(badges.length).toBeGreaterThanOrEqual(2);
    // Survey's lock badge is hollow (stroke only, fill="none" on the inner padlock svg)
    const padlockRect = container.querySelector('[data-selection-lock-badge="true"] svg rect');
    expect(padlockRect?.getAttribute("stroke")).toBe("#4a90e2");
    expect(padlockRect?.getAttribute("fill")).toBeNull();
  });
});
