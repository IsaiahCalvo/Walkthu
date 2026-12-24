import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireUser: vi.fn(),
  createClient: vi.fn(),
  getUser: vi.fn(),
  updateUser: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ requireUser: mocks.requireUser }));
vi.mock("@/utils/supabase/server", () => ({ createClient: mocks.createClient }));
vi.mock("@/lib/supabase-admin", () => ({ createSupabaseAdminClient: vi.fn() }));
vi.mock("@/lib/account-deletion", () => ({ deleteSuiteAccount: vi.fn() }));

import { updateAccountSettingsAction } from "./account-actions";
import { DEFAULT_USER_PREFERENCES } from "@/lib/user-preferences";

// #565: the Capture page turned auto-pause off. A General page loaded earlier
// still holds autoPause: true. Saving the name from it must not undo that.
const saved = { ...DEFAULT_USER_PREFERENCES, autoPause: false, studio: "Acme" };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireUser.mockResolvedValue({ id: "user-1", accountPlan: "free" });
  mocks.getUser.mockResolvedValue({
    data: { user: { id: "user-1", user_metadata: { display_name: "Pat", preferences: saved } } },
    error: null,
  });
  mocks.updateUser.mockImplementation(async ({ data }) => ({
    data: { user: { user_metadata: { display_name: "Pat", ...data } } },
    error: null,
  }));
  mocks.createClient.mockResolvedValue({
    auth: { getUser: mocks.getUser, updateUser: mocks.updateUser },
  });
});

describe("updateAccountSettingsAction with only some preferences", () => {
  it("keeps a preference the page did not send", async () => {
    await updateAccountSettingsAction({ displayName: "Sam", preferences: { studio: "New" } });
    const data = mocks.updateUser.mock.calls[0]![0].data;
    expect(data.display_name).toBe("Sam");
    expect(data.preferences).toMatchObject({ studio: "New", autoPause: false });
  });

  it("leaves the name alone when none is sent", async () => {
    await updateAccountSettingsAction({ preferences: { audioQuality: saved.audioQuality } });
    const data = mocks.updateUser.mock.calls[0]![0].data;
    expect(data).not.toHaveProperty("display_name");
    expect(data.preferences).toMatchObject({ studio: "Acme", autoPause: false });
  });

  it("saves the link time where Survey reads it, and only when it was picked", async () => {
    const result = await updateAccountSettingsAction({ preferences: { shareExpiry: "2 months" } });
    expect(mocks.updateUser.mock.calls[0]![0].data.guest_link_expiry).toBe("2 months");
    expect(result.ok && result.preferences.shareExpiry).toBe("2 months");
    await updateAccountSettingsAction({ preferences: { audioQuality: "high" } });
    expect(mocks.updateUser.mock.calls[1]![0].data).not.toHaveProperty("guest_link_expiry");
  });
});
