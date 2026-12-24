// @vitest-environment jsdom
// KAL-1005: a note typed a moment before Send to Plot was missing from the job file.
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { notSentWarning, sendWorkFirst } from "./send-work-first";

const sync = vi.hoisted(() => ({ countWaitingChanges: vi.fn(), retryWaitingChanges: vi.fn() }));
vi.mock("@/components/viewer/use-sync-status", () => sync);
const typed = vi.hoisted(() => ({ sendAllTypedNow: vi.fn() }));
vi.mock("@/components/viewer/pin-layer/typed-saves", () => typed);
const desktop = vi.hoisted(() => ({ sendWaiting: vi.fn(async () => 0) }));
vi.mock("@/lib/desktop/send-waiting", () => desktop);

let online = true;
beforeEach(async () => {
  await import("./send-waiting-work");
  online = true;
  vi.spyOn(navigator, "onLine", "get").mockImplementation(() => online);
  window.__walkthroughPayloadRegistry = new Map([["w", {} as never]]);
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

async function after(ms: number) {
  const done = vi.fn();
  void sendWorkFirst("w").then(done);
  await vi.advanceTimersByTimeAsync(ms);
  return done;
}

it("sends what is being typed, then waits until all of it is on the server", async () => {
  sync.countWaitingChanges.mockResolvedValueOnce(2).mockResolvedValueOnce(1).mockResolvedValue(0);
  const done = await after(400);
  expect(typed.sendAllTypedNow).toHaveBeenCalledWith("w");
  expect(done).toHaveBeenCalledWith("");
  expect(sync.retryWaitingChanges).not.toHaveBeenCalled();
});

it("asks the outboxes to try again, then says what is still waiting", async () => {
  sync.countWaitingChanges.mockResolvedValue(3);
  const done = await after(2_000);
  expect(sync.retryWaitingChanges).toHaveBeenCalledOnce();
  expect(done).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(10_000);
  expect(done).toHaveBeenCalledWith(notSentWarning(3));
  expect(notSentWarning(3)).toMatch(/^3 changes on this device/);
});

it("does not wait with no connection", async () => {
  online = false;
  sync.countWaitingChanges.mockResolvedValue(1);
  expect(await after(0)).toHaveBeenCalledWith(notSentWarning(1));
});

it("empties the outboxes itself for a walk that isn't open (a send from Home)", async () => {
  window.__walkthroughPayloadRegistry = new Map();
  sync.countWaitingChanges.mockResolvedValue(1);
  await after(2_000);
  expect(desktop.sendWaiting).toHaveBeenCalledWith("w");
  expect(sync.retryWaitingChanges).not.toHaveBeenCalled();
});
