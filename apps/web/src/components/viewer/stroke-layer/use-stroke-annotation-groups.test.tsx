// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AnnotationRecord } from "@/lib/walkthroughs";
import { useStrokeAnnotationState } from "./use-stroke-annotation-state";

const flags = new Set<string>();
vi.mock("@/lib/release-channel", () => ({
  isWebFeatureOn: (key: string) => flags.has(key),
}));

const GROUP = "0b7f3c1e-1234-4abc-8def-0123456789ab";

function mark(id: string, groupId?: string): AnnotationRecord {
  return {
    id,
    walkthrough_id: "walkthrough-1",
    floor_id: "floor-1",
    pageIndex: 0,
    kind: "pen",
    stroke: {
      points: [{ xPct: 0.1, yPct: 0.2 }],
      color: "#000000",
      opacity: 1,
      widthPx: 2,
      ...(groupId ? { groupId } : {}),
    },
    updated_at: "2026-11-16T00:00:00.000Z",
  };
}

const marks = { "floor-1:0": [mark("a", GROUP), mark("b", GROUP), mark("c")] };

function Harness() {
  const { selectedAnnotationIds, selectAnnotation } = useStrokeAnnotationState(marks, {
    walkthroughId: "walkthrough-1",
  });
  return (
    <div>
      <button type="button" onClick={() => selectAnnotation("a")}>
        Pick a
      </button>
      <output data-testid="picked">{[...selectedAnnotationIds].sort().join(",")}</output>
    </div>
  );
}

describe("picking a grouped mark", () => {
  beforeEach(() => {
    vi.spyOn(console, "log").mockImplementation(() => {});
  });
  afterEach(() => {
    cleanup();
    flags.clear();
    vi.restoreAllMocks();
  });

  it("picks the whole group in Nightly", () => {
    flags.add("group-marks");
    render(<Harness />);
    fireEvent.click(screen.getByRole("button", { name: "Pick a" }));
    expect(screen.getByTestId("picked").textContent).toBe("a,b");
  });

  it("picks only the mark when the flag is off", () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole("button", { name: "Pick a" }));
    expect(screen.getByTestId("picked").textContent).toBe("a");
  });
});
