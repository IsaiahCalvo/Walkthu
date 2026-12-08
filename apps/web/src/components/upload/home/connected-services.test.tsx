// @vitest-environment jsdom
// KAL-917 (Isaiah, Dec 8): Settings > Connected services shows one row per
// account, each with one state and one button. Survey had Microsoft twice
// ("Reconnect" for OneDrive and "Unlink" as a sign-in), which read as both.
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { accountRows, ConnectedServices } from "./connected-services";

const auth = vi.hoisted(() => ({
  getUserIdentities: vi.fn(),
  unlinkIdentity: vi.fn(async () => ({ error: null })),
}));
const invoke = vi.hoisted(() => vi.fn());
vi.mock("@/utils/supabase/client", () => ({ createClient: () => ({ auth, functions: { invoke } }) }));

const email = { identity_id: "e", provider: "email", identity_data: { email: "me@x.test" } };
const azure = { identity_id: "a", provider: "azure", identity_data: { email: "me@corp.test" } };
const google = { identity_id: "g", provider: "google", identity_data: { email: "me@gmail.test" } };
afterEach(() => { cleanup(); vi.clearAllMocks(); });

it("gives each company one row and one state", () => {
  const rows = accountRows("me@x.test", [email, azure], {
    microsoft: { connected: false, email: null, reconnect: true },
    google: { connected: true, email: "me@gmail.test" },
  });
  expect(rows.map((row) => [row.key, row.state, row.action])).toEqual([
    ["kalvoe", "signed-in", null],
    ["microsoft", "reconnect", "reconnect"],
    ["google", "linked", "unlink"],
  ]);
  expect(rows[2].status).toBe("Linked as me@gmail.test · Google Drive");
  const both = accountRows("me@x.test", [email, azure], { microsoft: { connected: true, email: "me@corp.test" } });
  expect(both[1].status).toBe("Linked as me@corp.test · sign-in and OneDrive");
  expect(accountRows("me@x.test", [email], {})[2]).toMatchObject({ state: "none", action: "link", status: "Not linked" });
});

it("never unlinks the only way in", () => {
  expect(accountRows("me@x.test", [azure], {})[1].unlinkBlocked).toBe(true);
  expect(accountRows("me@x.test", [email, azure], {})[1].unlinkBlocked).toBe(false);
});

it("lists the Kal Voe account, Microsoft and Google, and unlinks Google's sign-in", async () => {
  auth.getUserIdentities.mockResolvedValue({ data: { identities: [email, google] }, error: null });
  invoke.mockResolvedValue({ data: { microsoft: { connected: false }, google: { connected: false } }, error: null });
  render(<ConnectedServices email="me@x.test" />);
  expect(await screen.findByText("Signed in as me@x.test")).toBeTruthy();
  expect(screen.getByText("Linked as me@gmail.test · sign-in")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Link Microsoft" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Unlink Google" }));
  await waitFor(() => expect(auth.unlinkIdentity).toHaveBeenCalledWith(google));
});
