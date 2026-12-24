// @vitest-environment jsdom
// KAL-1005: a guest on an edit link was offered OneDrive and live Excel, which
// always failed: a guest has no account to connect them to.
import { cleanup, renderHook, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useCloudFilesOn } from "@/lib/use-cloud-files";
import { SaveToGoogleDriveItem } from "./save-to-google-drive-item";
import { SaveToOneDriveItem } from "./save-to-onedrive-item";

vi.mock("@/lib/use-web-feature", () => ({ useWebFeatureOn: () => true }));
const session = vi.hoisted(() => ({ user: { is_anonymous: false } }));
vi.mock("@/utils/supabase/client", () => ({
  createClient: () => ({ auth: { getSession: async () => ({ data: { session } }) } }),
}));

const props = { walkthroughId: "w", floors: [], activeFloorId: null, title: "Walk" };
const rows = () => render(<><SaveToOneDriveItem {...props} /><SaveToGoogleDriveItem {...props} /></>);

afterEach(cleanup);

it("offers the cloud rows to an account", async () => {
  const { result } = renderHook(() => useCloudFilesOn());
  await waitFor(() => expect(result.current).toBe(true));
  rows();
  expect(await screen.findByRole("menuitem", { name: "Save to OneDrive…" })).toBeTruthy();
  expect(screen.getByRole("menuitem", { name: "Save to Google Drive…" })).toBeTruthy();
});

it("hides them from a guest, from the first look once the session is known", async () => {
  session.user.is_anonymous = true;
  const { result } = renderHook(() => useCloudFilesOn());
  await waitFor(() => expect(result.current).toBe(false));
  rows();
  expect(screen.queryByRole("menuitem")).toBeNull();
});
