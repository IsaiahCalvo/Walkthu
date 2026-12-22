import { beforeEach, expect, it, vi } from "vitest";

const mock = vi.hoisted(() => ({ signOut: vi.fn(), confirm: vi.fn(), toastError: vi.fn() }));
vi.mock("@/lib/supabase", () => ({ supabase: { auth: { signOut: mock.signOut } } }));
vi.mock("@/components/dialogStore", () => ({ confirm: mock.confirm }));
vi.mock("@/components/toastStore", () => ({ toast: { error: mock.toastError } }));
import { confirmSignOut } from "./accountActions";

beforeEach(() => { vi.clearAllMocks(); });

it("asks Survey's question in the app's own dialog and signs out only on yes", async () => {
  mock.confirm.mockResolvedValueOnce(false);
  await confirmSignOut();
  expect(mock.confirm).toHaveBeenCalledWith(expect.objectContaining({ title: "Sign out of Walkthru?", confirmLabel: "Sign out", danger: true }));
  expect(mock.signOut).not.toHaveBeenCalled();
});

it.each(["returned", "thrown"])("gives a useful error on a %s sign-out failure", async (failure) => {
  mock.confirm.mockResolvedValueOnce(true);
  if (failure === "returned") mock.signOut.mockResolvedValueOnce({ error: new Error("offline") });
  else mock.signOut.mockRejectedValueOnce(new Error("offline"));
  await confirmSignOut();
  expect(mock.signOut).toHaveBeenCalledOnce();
  expect(mock.toastError).toHaveBeenCalledWith(expect.stringContaining("try again"));
});

it("signs out this device only", async () => {
  mock.confirm.mockResolvedValueOnce(true);
  mock.signOut.mockResolvedValueOnce({ error: null });
  await confirmSignOut();
  expect(mock.signOut).toHaveBeenCalledExactlyOnceWith({ scope: "local" });
  expect(mock.toastError).not.toHaveBeenCalled();
});
