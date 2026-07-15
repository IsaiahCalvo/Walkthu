import { describe, expect, it, vi } from "vitest";

vi.mock("react-native", () => ({ Text: "Text" }));

import { DashboardSyncStatus } from "./DashboardSyncStatus";

describe("dashboard sync status accessibility", () => {
  it("announces status changes politely to TalkBack", () => {
    const status = DashboardSyncStatus({ message: "Offline." });

    expect(status?.props).toMatchObject({
      accessibilityLiveRegion: "polite",
      accessibilityRole: "alert",
      accessible: true,
      children: "Offline.",
    });
  });

  it("renders nothing without a status message", () => {
    expect(DashboardSyncStatus({ message: null })).toBeNull();
  });
});
