// @vitest-environment jsdom

// KAL-907 round 5: the row menu's glyphs are Survey's (utils/menuItems.js
// menuIconFor): Send rows draw none (their slot stays, so the words line
// up), Move and Copy to project share Survey's moveTo, and every other row
// has its own glyph.

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { WalkthroughCardMenu } from "./walkthrough-card-menu";

afterEach(cleanup);

it("draws Survey's glyph on each row, none on the Send rows", () => {
  render(
    <WalkthroughCardMenu
      menu={{ walkthroughId: "w", x: 10, y: 10, touch: false }}
      extras={["download", "labels", "clipboard-copy", "paste"]}
      onAction={vi.fn()}
      onClose={vi.fn()}
    />,
  );
  const row = (name: string) => screen.getByRole("menuitem", { name });
  for (const name of ["Send to Survey", "Send to Plot"]) {
    expect(row(name).querySelector("svg")).toBeNull();
    expect(row(name).firstElementChild?.tagName).toBe("SPAN");
  }
  const glyph = (name: string) => row(name).querySelector("svg")?.getAttribute("data-home-icon");
  expect(glyph("Rename")).toBe("edit");
  expect(glyph("Copy")).toBe("copy");
  expect(glyph("Paste")).toBe("paste");
  expect(glyph("Add label…")).toBe("tag");
  expect(glyph("Download")).toBe("download");
  expect(glyph("Share")).toBe("share");
  expect(glyph("Move to project…")).toBe("moveTo");
  expect(glyph("Copy to project…")).toBe("moveTo");
  expect(glyph("Delete forever…")).toBe("trash");
});
