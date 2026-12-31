// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RailBookmark } from "../floor-rail-model";

// One server, and devices that each have storage of their own.
const server = vi.hoisted(() => ({
  rows: new Map<string, Record<string, unknown>>(),
  clock: 0,
  down: false,
  missing: false,
  refuse: false,
  sends: 0,
}));

vi.mock("@/utils/supabase/client", () => ({
  createClient: () => ({
    from: () => {
      let since = "";
      const answer = async (from: number, to: number) => {
        if (server.down) throw new TypeError("Failed to fetch");
        if (server.missing) return { data: null, error: { code: "PGRST205" } };
        const list = [...server.rows.values()].filter((row) => String(row.updated_at) >= since);
        return { data: list.slice(from, to + 1), error: null };
      };
      const ask = {
        select: () => ask,
        eq: () => ask,
        gte: (_column: string, at: string) => ((since = at), ask),
        order: () => ask,
        range: answer,
        upsert: async (list: Record<string, unknown>[], { ignoreDuplicates }: { ignoreDuplicates: boolean }) => {
          if (server.down) throw new TypeError("Failed to fetch");
          if (server.refuse) return { error: { code: "42501" } };
          server.sends += 1;
          for (const row of list) {
            const id = String(row.bookmark_id);
            if (ignoreDuplicates && server.rows.has(id)) continue;
            server.rows.set(id, { ...row, updated_at: new Date(Date.UTC(2027, 0, 1) + ++server.clock * 120_000).toISOString() });
          }
          return { error: null };
        },
      };
      return ask;
    },
  }),
}));

const WALK = "11111111-1111-4111-8111-111111111111";
const FLOOR = "22222222-2222-4222-8222-222222222222";
const LEGACY = `walkthrough:leftRail:bookmarks:${WALK}`;

type Store = typeof import("./bookmarks-store");
type Device = { storage: Record<string, string>; store: Store };
let current: Device | null = null;

const row = (id: string, name = id, more: Partial<RailBookmark> = {}): RailBookmark => ({
  id, name, type: "bookmark", sheetKey: `${FLOOR}:0`, floorId: FLOOR, pageIndex: 0, sheetNumber: 1, parentId: null, order: 0, ...more,
});

const onDevice = (device: Device) => {
  if (current) current.storage = { ...window.localStorage };
  window.localStorage.clear();
  for (const [key, value] of Object.entries(device.storage)) window.localStorage.setItem(key, value);
  current = device;
  return device.store;
};
async function newDevice(storage: Record<string, string> = {}): Promise<Device> {
  vi.resetModules();
  if (current) current.storage = { ...window.localStorage };
  window.localStorage.clear();
  for (const [key, value] of Object.entries(storage)) window.localStorage.setItem(key, value);
  const device = { storage, store: await import("./bookmarks-store") };
  current = device;
  return device;
}
const names = (store: Store) => store.getBookmarks(WALK).rows.map((item) => item.name);
const settle = async (store: Store) => {
  for (let turn = 0; turn < 5; turn += 1) {
    await vi.advanceTimersByTimeAsync(500);
    await store.sendBookmarks(WALK);
  }
};
const live = () => [...server.rows.values()].filter((item) => item.kind !== "file" && !item.deleted).map((item) => item.name);

describe("a walk's bookmarks", () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    Object.assign(server, { rows: new Map(), clock: 0, down: false, missing: false, refuse: false, sends: 0 });
    window.localStorage.clear();
    current = null;
  });
  afterEach(() => {
    current?.store.resetBookmarksForTests();
    vi.useRealTimers();
  });

  it("reach the person's other device, and a change there comes back", async () => {
    const phone = await newDevice();
    phone.store.openBookmarks(WALK, true);
    phone.store.changeBookmarks(WALK, (rows) => [...rows, row("a", "Lobby")]);
    await settle(phone.store);
    const desk = await newDevice();
    desk.store.openBookmarks(WALK, true);
    await settle(desk.store);
    expect(names(desk.store)).toEqual(["Lobby"]);
    desk.store.changeBookmarks(WALK, (rows) => rows.map((item) => ({ ...item, name: "Main lobby" })));
    await settle(desk.store);
    const store = onDevice(phone);
    store.openBookmarks(WALK, true);
    window.dispatchEvent(new Event("online"));
    await settle(store);
    expect(names(store)).toEqual(["Main lobby"]);
    expect(store.bookmarksWaiting(WALK)).toBe(false);
  });

  it("join what two devices kept from before they were shared, once each", async () => {
    const kept = (rows: RailBookmark[]) => ({ [LEGACY]: JSON.stringify(rows), [`${LEGACY}:files-read`]: '["file-1"]' });
    const phone = await newDevice(kept([row("p1", "Level 1"), row("p2", "Mine", { order: 1 })]));
    phone.store.openBookmarks(WALK, true);
    await settle(phone.store);
    expect(window.localStorage.getItem(LEGACY)).toBeNull();
    const folder = row("d0", "Set", { type: "folder", sheetKey: undefined, floorId: undefined, pageIndex: undefined, sheetNumber: undefined });
    const desk = await newDevice(kept([row("d1", "Level 1"), folder, row("d2", "Desk's", { parentId: "d0" })]));
    // On screen at once, before the server has answered.
    expect(names(desk.store)).toEqual(expect.arrayContaining(["Level 1", "Set", "Desk's"]));
    desk.store.openBookmarks(WALK, true);
    await settle(desk.store);
    expect(names(desk.store).sort()).toEqual(["Desk's", "Level 1", "Mine", "Set"]);
    expect(live().sort()).toEqual(["Desk's", "Level 1", "Mine", "Set"]);
    expect(desk.store.bookmarkFilesRead(WALK).has("file-1")).toBe(true);
  });

  it("keep a change made with no connection and send it later", async () => {
    const phone = await newDevice();
    phone.store.openBookmarks(WALK, true);
    await settle(phone.store);
    server.down = true;
    phone.store.changeBookmarks(WALK, (rows) => [...rows, row("a", "Roof")]);
    await settle(phone.store);
    expect(phone.store.bookmarksWaiting(WALK)).toBe(true);
    // The page is closed and opened again, still offline.
    const again = await newDevice({ ...window.localStorage });
    expect(names(again.store)).toEqual(["Roof"]);
    server.down = false;
    await again.store.sendWaitingBookmarks(WALK);
    expect(live()).toEqual(["Roof"]);
    expect(again.store.bookmarksWaiting(WALK)).toBe(false);
  });

  it("stay deleted, also when another device reads the same file, until Undo", async () => {
    const phone = await newDevice();
    phone.store.openBookmarks(WALK, true);
    await settle(phone.store);
    const own = [row("file-1:0", "Cover"), row("file-1:1", "Plans", { order: 1 })];
    phone.store.addFileBookmarks(WALK, "file-1", own);
    await settle(phone.store);
    phone.store.changeBookmarks(WALK, (rows) => rows.filter((item) => item.name !== "Cover"));
    await settle(phone.store);
    expect(live()).toEqual(["Plans"]);
    server.down = true;
    const desk = await newDevice();
    desk.store.openBookmarks(WALK, true);
    await settle(desk.store);
    desk.store.addFileBookmarks(WALK, "file-1", own);
    server.down = false;
    await settle(desk.store);
    expect(names(desk.store)).toEqual(["Plans"]);
    const store = onDevice(phone);
    store.changeBookmarks(WALK, (rows) => [own[0]!, ...rows]);
    await settle(store);
    expect(live().sort()).toEqual(["Cover", "Plans"]);
  });

  it("never lose a change made while an older one is on its way", async () => {
    const phone = await newDevice();
    phone.store.openBookmarks(WALK, true);
    phone.store.changeBookmarks(WALK, (rows) => [...rows, row("a", "One")]);
    const sending = phone.store.sendBookmarks(WALK);
    phone.store.changeBookmarks(WALK, (rows) => rows.map((item) => ({ ...item, name: "Two" })));
    await sending;
    await settle(phone.store);
    expect(names(phone.store)).toEqual(["Two"]);
    expect(live()).toEqual(["Two"]);
  });

  it("change nothing for the others when a person may only look", async () => {
    const owner = await newDevice();
    owner.store.openBookmarks(WALK, true);
    owner.store.changeBookmarks(WALK, (rows) => [...rows, row("a", "Lobby"), row("b", "Roof", { order: 1 })]);
    await settle(owner.store);
    const viewer = await newDevice();
    viewer.store.openBookmarks(WALK, false);
    await settle(viewer.store);
    viewer.store.changeBookmarks(WALK, (rows) => rows.filter((item) => item.id !== "a").map((item) => ({ ...item, name: "My roof" })));
    await settle(viewer.store);
    expect(names(viewer.store)).toEqual(["My roof"]);
    expect(viewer.store.bookmarksWaiting(WALK)).toBe(false);
    expect(live().sort()).toEqual(["Lobby", "Roof"]);
    // Later they may edit: what they changed for themselves alone gives way.
    const editor = await newDevice({ ...window.localStorage });
    editor.store.openBookmarks(WALK, true);
    await settle(editor.store);
    expect(names(editor.store)).toEqual(["Lobby", "Roof"]);
    expect(live().sort()).toEqual(["Lobby", "Roof"]);
  });

  it("stay on this device, as before, where the server has no place for them or refuses them", async () => {
    server.missing = true;
    const phone = await newDevice();
    phone.store.openBookmarks(WALK, true);
    phone.store.changeBookmarks(WALK, (rows) => [...rows, row("a", "Lobby")]);
    await settle(phone.store);
    expect(names(phone.store)).toEqual(["Lobby"]);
    expect(phone.store.bookmarksWaiting(WALK)).toBe(false);
    phone.store.changeBookmarks(WALK, () => []);
    expect(names(phone.store)).toEqual([]);
    phone.store.changeBookmarks(WALK, () => [row("b", "Roof")]);
    server.missing = false;
    server.refuse = true;
    await settle(phone.store);
    expect(names(phone.store)).toEqual(["Roof"]);
    expect(server.sends).toBe(0);
  });

  it("go into the account with a file that had none", async () => {
    const phone = await newDevice();
    const { markDeviceWalkthrough } = await import("@/lib/device-walkthrough/registry");
    markDeviceWalkthrough("device-file");
    phone.store.openBookmarks("device-file", true);
    phone.store.addFileBookmarks("device-file", "device-asset", [row("device-asset:0", "Cover"), row("device-asset:1", "Plans", { pageIndex: 3 })]);
    phone.store.changeBookmarks("device-file", (rows) => rows.filter((item) => item.name !== "Cover"));
    await settle(phone.store);
    expect(server.sends).toBe(0);
    await phone.store.handOverBookmarks("device-file", { walkthroughId: WALK, floorId: FLOOR, assetId: "file-1" });
    expect(live()).toEqual(["Plans"]);
    expect(phone.store.getBookmarks(WALK).rows[0]).toMatchObject({ floorId: FLOOR, sheetKey: `${FLOOR}:3` });
    expect(phone.store.bookmarkFilesRead(WALK).has("file-1")).toBe(true);
    expect(Object.keys(window.localStorage).filter((key) => key.includes("device-file"))).toEqual([]);
  });
});
