// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ConnectedSignInMethods } from "./connected-sign-in-methods";

const auth = vi.hoisted(() => ({
  getUserIdentities: vi.fn(),
  linkIdentity: vi.fn(async () => ({ error: null })),
  unlinkIdentity: vi.fn(async () => ({ error: null })),
}));
vi.mock("@/utils/supabase/client", () => ({ createClient: () => ({ auth }) }));

const google = { identity_id: "google-id", provider: "google", identity_data: { email: "google@example.test" } };
const azure = { identity_id: "azure-id", provider: "azure", identity_data: { email: "microsoft@example.test" } };
afterEach(() => { cleanup(); vi.clearAllMocks(); });

it("shows the linked email and requests a Microsoft link with a safe callback", async () => {
  auth.getUserIdentities.mockResolvedValue({ data: { identities: [google] } });
  render(<ConnectedSignInMethods />);
  expect(await screen.findByText("Google · google@example.test")).toBeTruthy();
  expect((screen.getByRole("button", { name: "Unlink Google" }) as HTMLButtonElement).disabled).toBe(true);

  fireEvent.click(screen.getByRole("button", { name: "Link Microsoft" }));
  await waitFor(() => expect(auth.linkIdentity).toHaveBeenCalledWith({
    provider: "azure", options: {
      scopes: "email", redirectTo: expect.stringContaining("/auth/callback?next=%2F%3Fsection%3Dsettings"),
    },
  }));
});

it("shows different email addresses and checks the last method before unlinking", async () => {
  auth.getUserIdentities.mockResolvedValue({ data: { identities: [google, azure] } });
  render(<ConnectedSignInMethods />);
  expect(await screen.findByText("Microsoft · microsoft@example.test")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Unlink Microsoft" }));
  await waitFor(() => expect(auth.unlinkIdentity).toHaveBeenCalledWith(azure));
  await waitFor(() => expect((screen.getByRole("button", { name: "Unlink Google" }) as HTMLButtonElement).disabled).toBe(true));
});

it("does not send an unlink after the user's other identity disappears", async () => {
  auth.getUserIdentities.mockResolvedValueOnce({ data: { identities: [google, azure] } })
    .mockResolvedValueOnce({ data: { identities: [google] } });
  render(<ConnectedSignInMethods />);
  fireEvent.click(await screen.findByRole("button", { name: "Unlink Google" }));
  expect((await screen.findByRole("alert")).textContent).toBe("Keep at least one sign-in method.");
  expect(auth.unlinkIdentity).not.toHaveBeenCalled();
});
