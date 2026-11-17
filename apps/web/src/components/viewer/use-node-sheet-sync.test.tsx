// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { addWalkthroughEventListener, dispatchWalkthroughEvent } from "@/lib/walkthrough-events";

const nodeSheetStatusAction = vi.fn();
const syncNodeSheetAction = vi.fn();
const linkNodeSheetAction = vi.fn();
const unlinkNodeSheetAction = vi.fn();
const nodeSheetChangedAction = vi.fn();

vi.mock("@/utils/supabase/client", () => ({ createClient: () => ({}) }));
vi.mock("@/components/upload/microsoft-code-box", () => ({ MicrosoftCodeBox: () => null }));
vi.mock("@/lib/use-web-feature", () => ({ useWebFeatureOn: () => true }));
vi.mock("./viewer-active-state", () => ({ useViewerActiveState: () => ({ isActive: true, walkthroughId: "w1" }) }));
vi.mock("@/app/actions/node-sheet-actions", () => ({
  nodeSheetStatusAction: (...args: unknown[]) => nodeSheetStatusAction(...args),
  syncNodeSheetAction: (...args: unknown[]) => syncNodeSheetAction(...args),
  linkNodeSheetAction: (...args: unknown[]) => linkNodeSheetAction(...args),
  unlinkNodeSheetAction: (...args: unknown[]) => unlinkNodeSheetAction(...args),
  nodeSheetChangedAction: (...args: unknown[]) => nodeSheetChangedAction(...args),
}));

import { SyncNodeListWithExcel } from "./sync-node-list-with-excel";
import { nextNodeSheetStep, useNodeSheetSync } from "./use-node-sheet-sync";

const link = { name: "Collier - nodes.xlsx", webUrl: null, lastSyncedAt: null };
const synced = (extra: Record<string, unknown> = {}) => ({
  ok: true,
  link: { ...link, lastSyncedAt: new Date().toISOString() },
  broughtIn: 0,
  clashes: [],
  refused: [],
  keptRows: 0,
  ...extra,
});

function Harness() {
  const sheet = useNodeSheetSync({ walkthroughId: "w1", enabled: true });
  return (
    <>
      <span data-testid="attention">{sheet.needsAttention ? "yes" : "no"}</span>
      <SyncNodeListWithExcel sheet={sheet} />
    </>
  );
}

async function advance(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

describe("useNodeSheetSync", () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.useFakeTimers({ shouldAdvanceTime: true });
    nodeSheetStatusAction.mockResolvedValue({ ready: true, link });
    nodeSheetChangedAction.mockResolvedValue({ ok: true, changed: false });
    syncNodeSheetAction.mockImplementation(async () => synced());
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  it("checks the workbook on its own and syncs when Excel changed it, showing what came in", async () => {
    const reloads: string[] = [];
    const stop = addWalkthroughEventListener("walkthrough.content.reload", ({ detail }) => reloads.push(detail.walkthroughId));
    render(<Harness />);
    expect(await screen.findByText(/Syncs on its own\./)).toBeTruthy();

    // The first check runs soon after opening; nothing changed.
    await advance(6_000);
    expect(nodeSheetChangedAction).toHaveBeenCalledTimes(1);
    expect(syncNodeSheetAction).not.toHaveBeenCalled();

    // A minute later someone has typed in Excel.
    nodeSheetChangedAction.mockResolvedValue({ ok: true, changed: true });
    syncNodeSheetAction.mockImplementation(async () => synced({ broughtIn: 2 }));
    await advance(30_000);
    expect(nodeSheetChangedAction).toHaveBeenCalledTimes(1);
    await advance(31_000);
    await vi.waitFor(() => expect(syncNodeSheetAction).toHaveBeenCalledWith("w1"));
    expect(await screen.findByText("Synced. 2 changes came in from Excel.")).toBeTruthy();
    expect(reloads).toEqual(["w1"]);
    stop();
  });

  it("a Node change syncs a little after the last change, quietly when nothing came in", async () => {
    render(<Harness />);
    await screen.findByText(/Syncs on its own\./);
    await advance(6_000);

    act(() => dispatchWalkthroughEvent("walkthrough.node.updated", { walkthroughId: "w1", nodeId: "n1", fields: { title: "C-1-01" } }));
    await advance(10_000);
    act(() => dispatchWalkthroughEvent("walkthrough.notes.saved", { walkthroughId: "w1", scope: "node", id: "n1" }));
    await advance(15_000);
    expect(syncNodeSheetAction).not.toHaveBeenCalled();
    await advance(10_000);
    await vi.waitFor(() => expect(syncNodeSheetAction).toHaveBeenCalledTimes(1));
    expect(screen.queryByText(/^Synced\./)).toBeNull();
    expect(screen.getByText(/^Synced just now\./)).toBeTruthy();
  });

  it("stops and flags the menu when Microsoft needs connecting again", async () => {
    nodeSheetChangedAction.mockResolvedValue({ ok: false, reason: "Connect Microsoft first.", code: "reconnect" });
    syncNodeSheetAction.mockResolvedValue({ ok: false, reason: "Connect Microsoft first.", code: "reconnect" });
    render(<Harness />);
    await screen.findByText(/Syncs on its own\./);
    await advance(6_000);
    expect(await screen.findByText("Connect Microsoft to keep the node list in step with Excel.")).toBeTruthy();
    expect(screen.getByTestId("attention").textContent).toBe("yes");
    await advance(120_000);
    expect(syncNodeSheetAction).toHaveBeenCalledTimes(1);
  });

  it("a failure that may pass waits and tries again, without a message", async () => {
    nodeSheetChangedAction.mockResolvedValue({ ok: true, changed: true });
    syncNodeSheetAction.mockResolvedValueOnce({ ok: false, reason: "Could not reach Microsoft.", code: "locked" });
    render(<Harness />);
    await screen.findByText(/Syncs on its own\./);
    await advance(6_000);
    await vi.waitFor(() => expect(syncNodeSheetAction).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole("alert")).toBeNull();
    await advance(30_000);
    expect(syncNodeSheetAction).toHaveBeenCalledTimes(1);
    await advance(40_000);
    await vi.waitFor(() => expect(syncNodeSheetAction).toHaveBeenCalledTimes(2));
  });

  it("turning it off stops the timer and is kept on this device; a press still syncs", async () => {
    render(<Harness />);
    fireEvent.click(await screen.findByRole("button", { name: "Turn off" }));
    expect(screen.getByText(/Syncs when you press it\./)).toBeTruthy();
    expect(window.localStorage.getItem("walkthru:node-sheet-live:w1")).toBe("off");
    await advance(120_000);
    expect(nodeSheetChangedAction).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("menuitem", { name: "Sync node list with Excel" }));
    expect(await screen.findByText("Synced. Nothing new came in from Excel.")).toBeTruthy();
  });
});

describe("nextNodeSheetStep", () => {
  it("pushes after the quiet time, else checks once a minute", () => {
    expect(nextNodeSheetStep({ now: 100_000, dirtyAt: 0, lastCheckAt: 0 })).toBe("check");
    expect(nextNodeSheetStep({ now: 100_000, dirtyAt: 0, lastCheckAt: 50_000 })).toBeNull();
    expect(nextNodeSheetStep({ now: 100_000, dirtyAt: 90_000, lastCheckAt: 0 })).toBeNull();
    expect(nextNodeSheetStep({ now: 100_000, dirtyAt: 80_000, lastCheckAt: 0 })).toBe("push");
    expect(nextNodeSheetStep({ now: 100_000, dirtyAt: 80_000, lastCheckAt: 0, retryAt: 120_000 })).toBeNull();
  });
});
