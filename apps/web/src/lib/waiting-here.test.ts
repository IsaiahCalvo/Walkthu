import { beforeEach, expect, it, vi } from "vitest";
import { countWaitingWalks } from "./waiting-here";

const mocks = vi.hoisted(() => ({ named: [] as string[], fresh: [] as { id: string }[], count: vi.fn() }));
vi.mock("@/lib/send-from-home", () => ({ SERVER_ID: /^[0-9a-f]{8}-/ }));
vi.mock("@/lib/waiting-walks", () => ({ waitingWalks: async () => mocks.named }));
vi.mock("@/lib/desktop/new-walk-list", () => ({ listNewWalks: () => mocks.fresh }));
vi.mock("@/lib/desktop/send-waiting", () => ({ countUnsent: mocks.count }));

beforeEach(() => {
  mocks.named = [];
  mocks.fresh = [];
  mocks.count.mockReset().mockResolvedValue(0);
});

it("counts a walk only when something in it still waits, and one the server never had", async () => {
  expect(await countWaitingWalks()).toBe(0);
  expect(mocks.count).not.toHaveBeenCalled();
  mocks.named = ["aaaaaaaa-1", "bbbbbbbb-2", "a file with no account"];
  mocks.count.mockImplementation(async (id: string) => (id === "bbbbbbbb-2" ? 3 : 0));
  mocks.fresh = [{ id: "new" }];
  expect(await countWaitingWalks()).toBe(2);
  expect(mocks.count.mock.calls.flat()).toEqual(["aaaaaaaa-1", "bbbbbbbb-2"]);
});
