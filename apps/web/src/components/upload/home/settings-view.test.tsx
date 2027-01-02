// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_USER_PREFERENCES } from "@/lib/user-preferences";
import type { OrganizationWorkspace } from "@/lib/organizations";
import { settingsSectionFrom } from "./settings-section-from";
import { SettingsView } from "./settings-view";

vi.mock("./settings-account-section", () => ({
  AccountSection: () => <div>Account settings</div>,
}));
vi.mock("./settings-appearance-section", () => ({
  AppearanceSection: () => <div>Appearance settings</div>,
  AppearanceBlock: () => <div>Appearance</div>,
}));
vi.mock("./settings-capture-section", () => ({
  CaptureAudioSection: () => <div>Capture settings</div>,
}));
vi.mock("./settings-enterprise-workspace-section", () => ({
  EnterpriseWorkspaceSection: ({ workspace }: { workspace: { name: string } }) => <div>{workspace.name} people</div>,
}));
vi.mock("./settings-manage-account-section", () => ({
  ManageAccountSection: () => <div>Manage account settings</div>,
}));

vi.mock("./settings-security-section", () => ({
  SecuritySection: ({ onCompanies }: { onCompanies: () => void }) => <button type="button" onClick={onCompanies}>Security settings</button>,
}));
vi.mock("./settings-sync-section", () => ({
  SyncSection: () => <div>Sync settings</div>,
}));
vi.mock("./connected-services", () => ({
  ConnectedServices: () => <div>Linked accounts</div>,
  GuestServices: () => <div>Guest accounts</div>,
}));

describe("SettingsView", () => {
  afterEach(() => {
    cleanup();
  });

  it("lists the sections in Survey's words and order", () => {
    render(
      <SettingsView
        user={{
          id: "user-1",
          email: "owner@example.com",
          verifiedDeletionEmail: "owner@example.com",
          displayName: "Owner",
          preferences: DEFAULT_USER_PREFERENCES,
          accountPlan: "free",
          billingPlanId: "free",
        }}
        workspace={null}
      />,
    );
    const rail = screen.getByRole("tablist", { name: "Settings sections" });
    const labels = Array.from(rail.querySelectorAll("button")).map((b) => b.textContent);
    expect(labels).toEqual([
      "General", "Sign-in and security", "Annotations", "Nodes", "Capture & Audio", "Connected services", "Sync", "Subscription", "Privacy",
    ]);
    expect(screen.getByText("Account settings")).toBeTruthy();
    fireEvent.click(screen.getByRole("tab", { name: "Subscription" }));
    expect(screen.getByText("Manage account settings")).toBeTruthy();
  });

  it("shows Company, between Subscription and Privacy, only to someone in one", () => {
    const user = {
      id: "user-1",
      email: "owner@example.com",
      verifiedDeletionEmail: "owner@example.com",
      displayName: "Owner",
      preferences: DEFAULT_USER_PREFERENCES,
      accountPlan: "enterprise" as const,
      billingPlanId: "enterprise" as const,
    };
    const workspace = { id: "org-1", name: "Acme" } as unknown as OrganizationWorkspace;
    const { rerender } = render(<SettingsView user={user} workspace={workspace} />);
    const labels = screen.getAllByRole("tab").map((tab) => tab.textContent);
    expect(labels.slice(-3)).toEqual(["Subscription", "Company", "Privacy"]);
    fireEvent.click(screen.getByRole("tab", { name: "Company" }));
    expect(screen.getByText("Acme people")).toBeTruthy();
    // Removed from it while the page is open: no blank page.
    rerender(<SettingsView user={user} workspace={null} />);
    expect(screen.queryByRole("tab", { name: "Company" })).toBeNull();
    expect(screen.getByText("Manage account settings")).toBeTruthy();
  });

  it("capitalizes Capture & Audio in navigation and the page heading", () => {
    render(
      <SettingsView
        user={{
          id: "user-1",
          email: "owner@example.com",
          verifiedDeletionEmail: "owner@example.com",
          displayName: "Owner",
          preferences: DEFAULT_USER_PREFERENCES,
          accountPlan: "free",
          billingPlanId: "free",
        }}
        workspace={null}
      />,
    );

    fireEvent.click(
      screen.getByRole("tab", { name: "Capture & Audio" }),
    );

    expect(
      screen.getByRole("heading", { name: "Capture & Audio", level: 2 }),
    ).toBeTruthy();
    expect(screen.queryByText("Capture & audio")).toBeNull();

  });

  const person = {
    id: "user-1", email: "owner@example.com", verifiedDeletionEmail: "owner@example.com", displayName: "Owner",
    preferences: DEFAULT_USER_PREFERENCES, accountPlan: "free" as const, billingPlanId: "free" as const,
  };

  // KAL-1088: "see all settings tabs at once without scrolling vertically along the left".
  it("stands every section in Survey's rail, an icon and its words each, and never folds or scrolls", () => {
    render(<SettingsView user={person} workspace={null} />);
    const rail = screen.getByRole("tablist", { name: "Settings sections" });
    expect(rail.className).toBe("settings-rail");
    expect(rail.getAttribute("aria-orientation")).toBe("vertical");
    expect(rail.parentElement!.className).toBe("flex min-h-0 flex-1");
    for (const tab of screen.getAllByRole("tab")) {
      expect(tab.className).toBe("settings-rail__item");
      expect([...tab.children].map((one) => one.tagName.toLowerCase())).toEqual(["svg", "span"]);
    }
  });

  it("moves with the arrows, Home and End, one stop for Tab", () => {
    render(<SettingsView user={person} workspace={null} />);
    const at = () => screen.getByRole("tab", { selected: true });
    const press = (key: string) => fireEvent.keyDown(document.activeElement!, { key });
    act(() => at().focus());
    press("ArrowDown");
    expect(at().textContent).toBe("Sign-in and security");
    expect(document.activeElement).toBe(at());
    press("End");
    expect(at().textContent).toBe("Privacy");
    press("ArrowDown");
    expect(at().textContent).toBe("General");
    expect(screen.getAllByRole("tab").filter((tab) => tab.tabIndex === 0)).toEqual([at()]);
  });

  it("has a page for every section, and opens old links where the section went", () => {
    const { rerender } = render(<SettingsView user={person} workspace={null} section="security" />);
    expect(screen.getByText("Security settings")).toBeTruthy();
    rerender(<SettingsView user={person} workspace={null} section="sync" />);
    expect(screen.getByText("Sync settings")).toBeTruthy();
    rerender(<SettingsView user={person} workspace={null} section="privacy" />);
    expect(screen.getByRole("heading", { name: "Usage statistics" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Crash reports" })).toBeTruthy();
    expect(settingsSectionFrom("connected")).toBe("connected-services");
    expect(settingsSectionFrom("crash-reports")).toBe("privacy");
    expect(settingsSectionFrom("general")).toBe("general");
    expect(settingsSectionFrom("billing")).toBeNull();
    expect(settingsSectionFrom(null)).toBeNull();
  });

  it("goes from Google and Microsoft in security to Connected services", () => {
    render(<SettingsView user={person} workspace={null} />);
    fireEvent.click(screen.getByRole("tab", { name: "Sign-in and security" }));
    fireEvent.click(screen.getByText("Security settings"));
    expect(screen.getByText("Linked accounts")).toBeTruthy();
  });

  it("shows a guest what this device keeps, and nothing of an account", () => {
    render(<SettingsView user={null} workspace={null} section="security" />);
    expect(screen.getAllByRole("tab").map((tab) => tab.textContent)).toEqual(["General", "Annotations", "Connected services", "Privacy"]);
    expect(screen.getByText("Not signed in")).toBeTruthy();
  });
});
