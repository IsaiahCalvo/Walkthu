import { describe, expect, it } from "vitest";
import { pagesFor, planCacheFilename } from "./planPages";

describe("plan raster cache", () => {
  const row = { id: "raster-id", source_asset_id: "source-id", storage_path: "floor/first-page.jpg" };

  it("keeps older offline indexes readable", () => {
    expect(planCacheFilename(pagesFor([row], "source-id")[0])).toBe("raster-id.jpg");
  });

  it("changes the filename when the same raster row is replaced", () => {
    const first = pagesFor([{ ...row, updated_at: "2026-12-04T10:00:00Z" }], "source-id")[0];
    const next = pagesFor([{ ...row, updated_at: "2026-12-04T11:00:00Z" }], "source-id")[0];
    expect(planCacheFilename(next)).not.toBe(planCacheFilename(first));
  });
});

it.each([undefined, "2026-12-04T10:00:00Z"])("keeps raster IDs inside the cache folder at revision %s", (updated_at) => {
  const name = planCacheFilename({ id: "../other\\page%2F", page: 0, storage_path: "page.jpg", updated_at });
  expect(name).toMatch(/^[A-Za-z0-9_-]+\.jpg$/);
});
