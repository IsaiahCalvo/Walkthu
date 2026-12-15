// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ImageRenderer } from "./image-renderer";
import { AssetCanvas } from "./asset-canvas";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("keeps the image page in place on failure and clears the notice on recovery", () => {
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
  render(<ImageRenderer signedUrl="/asset.jpg?token=private" alt="Plan" format="jpeg" width={800} height={400} />);
  const image = screen.getByTestId("image-renderer");
  fireEvent.error(image);
  const alert = screen.getByRole("alert").textContent;
  expect(alert).toContain("Reconnect and reopen the drawing");
  expect(alert).not.toContain("private");
  expect(screen.getByTestId("image-shimmer").getAttribute("width")).toBe("800");
  fireEvent.load(image);
  expect(screen.queryByRole("alert")).toBeNull();
});

it("shows recovery instructions when an HEIC page cannot be fetched", async () => {
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
  render(<ImageRenderer signedUrl="/asset.heic" alt="Plan" format="heic" />);
  expect((await screen.findByRole("alert")).textContent).toContain("Reconnect and reopen the drawing");
});

it("explains how to recover from a missing asset link without displaying a URL", () => {
  render(
    <AssetCanvas
      floorId="floor" scale={1} activeTool="select" onPagesLoaded={vi.fn()}
      asset={{ id: "1", format: "pdf", kind: "floor_plan", width: 800, height: 400,
        storage_path: "private", original_filename: "Plan.pdf" }}
    />,
  );
  expect(screen.getByRole("alert").textContent).toContain("reopen the drawing");
});
