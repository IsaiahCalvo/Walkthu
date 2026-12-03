// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/app/actions/share-actions", () => ({ inviteViewerAction: vi.fn() }));

import { expiryPolicyToTimestamp } from "@/lib/share-links";
import { customExpiryDayRange, endOfLocalDay, withLocalEndOfDay } from "./share-expiry-day";
import { PublicLinksSection } from "./share-modal-sections";

function section(expiryChoice: "7d" | "custom" = "7d") {
  return render(
    <PublicLinksSection
      active={[]}
      revoked={[]}
      showRevoked={false}
      expiryChoice={expiryChoice}
      customExpiry=""
      busy={false}
      error={null}
      copyFeedback={null}
      onExpiryChoiceChange={vi.fn()}
      onCustomExpiryChange={vi.fn()}
      onCreate={vi.fn()}
      onCopy={vi.fn()}
      onRevoke={vi.fn()}
      onToggleRevoked={vi.fn()}
    />,
  );
}

function localDay(date: Date) {
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${m}-${d}`;
}

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

// #644: Never expires was offered, but the server always refuses it.
describe("Share expiry choices", () => {
  it("doesn't offer Never expires", () => {
    section();
    const labels = screen.getAllByRole("option").map((option) => option.textContent);
    expect(labels).not.toContain("Never expires");
    expect(labels).toEqual(["Expires in 7 days", "Expires in 30 days", "Custom date…"]);
  });

  it("limits the custom date to today through 29 days on", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 3, 20, 0));
    section("custom");
    const input = screen.getByLabelText("Expiry date") as HTMLInputElement;
    expect(input.min).toBe("2026-12-03");
    expect(input.max).toBe("2027-01-01");
  });
});

// #646: a picked day was read as UTC midnight, so "today" failed in a US evening.
describe("Share custom expiry day", () => {
  it("accepts today late in the evening", () => {
    vi.useFakeTimers();
    const evening = new Date(2026, 11, 3, 20, 0);
    vi.setSystemTime(evening);
    const policy = withLocalEndOfDay({ customExpiresAt: localDay(evening) });
    const at = expiryPolicyToTimestamp(policy!);
    expect(at).toBe(new Date(2026, 11, 3, 23, 59, 59, 999).toISOString());
  });

  it("accepts the last day the date field offers", () => {
    vi.useFakeTimers();
    const now = new Date(2026, 11, 3, 0, 5);
    vi.setSystemTime(now);
    const { max } = customExpiryDayRange(now);
    expect(expiryPolicyToTimestamp(withLocalEndOfDay({ customExpiresAt: max })!)).not.toBeNull();
  });

  it("reads a bare day from an older copy as the end of that day", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-03T20:00:00.000Z"));
    expect(expiryPolicyToTimestamp({ customExpiresAt: "2026-12-03" })).toBe(
      "2026-12-03T23:59:59.999Z",
    );
  });

  it("leaves exact times and presets alone", () => {
    expect(withLocalEndOfDay("7d")).toBe("7d");
    expect(withLocalEndOfDay({ customExpiresAt: "2026-12-03T10:00:00.000Z" })).toEqual({
      customExpiresAt: "2026-12-03T10:00:00.000Z",
    });
    expect(endOfLocalDay("not a day")).toBeNull();
  });
});
