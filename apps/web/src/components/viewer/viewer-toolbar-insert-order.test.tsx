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

describe("ViewerToolbar Insert row", () => {
  it("puts Image before Stamp, as Survey's Insert row does", () => {
    render(<ToolbarHarness />);
    fireEvent.click(screen.getByRole("button", { name: "Insert tools" }));
    const insertRow = screen.getByTestId("viewer-set-tools");
    const image = within(insertRow).getByRole("button", { name: "Add an image" });
    const stamp = within(insertRow).getByRole("button", { name: "Stamp tool" });
    expect(image.compareDocumentPosition(stamp) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});
