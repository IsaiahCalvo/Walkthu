// @vitest-environment jsdom

// Company invites on a full team (PR 985 recheck): Resend invite works for a
// live invite, and keyboard focus stays on the button while it sends.
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { OrganizationWorkspace } from "@/lib/organizations";
import { EnterpriseWorkspaceSection } from "./settings-enterprise-workspace-section";

const mocks = vi.hoisted(() => ({
  invite: vi.fn(),
  remove: vi.fn(),
  refresh: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: mocks.refresh, replace: vi.fn() }),
}));
vi.mock("@/app/actions/account-actions", () => ({
  inviteOrganizationMemberAction: mocks.invite,
  cancelOrganizationInviteAction: vi.fn(),
  removeOrganizationMemberAction: mocks.remove,
  updateOrganizationMemberRoleAction: vi.fn(),
}));

const FUTURE = "2099-01-01T00:00:00Z";
const PAST = "2025-01-01T00:00:00Z";

function fullTeam(): OrganizationWorkspace {
  return {
    id: "org-1", name: "Acme", slug: "acme", billingStatus: "active",
    seatCount: 3, role: "owner", activeMembers: 2, pendingInvites: 1, stripeCustomerId: null,
    members: [],
    invites: [
      { id: "live", email: "live@company.test", role: "member", status: "pending", token: "t1", createdAt: FUTURE, expiresAt: FUTURE },
      { id: "ended", email: "ended@company.test", role: "member", status: "pending", token: "t2", createdAt: PAST, expiresAt: PAST },
    ],
  } as OrganizationWorkspace;
}

afterEach(() => {
  cleanup();
  mocks.invite.mockReset();
});

describe("Company people", () => {
  it("asks before it takes someone out, as Survey's does", async () => {
    mocks.remove.mockResolvedValue({ ok: true });
    const team = fullTeam();
    team.members = [{ id: "m1", userId: "u1", email: "pat@company.test", role: "member" }] as OrganizationWorkspace["members"];
    render(<EnterpriseWorkspaceSection workspace={team} />);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Remove" })); });
    expect(screen.getByText("Remove pat@company.test?")).toBeTruthy();
    expect(mocks.remove).not.toHaveBeenCalled();
    await act(async () => { fireEvent.click(screen.getAllByRole("button", { name: "Remove", hidden: true }).at(-1)!); });
    await waitFor(() => expect(mocks.remove).toHaveBeenCalledWith({ organizationId: "org-1", memberId: "m1" }));
  });
});

describe("Company invites on a full team", () => {
  it("Resend invite works for a live invite and keeps focus while it sends", async () => {
    let finish: (value: unknown) => void = () => undefined;
    mocks.invite.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
    render(<EnterpriseWorkspaceSection workspace={fullTeam()} />);

    const [liveResend, endedResend] = screen.getAllByRole("button", { name: "Resend invite" });
    expect((liveResend as HTMLButtonElement).disabled).toBe(false);
    // An ended invite needs an open seat for its new link.
    expect((endedResend as HTMLButtonElement).disabled).toBe(true);

    liveResend.focus();
    await act(async () => { fireEvent.click(liveResend); });
    expect(mocks.invite).toHaveBeenCalledWith({ organizationId: "org-1", email: "live@company.test", role: "member" });
    expect((liveResend as HTMLButtonElement).disabled).toBe(false);
    expect(liveResend.getAttribute("aria-disabled")).toBe("true");
    expect(document.activeElement).toBe(liveResend);
    // Busy look (suite rules): the pressed button shows the spinner and the
    // progress cursor and keeps its words in place; the others don't spin.
    expect(liveResend.getAttribute("aria-busy")).toBe("true");
    expect(liveResend.querySelector(".app-spinner")).not.toBeNull();
    expect(liveResend.className).toContain("aria-disabled:cursor-progress");
    expect(liveResend.textContent).toBe("Resend invite");
    expect(endedResend.querySelector(".app-spinner")).toBeNull();
    expect(screen.getByRole("button", { name: "Invite" }).getAttribute("aria-busy")).toBeNull();

    // A second press while sending does nothing.
    await act(async () => { fireEvent.click(liveResend); });
    expect(mocks.invite).toHaveBeenCalledTimes(1);

    await act(async () => {
      finish({ ok: true, email: "live@company.test", inviteUrl: "/invites/t1", emailSent: true, resent: true });
    });
    await waitFor(() => expect(screen.getByText(/again\. The link they already have still works\./)).toBeTruthy());
    expect(document.activeElement).toBe(liveResend);
    expect(liveResend.getAttribute("aria-busy")).toBeNull();
    expect(liveResend.querySelector(".app-spinner")).toBeNull();
  });

  it("typing a live pending address turns Invite on; an ended one doesn't", () => {
    render(<EnterpriseWorkspaceSection workspace={fullTeam()} />);
    const field = screen.getByPlaceholderText("person@company.com");
    const invite = screen.getByRole("button", { name: "Invite" }) as HTMLButtonElement;
    fireEvent.change(field, { target: { value: "LIVE@company.test" } });
    expect(invite.disabled).toBe(false);
    fireEvent.change(field, { target: { value: "ended@company.test" } });
    expect(invite.disabled).toBe(true);
  });
});
