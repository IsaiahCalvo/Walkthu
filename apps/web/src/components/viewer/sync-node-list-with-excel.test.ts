import { describe, expect, it, vi } from "vitest";

vi.mock("@/components/upload/microsoft-code-box", () => ({ MicrosoftCodeBox: () => null }));
vi.mock("@/lib/use-web-feature", () => ({ useWebFeatureOn: () => true }));

import { syncSummaryLines } from "./sync-node-list-with-excel";

const link = { name: "Walk - nodes.xlsx", webUrl: null, lastSyncedAt: null };
const result = (extra: Partial<Parameters<typeof syncSummaryLines>[0]> = {}) => ({
  ok: true as const,
  link,
  broughtIn: 0,
  clashes: [],
  refused: [],
  keptRows: 0,
  ...extra,
});

describe("sync summary", () => {
  it("says what came in and what was kept, in plain words", () => {
    expect(syncSummaryLines(result({ broughtIn: 2, keptRows: 1 }), false)).toEqual([
      "Synced. 2 changes came in from Excel.",
      "1 row typed in Excel has no node and stays as typed.",
    ]);
    expect(syncSummaryLines(result({ keptRows: 3 }), false)[1]).toBe(
      "3 rows typed in Excel have no node and stay as typed.",
    );
  });

  it("names a cell changed on both sides", () => {
    expect(syncSummaryLines(result({ clashes: [{ node: "C-1-01", field: "Node" }] }), false)).toEqual([
      "Synced. Nothing new came in from Excel.",
      "C-1-01: Node changed in both. Walkthru's kept.",
    ]);
  });
});
