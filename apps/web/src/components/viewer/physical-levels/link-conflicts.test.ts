import { describe, expect, it } from "vitest";
import type { LinkPage, PageLink } from "@/lib/indoor-page-links";
import { conflictingLevelPages } from "./link-conflicts";
describe("preserved page groups with physical conflicts", () => {
  it("reports a known contradiction through unassigned sheets without deleting edges", () => {
    const pages: LinkPage[] = ["a", "b", "c"].map((key, i) => ({ key, floorId: key, assetId: key, pageIndex: 0, title: key, sheetNumber: i + 1, physicalFloorId: i === 1 ? null : key, physicalFloorLabel: null }));
    const links: PageLink[] = [{ from: "a", to: "b", side: "right", fromAssetId: "a", toAssetId: "b", status: "pending-floor" }, { from: "b", to: "c", side: "right", fromAssetId: "b", toAssetId: "c", status: "pending-floor" }];
    expect([...conflictingLevelPages(pages, links)]).toEqual(["a", "b", "c"]); expect(links).toHaveLength(2);
    expect(conflictingLevelPages(pages, links.slice(0, 1)).size).toBe(0);
    expect(conflictingLevelPages(pages.map(p => ({ ...p, physicalFloorId: p.physicalFloorId ? "same" : null })), links).size).toBe(0);
  });
});
