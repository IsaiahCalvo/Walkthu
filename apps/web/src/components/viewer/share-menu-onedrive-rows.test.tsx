// @vitest-environment jsdom
// Stable polish pass (Dec 8): "Make a live Excel node list" and "Choose a
// location for live Excel" wore one icon, and the OneDrive rows used uneven
// words. One icon for one thing: choosing a place wears a folder. The words
// copy Survey's export menu ("Save PowerPoint to OneDrive / SharePoint").
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SyncNodeListWithExcel } from "./sync-node-list-with-excel";
import type { NodeSheetSync } from "./use-node-sheet-sync";

vi.mock("@/lib/use-web-feature", () => ({ useWebFeatureOn: () => true }));

afterEach(cleanup);

function sheet(): NodeSheetSync {
  return {
    link: null,
    state: { kind: "idle" } as NodeSheetSync["state"],
    live: false,
    needsAttention: false,
    run: vi.fn(async () => undefined), afterSignIn: vi.fn(async () => undefined), cancelSignIn: vi.fn(),
    stop: vi.fn(async () => undefined),
    chooseDestination: vi.fn(async () => ({ name: "x.xlsx", webUrl: null })),
    setLive: vi.fn(),
  };
}

describe("the Share menu's live Excel rows (#949)", () => {
  it("wear two different icons", () => {
    render(<SyncNodeListWithExcel sheet={sheet()} title="Plan" />);
    const make = screen.getByRole("menuitem", { name: "Make a live Excel node list" }).querySelector("svg")!;
    const choose = screen.getByRole("menuitem", { name: "Choose a location for live Excel" }).querySelector("svg")!;
    expect(make.getAttribute("data-icon")).toBe("sheet");
    expect(choose.getAttribute("data-icon")).toBe("folder-open");
  });
});

describe("the Save Excel row (#950)", () => {
  it("uses Survey's words for a save to OneDrive", async () => {
    const { SaveNodeListToOneDrive } = await import("./save-node-list-to-onedrive");
    render(<SaveNodeListToOneDrive walkthroughId="w1" />);
    expect(screen.getByRole("menuitem", { name: /Save Excel to OneDrive \/ SharePoint/ })).toBeTruthy();
  });
});
