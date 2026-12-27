// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useState } from "react";

vi.mock("@/lib/use-web-feature", () => ({ useWebFeatureOn: () => true }));

import { ViewerToolbar, type ToolId } from "./viewer-toolbar";
import { ViewerActiveStateProvider } from "./viewer-active-state";

function ToolbarHarness() {
  const [activeTool, setActiveTool] = useState<ToolId>("pan");
  return (
    <ViewerActiveStateProvider value={{ walkthroughId: "walk-1", isActive: true }}>
      <ViewerToolbar activeTool={activeTool} onToolChange={setActiveTool} />
    </ViewerActiveStateProvider>
  );
}

afterEach(cleanup);

const dropped = vi.hoisted(() => vi.fn());
vi.mock("./selection/replace-mark-selection", () => ({ replaceMarkSelection: dropped }));

describe("ViewerToolbar Insert row", () => {
  it.each(["Stamp", "Signature"])("%s lets go of the picked mark, whose bar would lie over the card", (name) => {
    dropped.mockClear();
    render(<ToolbarHarness />);
    fireEvent.click(screen.getByRole("button", { name: "Insert" }));
    fireEvent.click(within(screen.getByTestId("viewer-set-tools")).getByRole("button", { name }));
    expect(dropped).toHaveBeenCalledWith("walk-1", { nativeIds: [] });
  });

  it("puts Image before Stamp, as Survey's Insert row does", () => {
    render(<ToolbarHarness />);
    fireEvent.click(screen.getByRole("button", { name: "Insert" }));
    const insertRow = screen.getByTestId("viewer-set-tools");
    const image = within(insertRow).getByRole("button", { name: "Image" });
    const stamp = within(insertRow).getByRole("button", { name: "Stamp" });
    expect(image.compareDocumentPosition(stamp) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});
