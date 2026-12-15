import { beforeEach, expect, it, vi } from "vitest";
import { confirmSignOut } from "./accountActions";

const mock = vi.hoisted(() => ({ signOut: vi.fn(), alert: vi.fn() }));
vi.mock("@/lib/supabase", () => ({ supabase: { auth: { signOut: mock.signOut } } }));
vi.mock("react-native", () => ({ Alert: { alert: mock.alert } }));
beforeEach(() => { vi.clearAllMocks(); });

it.each(["returned", "thrown"])("gives a useful error on a %s sign-out failure", async (failure) => {
  if (failure === "returned") mock.signOut.mockResolvedValueOnce({ error: new Error("offline") });
  else mock.signOut.mockRejectedValueOnce(new Error("offline"));
  confirmSignOut();
  expect(mock.signOut).not.toHaveBeenCalled();
  await mock.alert.mock.calls[0][2][1].onPress();
  expect(mock.signOut).toHaveBeenCalledOnce();
  expect(mock.alert).toHaveBeenLastCalledWith("Could not sign out", expect.stringContaining("try again"));
});
