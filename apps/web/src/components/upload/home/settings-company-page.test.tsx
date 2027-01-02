// @vitest-environment jsdom
// KAL-1088: Settings > Company, the one company a Kal Voe account has in all
// three apps. The shared database's functions do the work and check the role.
import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Company, CompanyInvite, CompanyMember, CompanyRole } from "@/lib/company";
import { PHONE_WEB_SHELL_GLOBAL } from "@walkthrough/shared";
import { openSettings, settingRow } from "@/test/open-settings";

const mocks = vi.hoisted(() => ({
  getMyCompany: vi.fn(), createCompany: vi.fn(), listCompanyMembers: vi.fn(), listCompanyInvites: vi.fn(), listCompanyActivity: vi.fn(), myCompanyInvites: vi.fn(),
  acceptCompanyInvite: vi.fn(), inviteToCompany: vi.fn(), emailCompanyInvite: vi.fn(), removeFromCompany: vi.fn(), setCompanyRole: vi.fn(), leaveCompany: vi.fn(),
}));
vi.mock("@/lib/company", async (original) => ({ ...(await original<object>()), ...mocks }));

const acme = (role: CompanyRole = "owner", more: Partial<Company> = {}): Company => ({
  id: "org-1", name: "Acme", my_role: role, my_seat_paid: true, member_count: 2, seat_limit: 5, seats_used: 3,
  storage_used_bytes: 1024 ** 3, storage_limit_bytes: 500 * 1024 ** 3, billing_status: "active", ...more,
});
const person = (id: string, role: CompanyRole): CompanyMember => ({ user_id: id, email: `${id}@company.test`, full_name: null, role, last_sign_in_at: null, storage_bytes: 0 });
const invite: CompanyInvite = { id: "i1", email: "new@company.test", role: "member", created_at: "2026-12-20T12:00:00Z", expires_at: "2099-01-01T00:00:00Z" };

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset().mockResolvedValue(null);
  mocks.getMyCompany.mockResolvedValue(acme());
  mocks.listCompanyMembers.mockResolvedValue([person("user-1", "owner"), person("pat", "member")]);
  mocks.listCompanyInvites.mockResolvedValue([invite]);
  mocks.listCompanyActivity.mockResolvedValue([]);
  mocks.myCompanyInvites.mockResolvedValue([]);
});
afterEach(cleanup);
const people = () => settingRow("company-people");

describe("with no company", () => {
  beforeEach(() => mocks.getMyCompany.mockResolvedValue(null));

  it("is there for everyone: it starts one, and says what joining shares", async () => {
    openSettings("company");
    fireEvent.change(await screen.findByLabelText("Company name"), { target: { value: " Acme " } });
    expect(settingRow("company-start").textContent).toContain("Joining shares none of your walks.");
    mocks.getMyCompany.mockResolvedValue(acme());
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Create" })));
    expect(mocks.createCompany).toHaveBeenCalledWith("Acme");
    expect(await screen.findByText("You are an owner.")).toBeTruthy();
  });

  it("shows an invite first, and joins", async () => {
    mocks.myCompanyInvites.mockResolvedValue([{ id: "i9", organization_name: "Acme", role: "member", invited_by_email: "olive@company.test" }]);
    openSettings("company");
    expect(await screen.findByText("olive@company.test invited you as member.")).toBeTruthy();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Join Acme" })));
    expect(mocks.acceptCompanyInvite).toHaveBeenCalledWith("i9");
  });
});

it("a company that did not load is never no company: it says so and tries again", async () => {
  mocks.getMyCompany.mockRejectedValueOnce(new TypeError("Failed to fetch"));
  openSettings("company");
  expect((await screen.findByRole("alert")).textContent).toContain("Could not load your company.");
  expect(screen.queryByRole("button", { name: "Create" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(await screen.findByText("You are an owner.")).toBeTruthy();
});

describe("the people", () => {
  it("invites each address typed, keeps the one that failed, and says how the emails went", async () => {
    mocks.inviteToCompany.mockImplementation(async (_org: string, address: string) => {
      if (address.startsWith("bad")) throw new Error("bad@company.test is in another company.");
      return "i2";
    });
    mocks.emailCompanyInvite.mockResolvedValue("sent");
    openSettings("company");
    const field = (await screen.findByLabelText("Invite by email")) as HTMLInputElement;
    fireEvent.change(field, { target: { value: "One@company.test, bad@company.test" } });
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Invite" })));
    expect(mocks.inviteToCompany.mock.calls.map((one) => one.slice(0, 3))).toEqual([["org-1", "one@company.test", "member"], ["org-1", "bad@company.test", "member"]]);
    await waitFor(() => expect(field.value).toBe("bad@company.test"));
    expect(screen.getByRole("alert").textContent).toContain("bad@company.test is in another company.");
  });

  it("asks before it takes someone out, and hands their projects on", async () => {
    mocks.removeFromCompany.mockResolvedValue(2);
    openSettings("company");
    fireEvent.click(await screen.findByRole("button", { name: "Remove pat@company.test" }));
    expect(screen.getByText(/Take pat@company.test out of Acme\?/)).toBeTruthy();
    expect(mocks.removeFromCompany).not.toHaveBeenCalled();
    await act(async () => fireEvent.click(within(people()).getByRole("button", { name: "Remove" })));
    expect(mocks.removeFromCompany).toHaveBeenCalledWith("org-1", "pat", "user-1");
    expect(await screen.findByText("Removed pat@company.test. 2 projects handed over.")).toBeTruthy();
  });

  it("emails an invite that waits again", async () => {
    mocks.emailCompanyInvite.mockResolvedValue("recent");
    openSettings("company");
    const again = await screen.findByRole("button", { name: "Email new@company.test again" });
    await act(async () => fireEvent.click(again));
    expect(mocks.emailCompanyInvite).toHaveBeenCalledWith("i1", "Owner");
    expect((await screen.findByRole("alert")).textContent).toContain("We emailed new@company.test a few minutes ago.");
  });

  it("shows a member the people, and nothing they could not do", async () => {
    mocks.getMyCompany.mockResolvedValue(acme("member"));
    mocks.listCompanyMembers.mockResolvedValue([person("olive", "owner"), person("user-1", "member")]);
    openSettings("company");
    expect(await screen.findByText("You are a member.")).toBeTruthy();
    expect(people().textContent).toContain("user-1@company.test (you)");
    expect(people().querySelector("button, input")).toBeNull();
    expect(settingRow("company-activity")).toBeNull();
    expect(mocks.listCompanyInvites).not.toHaveBeenCalled();
    expect(settingRow("company-leave")).toBeTruthy();
  });
});

it("sells no seats in the phone app", async () => {
  const shell = window as unknown as Record<string, unknown>;
  shell[PHONE_WEB_SHELL_GLOBAL] = { v: 1 };
  shell.ReactNativeWebView = { postMessage: () => {} };
  try {
    mocks.getMyCompany.mockResolvedValue(acme("owner", { billing_status: "none" }));
    openSettings("company");
    await screen.findByText("You are an owner.");
    expect(document.querySelector(".kvset-page")!.textContent).not.toMatch(/\$|Pay for|a month/);
  } finally {
    delete shell[PHONE_WEB_SHELL_GLOBAL];
    delete shell.ReactNativeWebView;
  }
});
