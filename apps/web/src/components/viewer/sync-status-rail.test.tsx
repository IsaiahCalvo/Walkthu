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

describe("syncStatusView words", () => {
  it("says Saved when nothing waits", () => {
    const view = syncStatusView({ online: true, waiting: 0 });
    expect(view).toMatchObject({ state: "saved", tone: "ok", label: "Saved", short: "Saved" });
  });

  it("says Saving… while changes go up", () => {
    const view = syncStatusView({ online: true, waiting: 2 });
    expect(view).toMatchObject({ state: "saving", tone: "warn", label: "Saving…", short: "Saving" });
    expect(view.detail).toBe("Sending 2 changes.");
  });

  it("says how many wait when offline", () => {
    const view = syncStatusView({ online: false, waiting: 3 });
    expect(view).toMatchObject({ state: "offline", tone: "warn", label: "Offline, 3 waiting", short: "Offline" });
    expect(view.detail).toBe("3 changes kept on this device. They save when you're back online.");
    expect(syncStatusView({ online: false, waiting: 1 }).detail).toMatch(/^1 change kept/);
  });

  it("says Offline, all saved when offline with nothing waiting", () => {
    expect(syncStatusView({ online: false, waiting: 0 }).label).toBe("Offline, all saved");
  });

  it("says waiting to save when sending has stalled with a connection", () => {
    const view = syncStatusView({ online: true, waiting: 4, stalled: true });
    expect(view).toMatchObject({ state: "waiting", tone: "warn", label: "4 waiting to save", short: "Waiting" });
  });
});

describe("SyncStatusControl", () => {
  it.each([
    [{ online: true, waiting: 0 }, "Saved", "var(--ok)"],
    [{ online: true, waiting: 1 }, "Saving", null],
    [{ online: false, waiting: 2 }, "Offline", "var(--warn)"],
  ])("shows a word beside the mark, never colour alone (%o)", (facts, word, dot) => {
    const status = syncStatusView(facts);
    render(<SyncStatusControl status={status} />);
    const button = screen.getByRole("button", { name: new RegExp(`^${status.label.replace("…", ".")}`) });
    expect(button.textContent).toBe(word);
    expect(button.getAttribute("data-tip")).toBe(status.label);
    const mark = button.querySelector("span[aria-hidden='true']") as HTMLElement;
    if (dot) expect(mark.style.background).toBe(dot);
    else expect(mark.className).toContain("app-spinner");
  });

  it("opens a card with the whole story, and Try again when sending stalled", () => {
    const onRetry = vi.fn();
    render(
      <SyncStatusControl status={syncStatusView({ online: true, waiting: 2, stalled: true })} onRetry={onRetry} />,
    );
    fireEvent.click(screen.getByRole("button", { name: /^2 waiting to save/ }));
    const card = screen.getByRole("dialog", { name: "Sync status" });
    expect(card.textContent).toContain("2 changes kept on this device haven't reached the server yet.");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("closes the card on Escape and has no Try again while saved", () => {
    render(<SyncStatusControl status={syncStatusView({ online: true, waiting: 0 })} onRetry={() => {}} />);
    const button = screen.getByRole("button", { name: /^Saved/ });
    fireEvent.click(button);
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
    fireEvent.keyDown(document, { key: "Escape" });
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
