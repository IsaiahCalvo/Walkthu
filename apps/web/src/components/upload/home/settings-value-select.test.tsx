// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { OrganizationWorkspace } from "@/lib/organizations";
import { DEFAULT_USER_PREFERENCES } from "@/lib/user-preferences";
import { SettingsView } from "./settings-view";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), replace: vi.fn() }) }));
vi.mock("./use-suite-plan-sync", () => ({ useSuitePlanSync: vi.fn() }));
afterEach(cleanup);

it("Escape on an open role list closes the list, not Settings", () => {
  const onClose = vi.fn();
  const workspace = {
    id: "org-1", name: "Acme", slug: "acme", billingStatus: "active", seatCount: 3, role: "owner",
    activeMembers: 1, pendingInvites: 0, stripeCustomerId: null, members: [], invites: [],
  } as OrganizationWorkspace;
  render(
    <SettingsView
      user={{
        id: "u", email: "a@b.test", verifiedDeletionEmail: null, displayName: null,
        preferences: DEFAULT_USER_PREFERENCES, accountPlan: "enterprise", billingPlanId: "enterprise",
      }}
      workspace={workspace}
      section="subscription"
      onClose={onClose}
    />,
  );
  const field = screen.getByRole("button", { name: "Role for new people" });
  fireEvent.click(field);
  expect(field.getAttribute("aria-expanded")).toBe("true");
  fireEvent.keyDown(document.activeElement!, { key: "Escape" });
  expect(field.getAttribute("aria-expanded")).toBe("false");
  expect(onClose).not.toHaveBeenCalled();
  fireEvent.keyDown(field, { key: "Escape" });
  expect(onClose).toHaveBeenCalledTimes(1);
});
