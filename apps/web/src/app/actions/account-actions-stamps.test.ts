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

import { saveCustomStampsAction, updateAccountSettingsAction } from "./account-actions";
import { DEFAULT_USER_PREFERENCES } from "@/lib/user-preferences";

const saved = { ...DEFAULT_USER_PREFERENCES, studio: "Acme", customStamps: ["CAMERA 1"] };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireUser.mockResolvedValue({ id: "user-1", accountPlan: "free" });
  mocks.getUser.mockResolvedValue({
    data: { user: { id: "user-1", user_metadata: { preferences: saved } } },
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

describe("saveCustomStampsAction", () => {
  it("saves cleaned stamp words and keeps every other preference", async () => {
    const result = await saveCustomStampsAction(["  Card  reader ", "card reader", "", "X".repeat(41), "NVR"]);
    expect(mocks.updateUser).toHaveBeenCalledWith({
      data: { preferences: { ...saved, customStamps: ["Card reader", "NVR"] } },
    });
    expect(result).toEqual({ ok: true, preferences: { ...saved, customStamps: ["Card reader", "NVR"] } });
  });

  it("reports a failed save", async () => {
    mocks.updateUser.mockResolvedValue({ data: null, error: { message: "nope" } });
    expect(await saveCustomStampsAction(["A"])).toEqual({ ok: false, reason: "Could not save your stamps. Try again." });
  });
});

describe("updateAccountSettingsAction", () => {
  it("keeps the saved stamp words, whatever the settings form sends", async () => {
    await updateAccountSettingsAction({
      displayName: "Pat",
      preferences: { ...saved, studio: "New", customStamps: [] },
    });
    expect(mocks.updateUser.mock.calls[0]![0].data.preferences).toMatchObject({
      studio: "New",
      customStamps: ["CAMERA 1"],
    });
  });
});
