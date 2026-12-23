// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_USER_PREFERENCES } from "@/lib/user-preferences";
import { SettingsView } from "./settings-view";

vi.mock("./settings-account-section", () => ({
  AccountSection: () => <div>Account settings</div>,
}));
vi.mock("./settings-appearance-section", () => ({
  AppearanceSection: () => <div>Appearance settings</div>,
}));
vi.mock("./settings-capture-section", () => ({
  CaptureAudioSection: () => <div>Capture settings</div>,
}));
vi.mock("./settings-manage-account-section", () => ({
  ManageAccountSection: () => <div>Manage account settings</div>,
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
    const nav = screen.getByLabelText("Settings navigation");
    const labels = Array.from(nav.querySelectorAll("button")).map((b) => b.textContent);
    expect(labels).toEqual(["General", "Annotations", "Nodes", "Capture & Audio", "Connected services", "Subscription"]);
    expect(screen.getByText("Account settings")).toBeTruthy();
    fireEvent.click(screen.getByRole("tab", { name: "Subscription" }));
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

    const settingsNavigation = screen.getByLabelText("Settings navigation");
    const stickyNavigationContent = settingsNavigation.firstElementChild;
    expect(settingsNavigation.className).not.toMatch(
      /overflow-y-(?:auto|scroll)/,
    );
    expect(stickyNavigationContent?.className).toMatch(/\bsticky\b/);
    expect(stickyNavigationContent?.className).toMatch(/\btop-0\b/);
  });
});
