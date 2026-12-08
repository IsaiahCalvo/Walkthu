// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/app/auth/actions", () => ({ signOutAction: vi.fn() }));

import { WalkthroughMount } from "./walkthrough-mount";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("WalkthroughMount, wrong account", () => {
  it("shows Survey's Wrong account card when the walk was shared with another email", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async () =>
      new Response(JSON.stringify({ error: "Walkthrough not found", reason: "wrong_account" }), { status: 404 }),
    );
    const { container } = render(<WalkthroughMount walkthroughId="walk-1" />);
    expect(await screen.findByText("Wrong account")).toBeTruthy();
    expect(screen.getByText(/shared with a different email address/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Sign out and switch" })).toBeTruthy();
    const next = container.querySelector<HTMLInputElement>('input[name="next"]');
    expect(next?.value).toBe("/walkthroughs/walk-1");
    expect(screen.queryByText("Walkthrough not found")).toBeNull();
  });

  it("keeps Walkthrough not found for any other 404", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async () =>
      new Response(JSON.stringify({ error: "Walkthrough not found" }), { status: 404 }),
    );
    render(<WalkthroughMount walkthroughId="walk-2" />);
    expect(await screen.findByText("Walkthrough not found")).toBeTruthy();
    expect(screen.queryByText("Wrong account")).toBeNull();
  });
});
