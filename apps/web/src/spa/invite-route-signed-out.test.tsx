// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/app/actions/account-actions", () => ({
  acceptOrganizationInviteAction: vi.fn(),
}));

import { InviteRoute } from "./pages";

afterEach(() => {
  cleanup();
});

describe("InviteRoute signed out (#899)", () => {
  it("offers Create account beside Sign in, both coming back to the invite", () => {
    render(<InviteRoute token="tok 1" user={null as never} />);
    expect(screen.getByText(/Sign in, or make a free account, with the email the invite went to/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Sign in to accept" }).getAttribute("href")).toBe(
      "/auth?next=%2Finvites%2Ftok%25201",
    );
    expect(screen.getByRole("link", { name: "Create account" }).getAttribute("href")).toBe(
      "/auth?view=create&next=%2Finvites%2Ftok%25201",
    );
  });
});
