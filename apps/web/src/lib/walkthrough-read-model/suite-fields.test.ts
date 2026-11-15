import { describe, expect, it } from "vitest";
import { mapSuiteFields, withSuiteFields } from "./suite-fields";
import type { NodeRecord } from "./types";

const node = (id: string): NodeRecord => ({
  id,
  floor_id: "floor-1",
  title: id,
  pageIndex: 0,
  xPct: 0.5,
  yPct: 0.5,
  updated_at: "2026-11-15T00:00:00Z",
});

describe("suite fields read model", () => {
  it("maps node and page rows to camelCase records", () => {
    const fields = mapSuiteFields(
      [
        {
          id: "node-1",
          suite_device_id: "node-1",
          building: "HP 20",
          wing: null,
          floor_label: "Level 2",
          location: "Kitchen",
        },
      ],
      [{ floor_id: "floor-1", page_index: 0, building: "HP 20", wing: null, floor_label: "Level 2" }],
    );
    expect(fields.nodeFields["node-1"]).toEqual({
      suiteDeviceId: "node-1",
      building: "HP 20",
      wing: null,
      floorLabel: "Level 2",
      location: "Kitchen",
    });
    expect(fields.pageLocations).toEqual([
      { floorId: "floor-1", pageIndex: 0, building: "HP 20", wing: null, floorLabel: "Level 2" },
    ]);
  });

  it("leaves nodes without suite rows unchanged (old rows keep working)", () => {
    const fields = mapSuiteFields(
      [{ id: "node-1", suite_device_id: null, building: null, wing: null, floor_label: null, location: "Roof" }],
      [],
    );
    const [withFields, without] = withSuiteFields([node("node-1"), node("node-2")], fields.nodeFields);
    expect(withFields?.location).toBe("Roof");
    expect(without).toEqual(node("node-2"));
  });
});
