// @vitest-environment jsdom

// #919: the "Filter this location" box was full width with side margins, so
// it ran 17 px past the dialog's edge. The inset now sits on a wrapper.

import { cleanup, render, screen } from "@testing-library/react";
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

it("keeps the filter box inside the dialog (#919)", async () => {
  browseDrive.mockResolvedValue({ folders: ["Projects"], places: [], files: [] });
  render(<OneDrivePicker onPicked={vi.fn()} onClose={vi.fn()} />);

  const filter = await screen.findByLabelText("Filter this location");
  expect(filter.className).toContain("w-full");
  expect(filter.className).not.toMatch(/(^|\s)m[xlr]-/);
  expect(filter.parentElement?.className).toContain("px-[18px]");
});

it("keeps one height while a folder opens (KAL-977)", async () => {
  browseDrive.mockResolvedValue({ folders: ["Projects"], places: [], files: [] });
  render(<OneDrivePicker onPicked={vi.fn()} onClose={vi.fn()} />);
  const size = () => /(?:^|\s)h-\[[^\]]+\]/.exec(screen.getByRole("dialog").className)?.[0];
  const opening = size();
  await screen.findByLabelText("Filter this location");
  expect(opening).toBeTruthy();
  expect(size()).toBe(opening);
});
