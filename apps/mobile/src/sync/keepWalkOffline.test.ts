import { beforeEach, describe, expect, it, vi } from "vitest";

const fx = vi.hoisted(() => ({
  engine: true,
  known: [] as { id: string }[],
  afterList: [] as { id: string }[],
  marks: [] as { id: string; version: number }[],
  remote: [] as { id: string; version: number; walkthrough_id: string }[],
  calls: [] as string[],
  photo: false as boolean | null,
  layout: null as null | { floors: { id: string; name: string; active_asset_id: string | null }[]; keep: () => Promise<void> },
  photosFail: false,
  pages: { cached: 1, total: 1 },
  source: { kind: "pdf", local: true } as { kind: string; local?: boolean; reason?: string },
}));

vi.mock("@/lib/releaseChannel", () => ({ isMobileFeatureOn: () => fx.engine }));
vi.mock("@/lib/planImage", () => ({
  planIsPhoto: async () => fx.photo,
  savePlanPagesForOffline: async (id: string) => {
    fx.calls.push(`pages ${id}`);
    return fx.pages;
  },
}));
vi.mock("@/lib/planSource", () => ({
  planSource: async (scope: { floorId: string; assetId: string; photo: boolean }) => {
    fx.calls.push(`pdf ${scope.floorId} ${scope.assetId} ${scope.photo}`);
    return fx.source;
  },
}));
vi.mock("@/lib/walkLayout", () => ({ remoteWalkLayout: async () => fx.layout }));
vi.mock("@/storage/localDatabase", () => ({
  cacheFirstFloor: async (_walk: string, _user: string, floor: string) => void fx.calls.push(`first ${floor}`),
  listCachedWalkthroughs: async () => fx.known,
  listPlanMarks: async () => fx.marks,
  storePlanMarks: async (_user: string, rows: { id: string }[]) => void fx.calls.push(`marks ${rows.map((row) => row.id)}`),
}));
vi.mock("./syncQueue", () => ({
  cacheRemoteWalkthroughs: async () => {
    fx.calls.push("list");
    fx.known = fx.afterList;
  },
  refreshWalkthroughNodes: async () => void fx.calls.push("nodes"),
  refreshWalkthroughPhotos: async () => {
    if (fx.photosFail) throw new Error("no signal");
    fx.calls.push("photos");
  },
}));
vi.mock("./remoteMarks", () => ({ REMOTE_MARK_PAGE_SIZE: 500, remoteMarks: async () => fx.remote }));

import { keepWalkOffline } from "./keepWalkOffline";

const walk = { userId: "user", walkthroughId: "walk" };
const keep = vi.fn(async () => undefined);

beforeEach(() => {
  keep.mockClear();
  Object.assign(fx, {
    engine: true, known: [{ id: "walk" }], afterList: [], marks: [], remote: [], calls: [], photo: false, photosFail: false,
    pages: { cached: 1, total: 1 }, source: { kind: "pdf", local: true },
    layout: {
      floors: [{ id: "f1", name: "First", active_asset_id: "a1" }, { id: "f2", name: "Second", active_asset_id: null }],
      keep,
    },
  });
});

describe("keeping a walk on the phone behind the web screens", () => {
  it("saves everything the phone's own plan needs with no signal", async () => {
    fx.marks = [{ id: "same", version: 2 }];
    fx.remote = [
      { id: "same", version: 2, walkthrough_id: "walk" },
      { id: "new", version: 1, walkthrough_id: "walk" },
    ];
    expect(await keepWalkOffline(walk)).toEqual([]);
    expect(fx.calls).toEqual(["nodes", "marks new", "photos", "first f1", "pages f1", "pdf f1 a1 false", "pages f2"]);
    expect(keep).toHaveBeenCalledTimes(1);
  });

  it("brings the walk list down first for a walk the phone has not seen", async () => {
    fx.known = [];
    fx.afterList = [{ id: "walk" }];
    expect(await keepWalkOffline(walk)).toEqual([]);
    expect(fx.calls.slice(0, 2)).toEqual(["list", "nodes"]);
  });

  it("saves nothing of a walk this account can't open", async () => {
    fx.known = [];
    expect(await keepWalkOffline(walk)).toEqual(["walk"]);
    expect(fx.calls).toEqual(["list"]);
  });

  it("goes on after a part that fails, and says which", async () => {
    fx.photosFail = true;
    expect(await keepWalkOffline(walk)).toEqual(["photos"]);
    expect(fx.calls).toContain("pdf f1 a1 false");
    fx.layout = null;
    expect(await keepWalkOffline(walk)).toEqual(["photos", "plans"]);
  });

  it("says a plan is missing when a page or the PDF did not reach the phone", async () => {
    fx.pages = { cached: 1, total: 2 };
    expect(await keepWalkOffline(walk)).toEqual(["plans"]);
    expect(fx.calls).toContain("pages f2");
    fx.pages = { cached: 2, total: 2 };
    fx.source = { kind: "pdf", local: false };
    expect(await keepWalkOffline(walk)).toEqual(["plans"]);
    fx.source = { kind: "none", reason: "too-large" };
    expect(await keepWalkOffline(walk)).toEqual([]);
  });

  it("leaves the PDF when the plan does not draw from it", async () => {
    fx.engine = false;
    await keepWalkOffline(walk);
    expect(fx.calls.filter((call) => call.startsWith("pdf"))).toEqual([]);
  });

  it("stops asking once it may not use the session", async () => {
    let asks = 0;
    expect(await keepWalkOffline(walk, () => (asks += 1) <= 1)).toEqual(["marks", "photos", "plans"]);
    expect(fx.calls).toEqual(["nodes"]);
  });
});
