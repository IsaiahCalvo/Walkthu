// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TranscriptionReadyProvider } from "@/components/transcription-ready-context";
import { DEFAULT_USER_PREFERENCES } from "@/lib/user-preferences";
import { CaptureAudioSection } from "./settings-capture-section";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}));

vi.mock("@/app/actions/account-actions", () => ({
  updateAccountSettingsAction: vi.fn(),
  getCloudTranscriptionQuotaAction: vi.fn(async () => ({
    per: "day", remainingSeconds: 7_140, limitSeconds: 10_800,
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
    expect(screen.getByText("Cloud transcription, last 24 hours")).toBeTruthy();
  });

  const free = {
    id: "user-1", email: null, verifiedDeletionEmail: null, displayName: null,
    preferences: DEFAULT_USER_PREFERENCES, accountPlan: "free", billingPlanId: "free",
  } as const;

  it("shows no control that nothing in the app follows, and no developer words", () => {
    const { container } = render(<CaptureAudioSection user={free} />);
    expect(screen.getByRole("heading", { name: "Capture & Audio" })).toBeTruthy();
    expect(screen.getByText("Audio quality")).toBeTruthy();
    expect(screen.queryByText(/silence/i)).toBeNull();
    expect(screen.queryByText("Photo size")).toBeNull();
    expect(container.textContent).not.toMatch(/server-local|not shipped|configured|LLM/i);
  });

  it("offers a transcription mode only where there is more than one", () => {
    const at = (local: boolean, mode: "auto" | "offline") => {
      cleanup();
      render(
        <TranscriptionReadyProvider value={{ cloud: true, local }}>
          <CaptureAudioSection user={{ ...free, preferences: { ...DEFAULT_USER_PREFERENCES, transcriptionMode: mode } }} />
        </TranscriptionReadyProvider>,
      );
      return screen.queryByRole("radio", { name: "Offline" }) !== null;
    };
    expect(at(true, "auto")).toBe(true);
    expect(at(false, "auto")).toBe(false);
    // Someone left on Offline can still get out of it.
    expect(at(false, "offline")).toBe(true);
  });
});
