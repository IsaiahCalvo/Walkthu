// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
afterEach(cleanup);

const actions = vi.hoisted(() => ({
  listGuestEditLinksAction: vi.fn(),
  createGuestEditLinkAction: vi.fn(),
  revokeGuestEditLinkAction: vi.fn(),
}));
vi.mock("@/app/actions/guest-link-actions", () => actions);

import { GuestLinksSection } from "./guest-links-section";

const token = "0123456789abcdef".repeat(4);
const later = new Date(Date.now() + 7 * 864e5).toISOString();

describe("GuestLinksSection", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.assign(navigator, { clipboard: { writeText: vi.fn(async () => {}) } });
  });

  it("lists live links with their guests and counts ended ones", async () => {
    actions.listGuestEditLinksAction.mockResolvedValue({
      ok: true,
      links: [
        { id: "l1", createdAt: later, expiresAt: later, revokedAt: null, lastUsedAt: null, useCount: 2, guests: ["Gus", "Ann"] },
        { id: "l2", createdAt: later, expiresAt: later, revokedAt: later, lastUsedAt: null, useCount: 0, guests: [] },
      ],
    });
    render(<GuestLinksSection walkthroughId="w-1" open />);
    expect(await screen.findByText("Guests: Gus, Ann")).toBeTruthy();
    expect(screen.getAllByTestId("guest-link-row")).toHaveLength(1);
    expect(screen.getByText("1 ended or turned off.")).toBeTruthy();
  });

  it("makes a link, shows it once with the secret in the fragment, and copies it", async () => {
    actions.listGuestEditLinksAction.mockResolvedValue({ ok: true, links: [] });
    actions.createGuestEditLinkAction.mockResolvedValue({
      ok: true,
      token,
      link: { id: "l3", createdAt: later, expiresAt: later, revokedAt: null, lastUsedAt: null, useCount: 0, guests: [] },
    });
    render(<GuestLinksSection walkthroughId="w-1" open />);
    await waitFor(() => expect(actions.listGuestEditLinksAction).toHaveBeenCalled());
    fireEvent.change(screen.getByLabelText("Expiry"), { target: { value: "1 day" } });
    await act(async () => {
      expect(screen.getByText("Expires in 1 day")).toBeTruthy();
      fireEvent.click(screen.getByText("Create link"));
    });
    expect(actions.createGuestEditLinkAction).toHaveBeenCalledWith({ walkthroughId: "w-1", expiresIn: "1 day" });
    const field = (await screen.findByLabelText("New guest link")) as HTMLInputElement;
    expect(field.value).toBe(`${window.location.origin}/guest#token=${token}`);
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith(field.value);
  });

  it("turns a link off", async () => {
    actions.listGuestEditLinksAction.mockResolvedValue({
      ok: true,
      links: [{ id: "l1", createdAt: later, expiresAt: later, revokedAt: null, lastUsedAt: null, useCount: 0, guests: [] }],
    });
    actions.revokeGuestEditLinkAction.mockResolvedValue({ ok: true });
    render(<GuestLinksSection walkthroughId="w-1" open />);
    const button = (await screen.findByText("Turn off")) as HTMLButtonElement;
    // The row can show while the list's loading is still finishing, and the
    // button stays disabled until it does; a click before then does nothing.
    await waitFor(() => expect(button.disabled).toBe(false));
    await act(async () => {
      fireEvent.click(button);
    });
    expect(actions.revokeGuestEditLinkAction).toHaveBeenCalledWith({ linkId: "l1" });
    await waitFor(() => expect(screen.queryAllByTestId("guest-link-row")).toHaveLength(0));
  });
});
