import { afterEach, expect, it, vi } from "vitest";
import { emailsOffIn, readEmailsOff, saveEmailsOff } from "./email-choices";

const auth = vi.hoisted(() => ({ getUser: vi.fn(), getSession: vi.fn(), updateUser: vi.fn() }));
vi.mock("@/utils/supabase/client", () => ({ createClient: () => ({ auth }) }));
afterEach(() => vi.resetAllMocks());

it("reads only the emails we know of", () => {
  expect(emailsOffIn({ email_off: ["assigned", "other", "mentions"] })).toEqual(["mentions", "assigned"]);
  expect(emailsOffIn({ email_off: "mentions" })).toEqual([]);
  expect(emailsOffIn(null)).toEqual([]);
});

it("asks the server, and with no answer uses what this device last knew", async () => {
  auth.getUser.mockResolvedValue({ data: { user: { user_metadata: { email_off: ["mentions"] } } }, error: null });
  expect(await readEmailsOff()).toEqual(["mentions"]);
  auth.getUser.mockResolvedValue({ data: { user: null }, error: new Error("offline") });
  auth.getSession.mockResolvedValue({ data: { session: { user: { user_metadata: { email_off: ["assigned"] } } } } });
  expect(await readEmailsOff()).toEqual(["assigned"]);
  auth.getSession.mockResolvedValue({ data: { session: null } });
  await expect(readEmailsOff()).rejects.toThrow("offline");
});

it("keeps the choice on the account, where Survey reads it too", async () => {
  auth.updateUser.mockResolvedValue({ error: null });
  await saveEmailsOff(["mentions"]);
  expect(auth.updateUser).toHaveBeenCalledWith({ data: { email_off: ["mentions"] } });
  auth.updateUser.mockResolvedValue({ error: new Error("no") });
  await expect(saveEmailsOff([])).rejects.toThrow("no");
});
