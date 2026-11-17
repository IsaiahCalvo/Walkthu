// @vitest-environment jsdom

import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const browseDrive = vi.fn();
vi.mock("@/utils/supabase/client", () => ({ createClient: () => ({}) }));
vi.mock("./microsoft-code-box", () => ({ MicrosoftCodeBox: () => null }));
vi.mock("@/lib/microsoft-drive", async (importActual) => ({
  ...(await importActual<typeof import("@/lib/microsoft-drive")>()),
  microsoftStatus: async () => ({ connected: true, email: "someone@example.com" }),
  browseDrive: (...args: unknown[]) => browseDrive(...args),
}));

import { OneDrivePicker } from "./onedrive-picker";

const file = (name: string, itemId: string) => ({ name, itemId, driveId: "d", size: 2048, where: "Team site" });

describe("OneDrivePicker", () => {
  afterEach(() => {
    cleanup();
    browseDrive.mockReset();
  });

  it("opens on Recent PDFs above the folders", async () => {
    browseDrive.mockImplementation(async (_client: unknown, request: { recent?: boolean }) =>
      request.recent
        ? { folders: [], places: [], files: [file("Level 2 plan.pdf", "r1")] }
        : { folders: ["Projects"], places: [], files: [] },
    );
    render(<OneDrivePicker onPicked={vi.fn()} onClose={vi.fn()} />);

    expect(await screen.findByText("Recent")).toBeTruthy();
    expect(screen.getByText("Level 2 plan.pdf")).toBeTruthy();
    expect(screen.getByText("Projects", { selector: "span" })).toBeTruthy();
    expect(browseDrive).toHaveBeenCalledWith(expect.anything(), { search: "", recent: true });
  });

  it("a refused Recent list leaves the folders", async () => {
    browseDrive.mockImplementation(async (_client: unknown, request: { recent?: boolean }) =>
      request.recent ? { error: "Search is off" } : { folders: ["Projects"], places: [], files: [] },
    );
    render(<OneDrivePicker onPicked={vi.fn()} onClose={vi.fn()} />);

    await waitFor(() => expect(browseDrive).toHaveBeenCalledTimes(2));
    expect(screen.getByText("Projects", { selector: "span" })).toBeTruthy();
    expect(screen.queryByText("Recent")).toBeNull();
  });
});
