// @vitest-environment jsdom

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { uploadFloorPlanToWalkthrough } from "@/lib/upload-flow";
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
});
