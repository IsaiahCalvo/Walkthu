// @vitest-environment jsdom
// KAL-1017: a new account that isn't confirmed yet gets the reason and a way
// to have the email sent again, and the typed email follows between cards.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const actions = vi.hoisted(() => ({
  signInAction: vi.fn(async () => {}),
  resendConfirmationAction: vi.fn(async () => {}),
}));
vi.mock("@/app/auth/actions", () => ({
  ...actions,
  signUpAction: vi.fn(),
  requestPasswordResetAction: vi.fn(),
  signInWithCompanyAction: vi.fn(),
  signInWithOAuthAction: vi.fn(),
}));

import { EMAIL_NOT_CONFIRMED_MESSAGE } from "@/lib/auth-errors";
import { AuthForms } from "./auth-card";

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>(() => {})));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("sends the email again, not the sign-in, from the not-confirmed answer", async () => {
  render(<AuthForms next="/" oauthProviders={[]} error={EMAIL_NOT_CONFIRMED_MESSAGE} />);
  fireEvent.change(screen.getByLabelText("Email"), { target: { value: "a@example.com" } });
  // jsdom checks the password box even for a button that says not to.
  fireEvent.change(document.querySelector("input[name=password]")!, { target: { value: "x" } });
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Resend confirmation email" })));
  expect(actions.resendConfirmationAction).toHaveBeenCalledTimes(1);
  expect(actions.signInAction).not.toHaveBeenCalled();
});

it("waits 30 seconds after an email has gone", () => {
  vi.useFakeTimers();
  render(<AuthForms next="/" oauthProviders={[]} notice="Check your inbox." justSignedUp />);
  const button = screen.getByRole("button", { name: "Resend available in 30s" }) as HTMLButtonElement;
  expect(button.disabled).toBe(true);
  act(() => void vi.advanceTimersByTime(30_500));
  expect((screen.getByRole("button", { name: "Resend confirmation email" }) as HTMLButtonElement).disabled).toBe(false);
});

it("has no such button on a plain sign-in", () => {
  render(<AuthForms next="/" oauthProviders={[]} error="Email or password is incorrect." />);
  expect(screen.queryByRole("button", { name: /resend/i })).toBeNull();
});

it("takes the typed email along to Reset password", () => {
  const { rerender } = render(<AuthForms next="/" oauthProviders={[]} onView={() => {}} />);
  fireEvent.change(screen.getByLabelText("Email"), { target: { value: "a@example.com" } });
  fireEvent.click(screen.getByRole("link", { name: "Forgot password?" }));
  rerender(<AuthForms next="/" oauthProviders={[]} onView={() => {}} view="forgot" />);
  expect((screen.getByLabelText("Email") as HTMLInputElement).value).toBe("a@example.com");
});
