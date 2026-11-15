import { describe, expect, it } from "vitest";
import { drawingVersionsFromAssets, pagesInUseMessage } from "./drawing-revisions";

const row = (id: string, version: number, created = `2026-11-${10 + version}T00:00:00Z`) => ({
  id,
  version,
  format: "pdf",
  original_filename: `${id}.pdf`,
  created_at: created,
});

describe("drawingVersionsFromAssets", () => {
  it("lists the current file and the ones it replaced, newest first", () => {
    const versions = drawingVersionsFromAssets([row("a", 1), row("c", 3), row("b", 2)], "c");
    expect(versions.map((v) => [v.assetId, v.version, v.current])).toEqual([
      ["c", 3, true],
      ["b", 2, false],
      ["a", 1, false],
    ]);
  });

  it("leaves out an upload still in progress", () => {
    const versions = drawingVersionsFromAssets([row("a", 1), row("b", 2)], "a");
    expect(versions.map((v) => v.assetId)).toEqual(["a"]);
  });

  it("is empty when the current file isn't in the list", () => {
    expect(drawingVersionsFromAssets([row("a", 1)], "x")).toEqual([]);
  });
});

describe("pagesInUseMessage", () => {
  it("names the pages in plain numbers", () => {
    expect(pagesInUseMessage(3, [3])).toContain("has 3 pages, but nodes, annotations or copied pages use page 4");
    expect(pagesInUseMessage(1, [1, 2])).toContain("has 1 page, but nodes, annotations or copied pages use pages 2 and 3");
    expect(pagesInUseMessage(2, [2, 3, 4, 5, 6, 7])).toContain("pages 3, 4, 5, 6 and 7 and more");
  });
});
