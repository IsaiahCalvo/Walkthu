// @vitest-environment jsdom
import { act } from "react";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { WalkthroughCard } from "./walkthrough-card";
import type { Walkthrough } from "./home-types";

vi.mock("../walkthrough-thumbnail", () => ({
  WalkthroughThumbnail: () => null,
}));

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const walkthrough = {
  id: "walk-1",
  name: "Site",
  address: null,
  status: "draft",
  updated_at: "2026-11-14T12:00:00Z",
  owner_id: "user-1",
} as unknown as Walkthrough;

function renderCard(onOpenIntent: () => void, layout: "grid" | "list" = "grid") {
  const view = render(
    <WalkthroughCard
      w={walkthrough}
      updatedAtReferenceTimeMs={Date.parse("2026-11-14T12:00:00Z")}
      layout={layout}
      selectMode={false}
      selected={false}
      onClick={() => {}}
      onOpenIntent={onOpenIntent}
    />,
  );
  return view.container.querySelector("[data-walkthrough-card]")!;
}

describe("WalkthroughCard open intent", () => {
  it("fires at once on press, in both layouts", () => {
    for (const layout of ["grid", "list"] as const) {
      const onOpenIntent = vi.fn();
      fireEvent.pointerDown(renderCard(onOpenIntent, layout));
      expect(onOpenIntent).toHaveBeenCalledTimes(1);
      cleanup();
    }
  });

  it("fires after a short hover but not for a pointer sweeping past", () => {
    vi.useFakeTimers();
    const onOpenIntent = vi.fn();
    const card = renderCard(onOpenIntent);
    fireEvent.pointerEnter(card);
    fireEvent.pointerLeave(card);
    act(() => vi.advanceTimersByTime(200));
    expect(onOpenIntent).not.toHaveBeenCalled();
    fireEvent.pointerEnter(card);
    act(() => vi.advanceTimersByTime(200));
    expect(onOpenIntent).toHaveBeenCalledTimes(1);
  });
});
