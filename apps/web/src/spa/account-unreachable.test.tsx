// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AccountUnreachable, needsAccount } from "@/components/account-unreachable";

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe("signed in here, but the server gave no answer", () => {
  it("says so, never that they signed out, and tries again by itself when the signal is back", () => {
    const onRetry = vi.fn();
    render(<AccountUnreachable onRetry={onRetry} />);
    expect(screen.getByRole("alert").textContent).toBe("Can’t reach WalkthruYou’re still signed in. Check your connection and try again.Try again");
    act(() => screen.getByRole("button", { name: "Try again" }).click());
    act(() => void window.dispatchEvent(new Event("online")));
    expect(onRetry).toHaveBeenCalledTimes(2);
  });

  it("stands in for the account's own pages only", () => {
    for (const path of ["/", "/walkthroughs/w1", "/survey-projects/p1", "/settings", "/import"]) expect(needsAccount(path)).toBe(true);
    for (const path of ["/auth", "/try", "/shared/t", "/invites/t", "/privacy", "/delete-account", "/guest"]) expect(needsAccount(path)).toBe(false);
  });
});
