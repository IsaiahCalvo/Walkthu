// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TranscriptionReadyProvider } from "@/components/transcription-ready-context";
import { DEFAULT_USER_PREFERENCES } from "@/lib/user-preferences";
import { openSettings, settingRow, settingsOn, settingsUser } from "@/test/open-settings";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}));

vi.mock("@/app/actions/account-actions", () => ({
  updateAccountSettingsAction: vi.fn(),
  getCloudTranscriptionQuotaAction: vi.fn(async () => ({
    per: "day", remainingSeconds: 7_140, limitSeconds: 10_800,
  })),
}));

describe("Settings > Photos and audio", () => {
  afterEach(() => {
    cleanup();
  });

  it("shows the remaining rolling daily cloud transcription time for eligible accounts", async () => {
    openSettings("media", { user: settingsUser({ accountPlan: "pro", billingPlanId: "pro_50" }) });
    expect(screen.getByText("Checking…")).toBeTruthy();
    expect(await screen.findByText("119 of 180 minutes left for these 24 hours")).toBeTruthy();
    expect(screen.getByText("Cloud transcription")).toBeTruthy();
  });

  it("uses no developer words, and offers only controls the app follows", () => {
    const { container } = openSettings("media");
    for (const id of ["photo-size", "audio-quality", "transcription"]) expect(settingRow(id)).toBeTruthy();
    expect(screen.queryByText(/silence/i)).toBeNull();
    expect(container.textContent).not.toMatch(/server-local|not shipped|configured|LLM/i);
  });

  it("offers a transcription mode only where there is more than one", () => {
    const at = (local: boolean, mode: "auto" | "offline") => {
      cleanup();
      render(
        <TranscriptionReadyProvider value={{ cloud: true, local }}>
          {settingsOn("media", { user: settingsUser({ preferences: { ...DEFAULT_USER_PREFERENCES, transcriptionMode: mode } }) })}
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
