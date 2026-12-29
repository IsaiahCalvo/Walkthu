import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ reached: true, walk: vi.fn(), file: vi.fn(), sent: vi.fn(async () => "2 changes are not in it.") }));
vi.mock("@/lib/server-watch", () => ({ serverReached: () => mocks.reached }));
vi.mock("@/lib/send-work-first", () => ({ sendWorkFirst: mocks.sent }));
vi.mock("@/lib/desktop/walk-on-device", () => ({ walkOnDevice: mocks.walk, deviceWalkFile: mocks.file }));

import { fetchWalkFile, fromServerOrDevice } from "./walk-file-source";

beforeEach(() => {
  mocks.reached = true;
  mocks.walk.mockResolvedValue({ walk: { id: "w1" }, file: vi.fn() });
  mocks.file.mockImplementation(async () => new Response("from here"));
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("where a walk's file comes from", () => {
  it("takes the server's while it answers, and says what that one goes without", async () => {
    const fetched = vi.fn(async () => new Response("from the server"));
    vi.stubGlobal("fetch", fetched);
    const { response, notSent } = await fetchWalkFile("w1", "kvjob");
    expect(await response.text()).toBe("from the server");
    expect(notSent).toBe("2 changes are not in it.");
    expect(fetched).toHaveBeenCalledWith("/api/walkthroughs/w1/kvjob", { cache: "no-store" });
    expect(mocks.walk).not.toHaveBeenCalled();
  });

  it("makes it here with no connection, without waiting for the server", async () => {
    mocks.reached = false;
    const fetched = vi.fn();
    vi.stubGlobal("fetch", fetched);
    const { response, notSent } = await fetchWalkFile("w1", "node-list?format=xlsx");
    expect(await response.text()).toBe("from here");
    expect(notSent).toBe("");
    expect(mocks.file).toHaveBeenCalledWith("w1", "node-list?format=xlsx");
    expect(fetched).not.toHaveBeenCalled();
    expect(mocks.sent).not.toHaveBeenCalled();
  });

  it("makes it here when no answer comes, but never after a no", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("Failed to fetch"); }));
    expect(await (await fetchWalkFile("w1", "kvjob")).response.text()).toBe("from here");
    vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 404 })));
    expect((await fetchWalkFile("w1", "kvjob")).response.status).toBe(404);
    const device = vi.fn();
    await expect(fromServerOrDevice("w1", async () => { throw new Error("You can’t open this."); }, device)).rejects.toThrow("You can’t open this.");
    expect(device).not.toHaveBeenCalled();
  });

  it("fails as before when the walk isn't kept here", async () => {
    mocks.walk.mockResolvedValue(null);
    mocks.reached = false;
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("Failed to fetch"); }));
    await expect(fetchWalkFile("w1", "kvjob")).rejects.toThrow("Failed to fetch");
  });
});
