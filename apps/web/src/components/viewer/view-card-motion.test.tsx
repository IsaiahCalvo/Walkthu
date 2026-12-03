// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ZoomFitMenu } from "./zoom-fit-menu";
import { resetPageSpread } from "./page-spread";

vi.mock("@/lib/release-channel", () => ({
  isWebFeatureOn: (key: string) => key === "view-strip",
}));

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  window.localStorage.clear();
  resetPageSpread();
});

const fits = { onFitPage: vi.fn(), onFitWidth: vi.fn(), onFitHeight: vi.fn() };

describe("View card motion (#649)", () => {
  it("slides in on the menu time and slides back out before it goes", async () => {
    render(<ZoomFitMenu zoomMode="fit-page" placement="floating" railOpen={false} {...fits} />);
    await act(async () => {});
    fireEvent.click(screen.getByRole("button", { name: "View" }));
    await act(async () => {});

    const card = screen.getByRole("dialog", { name: "View" });
    expect(card.className).toContain("wt-strip-in_var(--motion-menu)");
    expect(card.hasAttribute("data-leaving")).toBe(false);

    vi.useFakeTimers();
    fireEvent.keyDown(document, { key: "Escape" });
    const leaving = screen.getByRole("dialog", { name: "View" });
    expect(leaving.hasAttribute("data-leaving")).toBe(true);
    expect(leaving.className).toContain("wt-strip-out_var(--motion-menu-exit)");

    act(() => {
      vi.advanceTimersByTime(80);
    });
    expect(screen.queryByRole("dialog", { name: "View" })).toBeNull();
  });
});
