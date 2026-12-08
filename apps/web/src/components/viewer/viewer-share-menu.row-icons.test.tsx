// @vitest-environment jsdom
// "Download Excel (.xlsx)" and "Download node list" wore the same list icon
// (tester recheck of PR 930, Dec 8). One icon for one thing: a download row
// wears the download arrow, as "Download PowerPoint (.pptx)" does, and the
// node list keeps the list.
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ViewerShareMenu } from "./viewer-share-menu";

vi.mock("./pdf-export-button", () => ({
  PdfExportButton: () => <button type="button" role="menuitem">Download PDF</button>,
}));
vi.mock("./share-modal", () => ({ ShareModal: () => null }));

afterEach(cleanup);

function iconOf(name: string) {
  render(<ViewerShareMenu walkthroughId="w1" title="Plan" floors={[]} activeFloorId={null} />);
  fireEvent.click(screen.getByRole("button", { name: "Share or export" }));
  return screen.getByRole("menuitem", { name: name }).querySelector("svg")!;
}

describe("the Share menu's Excel and node list rows", () => {
  it("Download Excel wears the download arrow", () => {
    expect(iconOf("Download Excel (.xlsx)").getAttribute("data-icon")).toBe("download");
  });

  it("Download node list keeps an icon of its own", () => {
    const icon = iconOf("Download node list");
    expect(icon).not.toBeNull();
    expect(icon.getAttribute("data-icon")).not.toBe("download");
  });
});
