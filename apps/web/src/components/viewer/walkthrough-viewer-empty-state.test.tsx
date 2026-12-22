// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { uploadFloorPlanToWalkthrough } from "@/lib/upload-flow";
import { ViewerModeProvider } from "./viewer-mode";
import { WalkthroughViewerEmptyState } from "./walkthrough-viewer-empty-state";

vi.mock("@/lib/upload-flow", () => ({
  uploadFloorPlanToWalkthrough: vi.fn(),
}));

describe("WalkthroughViewerEmptyState", () => {
  it("routes PDF selection through the persisted-preview upload flow", async () => {
    vi.mocked(uploadFloorPlanToWalkthrough).mockResolvedValue({
      ok: false,
      reason: "fixture stop",
      code: "server",
    });
    render(<WalkthroughViewerEmptyState walkthroughId="walkthrough-1" />);
    const input = screen.getByLabelText("Choose a floor plan");
    const file = new File(["%PDF-1.7"], "plan.pdf", {
      type: "application/pdf",
    });

    fireEvent.change(input, { target: { files: [file] } });

    await waitFor(() =>
      expect(uploadFloorPlanToWalkthrough).toHaveBeenCalledWith({
        walkthroughId: "walkthrough-1",
        floorName: "Floor 1",
        levelIndex: 0,
        file,
        onProgress: expect.any(Function),
      }),
    );
    expect(input.getAttribute("accept")).toContain("application/pdf");
    expect((await screen.findByRole("alert")).textContent).toContain(
      "fixture stop",
    );
  });

  // A shared link or a Viewer invite has nothing to add or delete (#1034).
  it("offers no plan to add and no delete to a reader", () => {
    cleanup();
    render(
      <ViewerModeProvider value={{ mode: "readonly" }}>
        <WalkthroughViewerEmptyState walkthroughId="walkthrough-1" />
      </ViewerModeProvider>,
    );
    expect(screen.getByText("It has no plan yet.")).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByLabelText("Choose a floor plan")).toBeNull();
    expect(screen.queryByText(/delete/i)).toBeNull();
  });
});
