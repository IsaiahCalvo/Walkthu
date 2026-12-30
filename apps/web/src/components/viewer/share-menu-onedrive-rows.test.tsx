// @vitest-environment jsdom
// KAL-1071: the live Excel list is one row with one name, Plot's too. With no
// workbook yet it asks where to keep a new one; with one, it syncs.
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SyncNodeListWithExcel } from "./sync-node-list-with-excel";
import type { NodeSheetSync } from "./use-node-sheet-sync";

vi.mock("@/components/upload/onedrive-save-dialog", () => ({ OneDriveSaveDialog: ({ heading }: { heading: string }) => <p>{heading}</p> }));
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

describe("the Share menu's live Excel row", () => {
  it("asks where to keep a new workbook when there is none", async () => {
    const without = sheet();
    render(<SyncNodeListWithExcel sheet={without} title="Plan" />);
    expect(screen.getAllByRole("menuitem").map((row) => row.textContent)).toEqual(["Sync Excel workbook"]);
    fireEvent.click(screen.getByRole("menuitem"));
    expect(await screen.findByText("Create a live Excel workbook")).toBeTruthy();
    expect(without.run).not.toHaveBeenCalled();
  });

  it("syncs the workbook it has", () => {
    const linked = { ...sheet(), link: { name: "Plan - nodes.xlsx", webUrl: null, lastSyncedAt: null } as NodeSheetSync["link"] };
    render(<SyncNodeListWithExcel sheet={linked} title="Plan" />);
    fireEvent.click(screen.getByRole("menuitem", { name: "Sync Excel workbook" }));
    expect(linked.run).toHaveBeenCalledWith(false);
    expect(screen.queryByText("Create a live Excel workbook")).toBeNull();
  });
});
