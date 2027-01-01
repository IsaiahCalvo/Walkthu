// @vitest-environment jsdom
// KAL-1017: a password reset link opens in any browser. It comes back with its
// sign-in after the "#"; the page hands it to the server, then loads afresh.
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ open: vi.fn(), navigateTo: vi.fn(), saved: null as unknown }));
vi.mock("@/utils/supabase/client", () => ({ createClient: () => ({ auth: withSecondStep({ getSession: async () => ({ data: { session: mocks.saved }, error: null }) }) }) }));
vi.mock("@/app/auth/actions", () => ({ openResetLinkAction: mocks.open, updatePasswordAction: vi.fn() }));
vi.mock("@/app/actions/account-actions", () => ({ acceptOrganizationInviteAction: vi.fn() }));
vi.mock("@/lib/web-runtime/navigation", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  navigateTo: mocks.navigateTo,
}));

import { withSecondStep } from "@/lib/supabase/second-step";
import { halfSignIn } from "@/test/sign-ins";
import { UpdatePasswordRoute } from "./pages";

const user = { id: "u1", email: "someone@example.com" } as never;

beforeEach(() => {
  vi.clearAllMocks();
  mocks.saved = null;
});
afterEach(() => {
  cleanup();
  window.history.replaceState(null, "", "/");
});

it("hands the link's sign-in over once, takes it out of the address, and shows no form for whoever was signed in", async () => {
  mocks.open.mockReturnValue(new Promise(() => {}));
  window.history.replaceState(null, "", "/auth/update-password#access_token=a&refresh_token=r&type=recovery");
  const { rerender } = render(<UpdatePasswordRoute user={null} bootstrapped={false} />);
  await waitFor(() => expect(mocks.open).toHaveBeenCalledWith({ accessToken: "a", refreshToken: "r" }));
  rerender(<UpdatePasswordRoute user={user} bootstrapped />);
  expect(mocks.open).toHaveBeenCalledOnce();
  expect(window.location.hash).toBe("");
  expect(screen.queryByText("Choose a new password")).toBeNull();
  expect(mocks.navigateTo).not.toHaveBeenCalled();
});

it("asks for a new link when the page opens with none and nobody signed in", async () => {
  render(<UpdatePasswordRoute user={null} bootstrapped />);
  await waitFor(() => expect(mocks.navigateTo).toHaveBeenCalled());
  expect(decodeURIComponent(mocks.navigateTo.mock.calls[0]![0])).toContain("That reset link has expired.");
  expect(mocks.open).not.toHaveBeenCalled();
});

it("asks for the code first when the account wants one, then for the new password (KAL-1086)", async () => {
  mocks.saved = halfSignIn();
  const { rerender } = render(<UpdatePasswordRoute user={null} bootstrapped />);
  expect(await screen.findByLabelText("Code from your authenticator app")).toBeTruthy();
  expect(screen.getByText("Two-step sign-in is on for olive@example.com. Enter the code first, then choose a new password.")).toBeTruthy();
  expect(screen.queryByText("Choose a new password")).toBeNull();
  expect(mocks.navigateTo).not.toHaveBeenCalled();
  rerender(<UpdatePasswordRoute user={user} bootstrapped />);
  expect(screen.getByText("Choose a new password")).toBeTruthy();
});
