// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_USER_PREFERENCES } from "@/lib/user-preferences";
import { CaptureAudioSection } from "./settings-capture-section";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}));

vi.mock("@/app/actions/account-actions", () => ({
  updateAccountSettingsAction: vi.fn(),
}));

describe("CaptureAudioSection", () => {
  afterEach(() => {
    cleanup();
  });

  it("uses truthful server-local and entitlement-neutral transcription copy", () => {
    render(
      <CaptureAudioSection
        user={{
          id: "user-1",
          email: "owner@example.com",
          verifiedDeletionEmail: "owner@example.com",
          displayName: "Owner",
          preferences: DEFAULT_USER_PREFERENCES,
          accountPlan: "free",
          billingPlanId: "free",
        }}
      />,
    );

    expect(
      screen.getByText(
        "Free account. Transcription availability and usage limits depend on account configuration.",
      ),
    ).toBeTruthy();
    expect(
      screen.getByText(
        "Auto uses cloud transcription when available and can fall back to server-local processing when configured. Offline uses server-local processing only.",
      ),
    ).toBeTruthy();
    expect(screen.getByText("Device-local pack")).toBeTruthy();
    expect(screen.getByText("Not shipped")).toBeTruthy();
    expect(screen.getByText("Unavailable")).toBeTruthy();
    expect(
      screen.getByText(
        "Walkthru does not currently ship a device-local transcription pack for web or mobile.",
      ),
    ).toBeTruthy();
    expect(
      screen.getByText(
        "Web Offline uses server-local processing, not this device.",
      ),
    ).toBeTruthy();
    expect(
      screen.getByRole("heading", { name: "Capture & Audio" }),
    ).toBeTruthy();

    expect(screen.queryByText(/60 cloud minutes\/month/i)).toBeNull();
    expect(screen.queryByText(/install the offline pack from the mobile app/i)).toBeNull();
  });
});
