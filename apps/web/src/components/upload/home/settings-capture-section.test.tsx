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
  getDailyCloudTranscriptionQuotaAction: vi.fn(async () => ({
    remainingSeconds: 7_140, limitSeconds: 10_800,
  })),
}));

describe("CaptureAudioSection", () => {
  afterEach(() => {
    cleanup();
  });

  it("shows the remaining rolling daily cloud transcription time for eligible accounts", async () => {
    render(<CaptureAudioSection user={{
      id: "user-1", email: null, verifiedDeletionEmail: null, displayName: null,
      preferences: DEFAULT_USER_PREFERENCES, accountPlan: "pro", billingPlanId: "pro_50",
    }} />);
    expect(screen.getByText("Checking usage…")).toBeTruthy();
    expect(await screen.findByText("119 of 180 minutes left")).toBeTruthy();
    expect(screen.getByText("Rolling 24 hours")).toBeTruthy();
  });

  it("says what each mode does, in the user's words", () => {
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
        "Free account. Cloud transcription and its limits depend on your account.",
      ),
    ).toBeTruthy();
    expect(
      screen.getByText(
        "Auto uses cloud transcription when your account has it. Offline never uses it, so a recording may have no transcript.",
      ),
    ).toBeTruthy();
    // Words for the user, never for us (phone check W28).
    expect(screen.queryByText(/server-local|configured|shipped|LLM/i)).toBeNull();
    expect(screen.getByRole("heading", { name: "Transcription" })).toBeTruthy();
    // Settings that no code reads are not offered.
    expect(screen.queryByText(/Audio quality|Auto-pause|Photo size/)).toBeNull();

    expect(screen.queryByText(/60 cloud minutes\/month/i)).toBeNull();
    expect(screen.queryByText(/install the offline pack from the mobile app/i)).toBeNull();
  });
});
