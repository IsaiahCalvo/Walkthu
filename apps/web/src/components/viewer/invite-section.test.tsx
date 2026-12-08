// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const actions = vi.hoisted(() => ({
  listWalkthroughInvitesAction: vi.fn(),
  inviteToWalkthroughAction: vi.fn(),
  resendWalkthroughInviteAction: vi.fn(),
  changeWalkthroughInviteRoleAction: vi.fn(),
  removeWalkthroughInviteAction: vi.fn(),
}));
vi.mock("@/app/actions/walkthrough-invite-actions", () => actions);

import { InviteSection } from "./invite-section";

const invite = (over: Record<string, unknown> = {}) => ({
  id: "inv-1",
  email: "friend@example.com",
  role: "viewer",
  state: "invited",
  lastSentAt: new Date().toISOString(),
  sendCount: 1,
  joinedAt: null,
  createdAt: "2026-12-03T00:00:00Z",
  ...over,
});

beforeEach(() => {
  for (const fn of Object.values(actions)) fn.mockReset();
});
afterEach(cleanup);

describe("Invite by email", () => {
  it("gives both the address field and access picker 44px touch targets", async () => {
    actions.listWalkthroughInvitesAction.mockResolvedValue({ ok: true, invites: [invite()] });
    render(<InviteSection walkthroughId="wt-1" open />);
    await screen.findByText("friend@example.com");

    expect(screen.getByLabelText("Email address").classList).toContain("pointer-coarse:min-h-11");
    for (const select of screen.getAllByRole("combobox")) {
      expect(select.classList).toContain("pointer-coarse:min-h-11");
    }
  });

  it("shows placeholder rows, then each invite with its state", async () => {
    let resolve: (value: unknown) => void = () => {};
    actions.listWalkthroughInvitesAction.mockReturnValue(new Promise((r) => (resolve = r)));
    render(<InviteSection walkthroughId="wt-1" open />);
    expect(screen.getAllByTestId("invite-row-placeholder")).toHaveLength(2);

    await act(async () => {
      resolve({
        ok: true,
        invites: [invite(), invite({ id: "inv-2", email: "pal@example.com", state: "joined", role: "editor" })],
      });
    });
    const rows = screen.getAllByTestId("invite-row");
    expect(rows).toHaveLength(2);
    // Survey's words: Pending until they open the walk, then Active.
    expect(rows[0].textContent).toContain("Pending");
    expect(rows[0].textContent).toContain("Revoke invite");
    expect(rows[1].textContent).toContain("Active");
    expect(rows[1].textContent).toContain("Remove access");
    // A joined person needs no second email.
    expect(rows[1].textContent).not.toContain("Resend");
    expect(screen.getByRole("heading", { name: "People invited (2)" })).toBeTruthy();
  });

  it("sends an invite with the access picked and adds it to the list", async () => {
    actions.listWalkthroughInvitesAction.mockResolvedValue({ ok: true, invites: [] });
    actions.inviteToWalkthroughAction.mockResolvedValue({
      ok: true,
      invite: invite({ role: "editor" }),
      emailSent: true,
      emailNote: null,
    });
    render(<InviteSection walkthroughId="wt-1" open />);
    await screen.findByText("No one invited yet.");

    fireEvent.change(screen.getByLabelText("Email address"), { target: { value: "friend@example.com" } });
    fireEvent.change(screen.getByLabelText("Permission"), { target: { value: "editor" } });
    fireEvent.change(screen.getByLabelText("Message"), { target: { value: "  See you Monday.  " } });
    fireEvent.click(screen.getByRole("button", { name: "Send editor invite" }));

    await screen.findByText("Invite sent to friend@example.com.");
    expect(actions.inviteToWalkthroughAction).toHaveBeenCalledWith({
      walkthroughId: "wt-1",
      email: "friend@example.com",
      role: "editor",
      message: "  See you Monday.  ",
    });
    // The message box empties after a send, like the email box.
    expect((screen.getByLabelText("Message") as HTMLTextAreaElement).value).toBe("");
    expect(screen.getAllByTestId("invite-row")).toHaveLength(1);
    expect((screen.getByLabelText("Email address") as HTMLInputElement).value).toBe("");
  });

  it("asks for an address instead of sending an empty one", async () => {
    actions.listWalkthroughInvitesAction.mockResolvedValue({ ok: true, invites: [] });
    render(<InviteSection walkthroughId="wt-1" open />);
    fireEvent.click(screen.getByRole("button", { name: "Send viewer invite" }));
    expect((await screen.findByRole("alert")).textContent).toBe("Enter an email address.");
    expect(actions.inviteToWalkthroughAction).not.toHaveBeenCalled();
  });

  it("revokes a pending invite", async () => {
    actions.listWalkthroughInvitesAction.mockResolvedValue({ ok: true, invites: [invite()] });
    actions.removeWalkthroughInviteAction.mockResolvedValue({ ok: true });
    render(<InviteSection walkthroughId="wt-1" open />);
    fireEvent.click(await screen.findByRole("button", { name: "Revoke invite" }));
    await screen.findByText("Invite revoked.");
    await waitFor(() => expect(screen.queryAllByTestId("invite-row")).toHaveLength(0));
  });

  it("changes a person's access from the list", async () => {
    actions.listWalkthroughInvitesAction.mockResolvedValue({ ok: true, invites: [invite()] });
    actions.changeWalkthroughInviteRoleAction.mockResolvedValue({ ok: true, invite: invite({ role: "editor" }) });
    render(<InviteSection walkthroughId="wt-1" open />);
    fireEvent.change(await screen.findByLabelText("Permission for friend@example.com"), {
      target: { value: "editor" },
    });
    await screen.findByText("Updated friend@example.com to Editor.");
    expect(actions.changeWalkthroughInviteRoleAction).toHaveBeenCalledWith({ inviteId: "inv-1", role: "editor" });
  });
});
