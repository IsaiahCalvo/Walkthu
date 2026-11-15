// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ViewerRailActions } from "./viewer-rail-actions";

vi.mock("./pdf-export-button", () => ({
  PdfExportButton: ({ mode }: { mode?: "download" | "print" }) => (
    <button type="button">{mode === "print" ? "Print" : "Download PDF"}</button>
  ),
}));

vi.mock("./share-modal", () => ({
  ShareModal: ({ open }: { open: boolean }) =>
    open ? <div role="dialog">Share dialog</div> : null,
}));

vi.mock("@/lib/release-channel", () => ({
  isWebFeatureOn: (key: string) => key === "page-grid",
}));

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  delete document.documentElement.dataset.pageGrid;
});

describe("ViewerRailActions", () => {
  it("opens one share menu with share and download choices", () => {
    render(
      <ViewerRailActions
        walkthroughId="777cbb40-4cf8-464e-8c50-34b9e9799ad4"
        title="Plan"
        floors={[]}
        activeFloorId={null}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Share or download" }));
    expect(screen.getByRole("button", { name: "Download PDF" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Print" })).toBeTruthy();

    fireEvent.click(
      screen.getByRole("menuitem", { name: "Share walkthrough" }),
    );
    expect(screen.getByRole("dialog").textContent).toBe("Share dialog");
  });

  it("offers the node list as a download", () => {
    render(
      <ViewerRailActions
        walkthroughId="w 1"
        title="Plan"
        floors={[]}
        activeFloorId={null}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Share or download" }));
    const link = screen.getByRole("menuitem", { name: "Download node list" });
    expect(link.getAttribute("href")).toBe("/api/walkthroughs/w%201/node-list");
    expect(link.hasAttribute("download")).toBe(true);
  });

  it("picks a page grid size in Nightly and draws it on every page", async () => {
    render(
      <ViewerRailActions
        walkthroughId="w"
        title="Plan"
        floors={[]}
        activeFloorId={null}
      />,
    );
    await act(async () => {});
    fireEvent.click(screen.getByRole("button", { name: "Page grid" }));
    fireEvent.click(screen.getByRole("menuitemradio", { name: /Fine/ }));
    expect(document.documentElement.dataset.pageGrid).toBe("on");
    expect(window.localStorage.getItem("walkthrough.pageGrid")).toBe("fine");
    fireEvent.click(screen.getByRole("button", { name: "Page grid" }));
    expect(
      screen.getByRole("menuitemradio", { name: /Fine/ }).getAttribute("aria-checked"),
    ).toBe("true");
    fireEvent.click(screen.getByRole("menuitemradio", { name: "No grid" }));
    expect(document.documentElement.dataset.pageGrid).toBeUndefined();
  });
});
