// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { FloorRecord } from "@/lib/walkthroughs";
import { ViewerShareMenu } from "./viewer-share-menu";

const starts = vi.fn();
vi.mock("./pdf-export-button", () => ({
  PdfExportButton: ({ mode = "download", startNow }: { mode?: string; startNow?: boolean }) => {
    if (startNow) starts(mode);
    return null;
  },
}));
vi.mock("./share-modal", () => ({ ShareModal: () => null }));
afterEach(() => { cleanup(); starts.mockClear(); });

const floor = (format: string) => [{
  id: "floor-1", name: "L1", level_index: 0, active_asset_id: "asset-1",
  floor_assets: [{ id: "asset-1", format, storage_path: "floors/a", original_filename: "a" }],
}] as unknown as FloorRecord[];
const menu = (format: string) => (
  <ViewerShareMenu walkthroughId="walk" title="Test" floors={floor(format)} activeFloorId="floor-1" />
);

it("prints the marked-up plan on Ctrl+P and Cmd+P, not the app round it (#1059)", () => {
  render(menu("pdf"));
  expect(fireEvent.keyDown(window, { key: "p" })).toBe(true);
  expect(starts).not.toHaveBeenCalled();
  expect(fireEvent.keyDown(window, { key: "p", ctrlKey: true })).toBe(false);
  expect(screen.getByRole("menu", { name: "Share or export" })).toBeTruthy();
  expect(new Set(starts.mock.calls.flat())).toEqual(new Set(["print"]));

  cleanup();
  starts.mockClear();
  render(menu("pdf"));
  expect(fireEvent.keyDown(window, { key: "P", metaKey: true })).toBe(false);
  expect(starts).toHaveBeenCalledWith("print");
});

it("leaves the browser's own print on a page with no PDF, and on a hidden walk", () => {
  render(menu("image"));
  expect(fireEvent.keyDown(window, { key: "p", ctrlKey: true })).toBe(true);
  cleanup();
  render(<div hidden>{menu("pdf")}</div>);
  expect(fireEvent.keyDown(window, { key: "p", ctrlKey: true })).toBe(true);
  expect(starts).not.toHaveBeenCalled();
});
