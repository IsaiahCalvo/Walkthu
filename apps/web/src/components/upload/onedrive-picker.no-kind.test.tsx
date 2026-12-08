// @vitest-environment jsdom

// #916: the picker sent kind "plan" on every driveBrowse, and Survey's live
// request check (sheetSync/service.js) allows only pdf, xlsx and vsdx, so
// Open from OneDrive or SharePoint always failed with "invalid_request".
// Survey's driveBrowse lists PDFs and Visio drawings with no kind at all.

import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

const browseDrive = vi.fn();
vi.mock("@/utils/supabase/client", () => ({ createClient: () => ({}) }));
vi.mock("./microsoft-code-box", () => ({ MicrosoftCodeBox: () => null }));
vi.mock("@/lib/microsoft-drive", async (importActual) => ({
  ...(await importActual<typeof import("@/lib/microsoft-drive")>()),
  microsoftStatus: async () => ({ connected: true, email: "someone@example.com" }),
  browseDrive: (...args: unknown[]) => browseDrive(...args),
}));

import { OneDrivePicker } from "./onedrive-picker";

afterEach(() => {
  cleanup();
  browseDrive.mockReset();
});

it("browses OneDrive with no kind Survey would refuse (#916)", async () => {
  browseDrive.mockResolvedValue({ folders: ["Projects"], places: [], files: [] });
  render(<OneDrivePicker onPicked={vi.fn()} onClose={vi.fn()} />);

  expect(await screen.findByText("Projects", { selector: "span" })).toBeTruthy();
  await waitFor(() => expect(browseDrive).toHaveBeenCalledTimes(2));
  for (const [, request] of browseDrive.mock.calls) {
    expect(request).not.toHaveProperty("kind");
  }
  expect(browseDrive).toHaveBeenCalledWith(expect.anything(), { folder: "" });
});
