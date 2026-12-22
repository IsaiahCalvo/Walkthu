// @vitest-environment jsdom
// #900 and #730: the Share menu was one flat list of 14 rows, some with an
// icon and some without, in a 224px box that wrapped its longer labels. Its
// groups now sit after a thin line, as in Survey's export menu, every row has
// an icon so the words line up, and the menu is as wide as its longest row.
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ViewerModeProvider } from "./viewer-mode";
import { ViewerShareMenu } from "./viewer-share-menu";

vi.mock("./pdf-export-button", () => ({
  PdfExportButton: ({ mode }: { mode?: "download" | "print" }) => (
    <button type="button" role="menuitem">
      <svg aria-hidden="true" />
      {mode === "print" ? "Print" : "Download PDF"}
    </button>
  ),
}));

vi.mock("./share-modal", () => ({
  ShareModal: () => null,
}));

afterEach(cleanup);

function openMenu() {
  render(<ViewerShareMenu walkthroughId="w1" title="Plan" floors={[]} activeFloorId={null} />);
  fireEvent.click(screen.getByRole("button", { name: "Share or export" }));
  return screen.getByRole("menu", { name: "Share or export" });
}

describe("the Share menu's groups", () => {
  it("puts a line between share, the PDF, PowerPoint, the node list and Send to", () => {
    const menu = openMenu();
    const order = Array.from(menu.querySelectorAll('[role="menuitem"], [role="separator"]')).map((el) =>
      el.getAttribute("role") === "separator" ? "|" : (el.textContent ?? "").trim(),
    );
    const at = (name: string) => order.indexOf(name);
    expect(order[0]).toBe("Share walkthrough");
    expect(order[1]).toBe("|");
    expect(order[at("Download PowerPoint (.pptx)") - 1]).toBe("|");
    expect(order[at("Download Excel (.xlsx)") - 1]).toBe("|");
    expect(order[at("Send to Plot") - 1]).toBe("|");
    // Never two lines in a row, and never one at either end.
    expect(order.join(",")).not.toContain("|,|");
    expect(order[order.length - 1]).not.toBe("|");
  });

  it("puts what works first for a file with no account, and says sharing needs one (#739)", () => {
    render(
      <ViewerModeProvider value={{ mode: "edit", deviceFile: true }}>
        <ViewerShareMenu walkthroughId="w1" title="Plan" floors={[]} activeFloorId={null} />
      </ViewerModeProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Share or export" }));
    const rows = Array.from(
      screen.getByRole("menu").querySelectorAll('[role="menuitem"], [role="separator"]'),
    ).map((el) => (el.getAttribute("role") === "separator" ? "|" : (el.textContent ?? "").trim()));
    expect(rows).toEqual(["Download PDF", "Print", "|", "Share walkthroughNeeds an account"]);
  });

  it("gives every row an icon, so the words line up", () => {
    const menu = openMenu();
    for (const row of menu.querySelectorAll('[role="menuitem"]')) {
      expect(row.querySelector("svg"), (row.textContent ?? "").trim()).not.toBeNull();
    }
    expect(screen.getByRole("menuitem", { name: "Send to Survey" }).querySelector('[data-icon="clipboard-check"]')).not.toBeNull();
    expect(screen.getByRole("menuitem", { name: "Send to Plot" }).querySelector('[data-icon="drafting-compass"]')).not.toBeNull();
  });

  it("is as wide as its longest row, never wider than the screen", () => {
    const menu = openMenu();
    expect(menu.className).toContain("w-max");
    expect(menu.className).toContain("min-w-56");
    expect(menu.className).toContain("max-w-[min(22rem,calc(100vw-16px))]");
    expect(menu.className).not.toMatch(/(^|\s)w-56(\s|$)/);
  });
});
