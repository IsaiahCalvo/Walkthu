// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { syncStatusView } from "@/lib/sync-status";
import { SyncStatusControl } from "./sync-status-rail";
import { countWaitingChanges } from "./use-sync-status";
import { keepPendingNode } from "./pin-layer/node-outbox";

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

describe("syncStatusView words (Survey's syncStatusViewModel)", () => {
  it("says Up to date with a green dot when nothing waits", () => {
    const view = syncStatusView({ online: true, waiting: 0 });
    expect(view).toMatchObject({ state: "synced", dot: "var(--ok)", label: "Up to date" });
    expect(view.message).toBe("Everything is backed up to the cloud.");
  });

  it("says Saving... while changes go up", () => {
    const view = syncStatusView({ online: true, waiting: 2 });
    expect(view).toMatchObject({ state: "syncing", dot: "var(--warn)", label: "Saving..." });
    expect(view.message).toBe("Changes are saved locally and backing up now.");
  });

  it("says how many are saved locally when offline", () => {
    const view = syncStatusView({ online: false, waiting: 3 });
    expect(view).toMatchObject({ state: "offline", dot: "var(--danger)", label: "Offline · 3 saved locally" });
    expect(view.message).toBe("You are offline; changes are safe on this device and sync when you are back.");
  });

  it("says Offline when offline with nothing waiting", () => {
    const view = syncStatusView({ online: false, waiting: 0 });
    expect(view).toMatchObject({ state: "offline", label: "Offline" });
    expect(view.message).toMatch(/^You are offline; new changes are saved on this device/);
  });

  it("says Saved locally when sending has stalled with a connection", () => {
    const view = syncStatusView({ online: true, waiting: 4, stalled: true });
    expect(view).toMatchObject({ state: "offline", dot: "var(--danger)", label: "Saved locally" });
    expect(view.message).toBe("4 changes are safe locally and waiting to back up.");
    expect(syncStatusView({ online: true, waiting: 1, stalled: true }).message).toBe(
      "1 change is safe locally and waiting to back up.",
    );
  });

  it("never says Up to date once the sign-in has ended (#1075)", () => {
    const view = syncStatusView({ online: true, waiting: 0, signedOut: true });
    expect(view).toMatchObject({ state: "offline", dot: "var(--danger)", label: "Not saved", signIn: true });
  });
});

describe("SyncStatusControl", () => {
  it("opens its card by itself to ask for a new sign-in, and closes it once signed in", () => {
    window.history.replaceState(null, "", "/walkthroughs/w1?page=2");
    const { rerender } = render(<SyncStatusControl status={syncStatusView({ online: true, waiting: 0 })} badge="right" />);
    expect(screen.queryByRole("dialog")).toBeNull();
    rerender(<SyncStatusControl status={syncStatusView({ online: true, waiting: 0, signedOut: true })} badge="right" />);
    expect(screen.getByRole("dialog").textContent).toContain("Your sign-in expired");
    expect(screen.getByRole("link", { name: "Sign in" }).getAttribute("href")).toBe("/auth?next=%2Fwalkthroughs%2Fw1%3Fpage%3D2");
    rerender(<SyncStatusControl status={syncStatusView({ online: true, waiting: 0 })} badge="right" />);
    expect(screen.queryByRole("link", { name: "Sign in" })).toBeNull();
  });


  it.each([
    [{ online: true, waiting: 0 }, "var(--ok)"],
    [{ online: true, waiting: 1 }, null],
    [{ online: false, waiting: 2 }, "var(--danger)"],
  ])("shows Survey's compact chip: a 10px dot or a spinner, the words in the tooltip (%o)", (facts, dot) => {
    const status = syncStatusView(facts);
    render(<SyncStatusControl status={status} />);
    const name = status.label.replace(/\.\.\.$/, "");
    const button = screen.getByRole("button", { name: new RegExp(`^${name}\\.`) });
    expect(button.textContent).toBe("");
    expect(button.getAttribute("data-tip")).toBe(status.label);
    const mark = button.querySelector("span[aria-hidden='true']") as HTMLElement;
    if (dot) {
      expect(mark.style.background).toBe(dot);
      expect(mark.className).toContain("h-2.5 w-2.5");
    } else {
      expect(mark.className).toContain("app-spinner");
      expect(mark.style.width).toBe("14px");
    }
  });

  it("opens Survey's details card with Retry now when changes are stuck", () => {
    const onRetry = vi.fn();
    render(
      <SyncStatusControl status={syncStatusView({ online: true, waiting: 2, stalled: true })} onRetry={onRetry} />,
    );
    fireEvent.click(screen.getByRole("button", { name: /^Saved locally\./ }));
    const card = screen.getByRole("dialog", { name: "Sync status details" });
    expect(card.textContent).toContain("2 changes are safe locally and waiting to back up.");
    fireEvent.click(screen.getByRole("button", { name: "Retry now" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("closes the card on Escape", () => {
    render(<SyncStatusControl status={syncStatusView({ online: false, waiting: 0 })} onRetry={() => {}} />);
    const button = screen.getByRole("button", { name: /^Offline\./ });
    fireEvent.click(button);
    expect(button.getAttribute("aria-expanded")).toBe("true");
    fireEvent.keyDown(document, { key: "Escape" });
    expect(button.getAttribute("aria-expanded")).toBe("false");
  });

  it("claims Escape before an already-open Node card and restores focus", () => {
    const nodeClose = vi.fn();
    const nodeKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented) nodeClose();
    };
    document.addEventListener("keydown", nodeKeyDown);
    try {
      render(<SyncStatusControl status={syncStatusView({ online: false, waiting: 0 })} onRetry={vi.fn()} />);
      const button = screen.getByRole("button", { name: /^Offline\./ });
      fireEvent.click(button);
      const retry = screen.getByRole("button", { name: "Retry now" });
      expect(retry.classList).toContain("pointer-coarse:h-11");
      expect(retry.classList).toContain("pointer-coarse:w-11");
      retry.focus();

      expect(fireEvent.keyDown(retry, { key: "Escape" })).toBe(false);
      expect(button.getAttribute("aria-expanded")).toBe("false");
      expect(document.activeElement).toBe(button);
      expect(nodeClose).not.toHaveBeenCalled();

      fireEvent.keyDown(button, { key: "Escape" });
      expect(nodeClose).toHaveBeenCalledTimes(1);
    } finally {
      document.removeEventListener("keydown", nodeKeyDown);
    }
  });

  it("opens the details card when Up to date is clicked and supports Retry now and Escape (#414)", () => {
    const onRetry = vi.fn();
    render(<SyncStatusControl status={syncStatusView({ online: true, waiting: 0 })} onRetry={onRetry} />);
    const button = screen.getByRole("button", { name: /^Up to date\./ });
    fireEvent.click(button);

    const card = screen.getByRole("dialog", { name: "Sync status details" });
    expect(button.getAttribute("aria-expanded")).toBe("true");
    expect(card.textContent).toContain("Up to date");
    expect(card.textContent).toContain("Everything is backed up to the cloud.");

    fireEvent.keyDown(document, { key: "Escape" });
    expect(button.getAttribute("aria-expanded")).toBe("false");

    fireEvent.click(button);
    fireEvent.click(screen.getByRole("button", { name: "Retry now" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(button.getAttribute("aria-expanded")).toBe("false");
  });
});

describe("countWaitingChanges", () => {
  it("adds up what the offline outboxes keep for one walkthrough", async () => {
    keepPendingNode({
      tempId: "optimistic-a",
      clientId: "a",
      walkthroughId: "w1",
      floorId: "f1",
      pageIndex: 0,
      xPct: 0.5,
      yPct: 0.5,
      nodeTypeId: null,
      title: "Node 1",
      placedAt: "2026-11-24T00:00:00.000Z",
    });
    window.localStorage.setItem("walkthrough:w1:notes", "typed offline");
    window.localStorage.setItem("walkthrough:w2:notes", "another plan");
    let count = 0;
    await act(async () => {
      count = await countWaitingChanges("w1");
    });
    expect(count).toBe(2);
  });
});

// Owner 2026-12-08: the sync status is the dot on your picture, not a chip.
describe("SyncStatusControl as the avatar's dot", () => {
  it("is an 8px dot with a ring on a 14px target, amber while saving (no spinner)", () => {
    const status = syncStatusView({ online: true, waiting: 1 });
    render(<SyncStatusControl status={status} badge="right" />);
    const button = screen.getByRole("button", { name: /^Saving\./ });
    expect(button.getAttribute("data-sync-badge")).toBe("syncing");
    expect(button.className).toContain("h-3.5 w-3.5");
    const dot = button.querySelector("span[aria-hidden='true']") as HTMLElement;
    expect(dot.className).toContain("h-2 w-2");
    expect(dot.className).toContain("border-2");
    expect(dot.style.background).toBe("var(--warn)");
  });

  it.each([
    ["right", "wt-card-in-left"],
    ["up", "wt-card-in-up"],
  ] as const)("opens the same details card %s of it, sliding from it", (side, motion) => {
    render(<SyncStatusControl status={syncStatusView({ online: false, waiting: 2 })} badge={side} />);
    fireEvent.click(screen.getByRole("button", { name: /^Offline/ }));
    const card = screen.getByRole("dialog", { name: "Sync status details" });
    expect(card.className).toContain(motion);
  });

  it("draws its card at the page's top level, above the viewer's toolbar and rail", () => {
    const onRetry = vi.fn();
    const { container } = render(
      <SyncStatusControl status={syncStatusView({ online: false, waiting: 2 })} onRetry={onRetry} badge="right" />,
    );
    fireEvent.click(screen.getByRole("button", { name: /^Offline/ }));
    const card = screen.getByRole("dialog", { name: "Sync status details" });
    expect(container.contains(card)).toBe(false);
    // A press inside the moved card is not a press outside: it stays open.
    fireEvent.pointerDown(card);
    expect(screen.getByRole("dialog", { name: "Sync status details" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Retry now" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});
