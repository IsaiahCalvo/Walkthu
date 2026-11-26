// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SIGN_IN_TIMEOUT_MESSAGE } from "@/lib/auth-errors";
import { SignInForm } from "./sign-in-form";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("SignInForm", () => {
  it("shows pending feedback while submitting and surfaces a timeout error if the request stalls", async () => {
    vi.useFakeTimers();
    const stalledAction = vi.fn(() => new Promise<void>(() => {}));

    render(
      <SignInForm
        action={stalledAction}
        next="/"
        typedEmail="tester@example.com"
        timeoutMs={500}
      />,
    );

    const button = screen.getByRole("button", { name: "Sign in" });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "correct-password" },
    });

    await act(async () => {
      fireEvent.click(button);
    });

    expect(stalledAction).toHaveBeenCalledOnce();
    const pendingButton = screen.getByRole("button", { name: "Signing in…" });
    expect((pendingButton as HTMLButtonElement).disabled).toBe(true);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(500);
    });

    expect(screen.getByRole("alert").textContent).toBe(SIGN_IN_TIMEOUT_MESSAGE);
    const retryButton = screen.getByRole("button", { name: "Sign in" });
    expect((retryButton as HTMLButtonElement).disabled).toBe(false);
  });
});
