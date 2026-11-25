import { describe, expect, it } from "vitest";
import type { NodeRecord } from "@/lib/walkthroughs";
import { mergePageLocations } from "../use-page-locations";
import {
  keepStandInLocation,
  mapPageLocationFields,
  pageLocationFieldsFor,
} from "./page-location-fields";
import { confirmOptimisticNode } from "./pin-state-nodes";

const node = (overrides: Partial<NodeRecord> = {}): NodeRecord => ({
  id: "node-1",
  floor_id: "floor-1",
  title: "Node 1",
  pageIndex: 0,
  xPct: 0.25,
  yPct: 0.5,
  updated_at: "2026-01-01",
  nodeTypeId: null,
  created_during_recording_id: null,
  ...overrides,
});

const camden = { building: "Camden Test", wing: "North", floorLabel: "1" };

function confirm(standIn: NodeRecord, saved: NodeRecord) {
  return confirmOptimisticNode(
    {
      optimisticNodes: new Map([[standIn.id, standIn]]),
      optimisticTitles: new Map(),
      openPopupIds: new Set([standIn.id]),
      selectedPinId: standIn.id,
      selectedPinIds: new Set([standIn.id]),
      freshNodeId: standIn.id,
    },
    standIn.id,
    saved,
  ).optimisticNodes.get(saved.id);
}

describe("page location fields (#362)", () => {
  it("looks a page's Building, Wing and Floor up by floor and page", () => {
    const byPage = mapPageLocationFields([
      { floorId: "floor-1", pageIndex: 0, ...camden },
      { floorId: "floor-1", pageIndex: 1, building: null, wing: null, floorLabel: null },
    ]);
    expect(pageLocationFieldsFor(byPage, "floor-1", 0)).toEqual(camden);
    expect(pageLocationFieldsFor(byPage, "floor-1", 1)).toBeNull();
    expect(pageLocationFieldsFor(byPage, "floor-2", 0)).toBeNull();
    expect(mapPageLocationFields(undefined).size).toBe(0);
  });

  it("keeps the stand-in's page values when the save could not read them back", () => {
    const saved = confirm(node({ id: "temp-1", ...camden }), node({ id: "real-1" }));
    expect(saved).toMatchObject({ id: "real-1", ...camden });
  });

  it("takes the saved values when the save read them back", () => {
    const saved = confirm(
      node({ id: "temp-1", ...camden }),
      node({ id: "real-1", building: "Camden", wing: null, floorLabel: "2" }),
    );
    expect(saved).toMatchObject({ building: "Camden", wing: null, floorLabel: "2" });
  });

  it("leaves a saved Node alone when there was no stand-in", () => {
    const saved = node({ id: "real-1", building: null });
    expect(keepStandInLocation(undefined, saved)).toBe(saved);
  });

  it("puts a page saved from the page menu over the loaded value", () => {
    const loaded = [
      { floorId: "floor-1", pageIndex: 0, building: null, wing: null, floorLabel: null },
      { floorId: "floor-1", pageIndex: 1, building: "Old", wing: null, floorLabel: null },
    ];
    const merged = mergePageLocations(loaded, [{ floorId: "floor-1", pageIndex: 0, ...camden }]);
    expect(merged).toHaveLength(2);
    expect(merged.find((page) => page.pageIndex === 0)).toMatchObject(camden);
    expect(merged.find((page) => page.pageIndex === 1)?.building).toBe("Old");
    expect(mergePageLocations(loaded, [])).toBe(loaded);
  });
});
