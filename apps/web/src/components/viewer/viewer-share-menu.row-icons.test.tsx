// @vitest-environment jsdom
// "Export Excel (.xlsx)" and "Export node list (.csv)" wore the same list icon
// (tester recheck of PR 930, Dec 8). One icon for one thing: a file wears its
// kind, as in Plot's menu, and the node list keeps the list.
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ViewerShareMenu } from "./viewer-share-menu";

vi.mock("./pdf-print-item", () => ({ PdfPrintItem: () => <button type="button" role="menuitem"><svg aria-hidden="true" />Print…</button> }));
vi.mock("./share-modal", () => ({ ShareModal: () => null }));

afterEach(cleanup);

function iconOf(name: string) {
  render(<ViewerShareMenu walkthroughId="w1" title="Plan" floors={[]} activeFloorId={null} />);
  fireEvent.click(screen.getByRole("button", { name: "Share or export" }));
  return screen.getByRole("menuitem", { name: name }).querySelector("svg")!;
}

describe("the Share menu's Excel and node list rows", () => {
  it("Export Excel wears a spreadsheet", () => {
    expect(iconOf("Export Excel (.xlsx)").getAttribute("data-icon")).toBe("file-spreadsheet");
  });

  it("Export node list (.csv) keeps an icon of its own", () => {
    const icon = iconOf("Export node list (.csv)");
    expect(icon).not.toBeNull();
    expect(icon.getAttribute("data-icon")).not.toBe("file-spreadsheet");
  });
});
