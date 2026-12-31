// @vitest-environment jsdom
// #900 and #730: the Share menu was one flat list of 14 rows, some with an
// icon and some without, in a 224px box that wrapped its longer labels. Its
// groups now sit after a thin line, in the one order all three apps share
// (KAL-1001), every row has an icon so the words line up, and the menu is as
// wide as its longest row.
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { FloorRecord } from "@/lib/walkthroughs";
import { ViewerActiveStateProvider } from "./viewer-active-state";
import { ViewerModeProvider } from "./viewer-mode";
import { ViewerShareMenu } from "./viewer-share-menu";

vi.mock("./pdf-print-item", () => ({ PdfPrintItem: () => <button type="button" role="menuitem"><svg aria-hidden="true" />Print…</button> }));

vi.mock("./share-modal", () => ({
  ShareModal: () => null,
}));

let cloudsOn = true;
vi.mock("@/lib/use-web-feature", () => ({ useWebFeatureOn: () => cloudsOn }));

const pdfFloors = [{
  id: "f1", name: "L1", level_index: 0, active_asset_id: "a1",
  floor_assets: [{ id: "a1", format: "pdf", storage_path: "floors/a", original_filename: "a.pdf" }],
}] as unknown as FloorRecord[];

afterEach(() => {
  cleanup();
  cloudsOn = true;
});

function openMenu() {
  render(<ViewerShareMenu walkthroughId="w1" title="Plan" floors={[]} activeFloorId={null} />);
  fireEvent.click(screen.getByRole("button", { name: "Share or export" }));
  return screen.getByRole("menu", { name: "Share or export" });
}

describe("the Share menu's groups", () => {
  const rows = (menu: HTMLElement) =>
    Array.from(menu.querySelectorAll('[role="menuitem"], [role="separator"]')).map((el) =>
      el.getAttribute("role") === "separator" ? "|" : (el.textContent ?? "").trim(),
    );

  it("has one order in all three apps: share, send, the files, the clouds, the job file", () => {
    render(
      <ViewerActiveStateProvider value={{ walkthroughId: "w1", isActive: true }}>
        <ViewerShareMenu walkthroughId="w1" title="Plan" floors={pdfFloors} activeFloorId="f1" />
      </ViewerActiveStateProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Share or export" }));
    expect(rows(screen.getByRole("menu", { name: "Share or export" }))).toEqual([
      "Invite people or copy link…", "|",
      "Send to Survey", "Send to Plot", "|",
      "Export PDF…", "Print…", "Export PowerPoint (.pptx)", "Export Excel (.xlsx)", "Export node list (.csv)", "|",
      "Save to OneDrive…", "Save to Google Drive…", "|",
      "Save a copy of this document",
    ]);
  });

  it("says sharing needs an account for a file with none, over what works now", () => {
    render(
      <ViewerModeProvider value={{ mode: "edit", deviceFile: true }}>
        <ViewerShareMenu walkthroughId="w1" title="Plan" floors={[]} activeFloorId={null} />
      </ViewerModeProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Share or export" }));
    expect(rows(screen.getByRole("menu"))).toEqual(["Invite people or copy link…Needs an account", "|", "Print…", "Export PowerPoint (.pptx)"]);
  });

  it("hides the line over the clouds when they are off", () => {
    cloudsOn = false;
    const menu = openMenu();
    expect(menu.querySelector("[data-share-menu-group]")!.childElementCount).toBe(0);
    expect(menu.querySelector("[data-share-menu-group]")!.previousElementSibling!.className).toContain("has-[+[data-share-menu-group]:empty]:hidden");
  });

  it("gives every row an icon, so the words line up", () => {
    const menu = openMenu();
    for (const row of menu.querySelectorAll('[role="menuitem"]')) {
      expect(row.querySelector("svg, img"), (row.textContent ?? "").trim()).not.toBeNull();
    }
    expect(screen.getByRole("menuitem", { name: "Send to Survey" }).querySelector('[data-icon="survey-app"]')).not.toBeNull();
    expect(screen.getByRole("menuitem", { name: "Send to Plot" }).querySelector('[data-icon="plot-app"]')).not.toBeNull();
  });

  it("is as wide as its longest row, never wider than the screen", () => {
    const menu = openMenu();
    expect(menu.className).toContain("w-max");
    expect(menu.className).toContain("min-w-56");
    expect(menu.className).toContain("max-w-[min(22rem,calc(100vw-16px))]");
    expect(menu.className).not.toMatch(/(^|\s)w-56(\s|$)/);
  });

  describe("for someone who is not its owner (KAL-1001)", () => {
    const menuFor = (mode: Parameters<typeof ViewerModeProvider>[0]["value"]) => {
      render(
        <ViewerModeProvider value={mode}>
          <ViewerActiveStateProvider value={{ walkthroughId: "w1", isActive: true }}>
            <ViewerShareMenu walkthroughId="w1" title="Plan" floors={pdfFloors} activeFloorId="f1" />
          </ViewerActiveStateProvider>
        </ViewerModeProvider>,
      );
      fireEvent.click(screen.getByRole("button", { name: "Share or export" }));
      return rows(screen.getByRole("menu", { name: "Share or export" })).filter((row) => row !== "|");
    };

    it("exports and prints with an invite, and never shares, sends, copies or saves back", () => {
      const list = menuFor({ mode: "readonly", invite: true });
      expect(list.slice(0, 5)).toEqual(["Export PDF…", "Print…", "Export PowerPoint (.pptx)", "Export Excel (.xlsx)", "Export node list (.csv)"]);
      expect(list.join(" ")).not.toMatch(/Invite people or copy link…|Send to|job file|Sync|Excel on|Save back/);
    });

    it("sends the document on with an invite to edit, and leaves who it is shared with to its owner", () => {
      const list = menuFor({ mode: "edit", editInvite: true });
      expect(list.slice(0, 3)).toEqual(["Invite people or copy link…", "Send to Survey", "Send to Plot"]);
      expect(list.at(-1)).toBe("Save a copy of this document");
      const invite = screen.getByRole("menuitem", { name: "Invite people or copy link…" });
      expect(invite.getAttribute("aria-disabled")).toBe("true");
      fireEvent.click(invite);
      // It only says why: the menu stays and no window opens.
      expect(screen.getByRole("menu", { name: "Share or export" })).toBeTruthy();
      expect(screen.queryByRole("dialog")).toBeNull();
    });

    it("exports and prints on a public link, with nothing that needs an account", () => {
      expect(menuFor({ mode: "readonly", sharedLink: { id: "w1" } as never })).toEqual(["Export PDF…", "Print…"]);
    });

    it("keeps every row on a locked document you own", () => {
      expect(menuFor({ mode: "readonly", locked: true })[0]).toBe("Invite people or copy link…");
    });
  });
});
