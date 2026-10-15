import { describe, expect, it } from "vitest";
import {
  DEMO_PAGES,
  demoLinks,
} from "@/components/dev/indoor-page-links/fixtures";
import {
  connectPageSide,
  neighborAt,
  OPPOSITE_SIDE,
  PAGE_SIDES,
  retainCurrentPageLinks,
  reviewPageLink,
  unlinkPageSide,
} from "./indoor-page-links";

const [nw, ne, sw, se, upstairs, unknown] = DEMO_PAGES;
describe("document page adjacency", () => {
  it.each(PAGE_SIDES)(
    "creates a reciprocal %s edge without two mutable records",
    (side) => {
      const links = connectPageSide(DEMO_PAGES, [], nw.key, side, ne.key);
      expect(links).toHaveLength(1);
      expect(neighborAt(links, nw.key, side)?.key).toBe(ne.key);
      expect(neighborAt(links, ne.key, OPPOSITE_SIDE[side])?.key).toBe(nw.key);
    },
  );
  it("supports the complete four-quadrant loop from every direction", () => {
    const links = demoLinks(true);
    expect(links).toHaveLength(4);
    expect(neighborAt(links, nw.key, "right")?.key).toBe(ne.key);
    expect(neighborAt(links, ne.key, "bottom")?.key).toBe(se.key);
    expect(neighborAt(links, se.key, "left")?.key).toBe(sw.key);
    expect(neighborAt(links, sw.key, "top")?.key).toBe(nw.key);
  });
  it("rejects self-links and duplicate connections on another side", () => {
    expect(() =>
      connectPageSide(DEMO_PAGES, [], nw.key, "right", nw.key),
    ).toThrow("itself");
    expect(() =>
      connectPageSide(DEMO_PAGES, demoLinks(), nw.key, "bottom", ne.key),
    ).toThrow("another side");
    expect(
      reviewPageLink(DEMO_PAGES, demoLinks(), ne.key, "left", nw.key).existing,
    ).toBe(true);
  });
  it("requires explicit replacement and removes both displaced reciprocals atomically", () => {
    let links = connectPageSide(DEMO_PAGES, [], nw.key, "right", ne.key);
    links = connectPageSide(DEMO_PAGES, links, sw.key, "right", se.key);
    const original = [...links];
    const review = reviewPageLink(DEMO_PAGES, links, nw.key, "right", se.key);
    expect(review.displaced).toHaveLength(2);
    expect(() =>
      connectPageSide(DEMO_PAGES, links, nw.key, "right", se.key),
    ).toThrow("Confirm replacement");
    expect(links).toEqual(original);
    const replaced = connectPageSide(
      DEMO_PAGES,
      links,
      nw.key,
      "right",
      se.key,
      { replace: true },
    );
    expect(replaced).toHaveLength(1);
    expect(neighborAt(replaced, ne.key, "left")).toBeNull();
    expect(neighborAt(replaced, sw.key, "right")).toBeNull();
    expect(neighborAt(replaced, se.key, "left")?.key).toBe(nw.key);
  });
  it("unlinks both directions while preserving unrelated edges", () => {
    const result = unlinkPageSide(demoLinks(true), ne.key, "left");
    expect(result).toHaveLength(3);
    expect(neighborAt(result, nw.key, "right")).toBeNull();
    expect(neighborAt(result, ne.key, "left")).toBeNull();
    expect(neighborAt(result, ne.key, "bottom")?.key).toBe(se.key);
  });
  it("rejects an inconsistent cycle while accepting a consistent closing edge", () => {
    let links = demoLinks();
    links = connectPageSide(DEMO_PAGES, links, se.key, "left", sw.key);
    expect(
      reviewPageLink(DEMO_PAGES, links, nw.key, "top", sw.key).reason,
    ).toContain("contradict");
    expect(
      reviewPageLink(DEMO_PAGES, links, nw.key, "bottom", sw.key).allowed,
    ).toBe(true);
  });
  it("blocks known floor mismatches but marks missing physical grouping pending", () => {
    expect(
      reviewPageLink(DEMO_PAGES, [], nw.key, "right", upstairs.key).reason,
    ).toContain("Different physical floor");
    const result = connectPageSide(
      DEMO_PAGES,
      [],
      nw.key,
      "bottom",
      unknown.key,
    );
    expect(result[0].status).toBe("pending-floor");
    expect(result[0].fromAssetId).toBe(nw.assetId);
  });
  it("prevents an unknown page bridging incompatible known floors without inferring its identity", () => {
    const links = connectPageSide(DEMO_PAGES, [], nw.key, "right", unknown.key);
    expect(
      reviewPageLink(DEMO_PAGES, links, unknown.key, "bottom", upstairs.key)
        .reason,
    ).toContain("different confirmed physical floors");
    expect(unknown.physicalFloorId).toBeNull();
    // Replacing the old edge removes that component before checking the new one.
    const replaced = connectPageSide(
      DEMO_PAGES,
      links,
      unknown.key,
      "left",
      upstairs.key,
      { replace: true },
    );
    expect(replaced).toHaveLength(1);
    expect(replaced[0].status).toBe("pending-floor");
    expect(neighborAt(replaced, nw.key, "right")).toBeNull();
  });
  it("invalidates both directions after an asset replacement and allows a new loop", () => {
    const links = demoLinks(true);
    const pages = DEMO_PAGES.map((p) =>
      p.key === nw.key ? { ...p, assetId: "revised-plan" } : p,
    );
    expect(
      reviewPageLink(pages, links, nw.key, "right", ne.key).reason,
    ).toContain("revision changed");
    const current = retainCurrentPageLinks(pages, links);
    expect(current).toHaveLength(2);
    expect(neighborAt(current, ne.key, "left")).toBeNull();
    expect(neighborAt(current, sw.key, "top")).toBeNull();
    const restored = connectPageSide(
      pages,
      connectPageSide(pages, current, nw.key, "right", ne.key),
      nw.key,
      "bottom",
      sw.key,
    );
    expect(restored).toHaveLength(4);
  });
  it("drops links to removed pages and rejects unavailable targets", () => {
    expect(
      retainCurrentPageLinks(
        DEMO_PAGES.filter((p) => p.key !== ne.key),
        demoLinks(),
      ),
    ).toEqual([]);
    expect(() =>
      connectPageSide(DEMO_PAGES, [], nw.key, "right", "deleted:0"),
    ).toThrow("no longer available");
  });
});
