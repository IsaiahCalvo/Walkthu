// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { OrganizationWorkspace } from "@/lib/organizations";
import { DEFAULT_USER_PREFERENCES } from "@/lib/user-preferences";
import { HomeTabContent } from "./home-tab-content";

const mocks = vi.hoisted(() => ({
  refresh: vi.fn(),
  replace: vi.fn(),
  inviteOrganizationMemberAction: vi.fn(),
  updateOrganizationMemberRoleAction: vi.fn(),
  removeOrganizationMemberAction: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: mocks.refresh, replace: mocks.replace }),
  useSearchParams: () => new URLSearchParams("section=settings"),
}));
vi.mock("./templates-panel", () => ({
  TemplatesPanel: () => <div>Templates content</div>,
}));
vi.mock("./home/home-index", () => ({
  HomeIndex: () => <div>Home index</div>,
}));
vi.mock("./upload-progress-overlay", () => ({
  UploadProgressOverlay: () => null,
}));
vi.mock("@/components/viewer/share-modal", () => ({
  ShareModal: () => null,
}));
vi.mock("@/lib/walkthrough-events", () => ({
  addWalkthroughEventListener: () => () => undefined,
  dispatchWalkthroughEvent: vi.fn(),
  walkthroughHomeStatDeltaEventTypes: [],
}));
vi.mock("@/app/actions/account-actions", () => ({
  inviteOrganizationMemberAction: mocks.inviteOrganizationMemberAction,
  updateOrganizationMemberRoleAction: mocks.updateOrganizationMemberRoleAction,
  removeOrganizationMemberAction: mocks.removeOrganizationMemberAction,
}));

function makeWorkspace(overrides: Partial<OrganizationWorkspace> = {}): OrganizationWorkspace {
  return {
    id: "org-1",
    name: "Acme Corp",
    slug: "acme-corp",
    billingStatus: "active",
    seatCount: 3,
    role: "owner",
    activeMembers: 2,
    pendingInvites: 0,
    stripeCustomerId: "cus_123",
    members: [
      {
        id: "mem-owner",
        userId: "owner-1",
        email: "owner@company.test",
        role: "owner",
        status: "active",
        joinedAt: "2026-11-01T00:00:00Z",
      },
      {
        id: "mem-2",
        userId: "user-2",
        email: "teammate@company.test",
        role: "member",
        status: "active",
        joinedAt: "2026-11-02T00:00:00Z",
      },
    ],
    invites: [],
    ...overrides,
  };
}

describe("HomeTabContent Workspace team list refresh (#594)", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    mocks.refresh.mockReset();
    mocks.replace.mockReset();
    mocks.inviteOrganizationMemberAction.mockReset();
    mocks.updateOrganizationMemberRoleAction.mockReset();
    mocks.removeOrganizationMemberAction.mockReset();
  });

  afterEach(() => {
    cleanup();
    globalThis.fetch = originalFetch;
  });

  it("refreshes the Workspace team list immediately after role change and member removal", async () => {
    let currentWorkspace = makeWorkspace();

    mocks.updateOrganizationMemberRoleAction.mockImplementation(async ({ memberId, role }) => {
      currentWorkspace = {
        ...currentWorkspace,
        members: currentWorkspace.members.map((m) =>
          m.id === memberId ? { ...m, role } : m,
        ),
      };
      return { ok: true };
    });

    mocks.removeOrganizationMemberAction.mockImplementation(async ({ memberId }) => {
      const nextMembers = currentWorkspace.members.filter((m) => m.id !== memberId);
      currentWorkspace = {
        ...currentWorkspace,
        activeMembers: nextMembers.length,
        members: nextMembers,
      };
      return { ok: true };
    });

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith("/api/workspace")) {
        return new Response(
          JSON.stringify({ ok: true, workspace: currentWorkspace }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.startsWith("/api/billing/suite-sync")) {
        return new Response(JSON.stringify({ changed: false }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    render(
      <HomeTabContent
        initialUpdatedAtReferenceTimeMs={Date.parse("2026-11-29T12:00:00Z")}
        user={{
          id: "owner-1",
          email: "owner@company.test",
          verifiedDeletionEmail: "owner@company.test",
          displayName: "Owner",
          preferences: DEFAULT_USER_PREFERENCES,
          accountPlan: "enterprise",
          billingPlanId: "enterprise",
        }}
        walkthroughs={[]}
        initialWalkthroughPageInfo={{ hasNextPage: false, nextCursor: null }}
        templates={[]}
        initialWorkspace={null}
      />,
    );

    // Open Subscription tab in Settings
    fireEvent.click(screen.getByRole("tab", { name: "Subscription" }));

    // Wait for initial mount fetch to render teammate row as "member"
    const teammateEmail = await screen.findByText("teammate@company.test");
    const teammateRow = teammateEmail.closest("li") as HTMLElement;
    const role = within(teammateRow).getByRole("button", { name: "Role for teammate@company.test" });
    expect(role.textContent).toContain("Member");

    // Promote teammate from Member to Admin
    fireEvent.click(role);
    fireEvent.click(within(screen.getByRole("listbox")).getByRole("option", { name: "Admin" }));

    await waitFor(() => {
      expect(screen.getByText("Role updated.")).toBeTruthy();
    });
    await waitFor(() => {
      expect(role.textContent).toContain("Admin");
    });

    // Remove teammate
    const removeButton = screen.getByRole("button", { name: "Remove" }) as HTMLButtonElement;
    // The button is off until the role change has settled, and a click on it then does nothing.
    await waitFor(() => {
      expect(removeButton.disabled).toBe(false);
    });
    fireEvent.click(removeButton);
    // It asks first, as Survey's does.
    const ask = (await screen.findByText("Remove teammate@company.test?")).closest("dialog, [role=dialog], [role=alertdialog]") as HTMLElement;
    fireEvent.click(within(ask).getByRole("button", { name: "Remove", hidden: true }));

    await waitFor(() => {
      expect(screen.getByText("Member removed.")).toBeTruthy();
    });
    await waitFor(() => {
      expect(screen.queryByText("teammate@company.test")).toBeNull();
    });
    expect(screen.getByText("1 person. Seats left: 2 of 3.")).toBeTruthy();

    // Invite a new member and confirm pending invite and seat counts refresh immediately
    mocks.inviteOrganizationMemberAction.mockImplementation(async ({ email, role }) => {
      currentWorkspace = {
        ...currentWorkspace,
        pendingInvites: 1,
        invites: [
          {
            id: "inv-new",
            email,
            role,
            status: "pending",
            token: "tok-new",
            createdAt: "2026-11-29T12:00:00Z",
          },
        ],
      };
      return {
        ok: true,
        inviteUrl: "/invites/tok-new",
        email,
        emailSent: true,
      };
    });

    fireEvent.change(screen.getByPlaceholderText("person@company.com"), {
      target: { value: "newbie@company.test" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Invite" }));

    expect(await screen.findByText(/^newbie@company\.test/)).toBeTruthy();
    expect(screen.getByText("1 person, 1 invited. Seats left: 1 of 3.")).toBeTruthy();
  });
});
