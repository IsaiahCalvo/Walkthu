import { describe, expect, it } from "vitest";

import {
  canManageBilling,
  canManageWorkspace,
  canRemoveMember,
  normalizeOrganizationRole,
  organizationSlugFromName,
  seatAvailability,
} from "./organizations";

describe("enterprise organization rules", () => {
  it("creates stable company slugs from messy names", () => {
    expect(organizationSlugFromName(" Calvo Electric, LLC! ")).toBe(
      "calvo-electric-llc",
    );
    expect(organizationSlugFromName("!!!")).toMatch(/^workspace-[a-z0-9]{6}$/);
  });

  it("keeps Enterprise roles intentionally small", () => {
    expect(normalizeOrganizationRole("owner")).toBe("owner");
    expect(normalizeOrganizationRole("admin")).toBe("admin");
    expect(normalizeOrganizationRole("member")).toBe("member");
    expect(normalizeOrganizationRole("billing")).toBe("member");
  });

  it("only owner and admin can manage the workspace, but only owner manages billing", () => {
    expect(canManageWorkspace("owner")).toBe(true);
    expect(canManageWorkspace("admin")).toBe(true);
    expect(canManageWorkspace("member")).toBe(false);
    expect(canManageBilling("owner")).toBe(true);
    expect(canManageBilling("admin")).toBe(false);
  });

  it("prevents removing owners and prevents members from removing anyone", () => {
    expect(canRemoveMember("owner", "member")).toBe(true);
    expect(canRemoveMember("admin", "member")).toBe(true);
    expect(canRemoveMember("admin", "owner")).toBe(false);
    expect(canRemoveMember("member", "member")).toBe(false);
  });

  it("counts active members and pending invites against paid seats", () => {
    expect(seatAvailability({ activeMembers: 2, pendingInvites: 1, paidSeats: 3 })).toEqual({
      usedSeats: 3,
      openSeats: 0,
      hasOpenSeat: false,
    });
    expect(seatAvailability({ activeMembers: 2, pendingInvites: 0, paidSeats: 3 })).toEqual({
      usedSeats: 2,
      openSeats: 1,
      hasOpenSeat: true,
    });
  });
});
