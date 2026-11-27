import { beforeEach, describe, expect, it, vi } from "vitest";
import { requireUser } from "@/lib/auth";
import { authorizeWalkthroughAction } from "@/lib/walkthrough-action-access";
import { createClient } from "@/utils/supabase/server";
import { savePageLocationAction } from "./page-location-actions";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth", () => ({ requireUser: vi.fn() }));
vi.mock("@/utils/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/walkthrough-action-access", () => ({ authorizeWalkthroughAction: vi.fn() }));

const userId = "00000000-0000-4000-8000-0000000000aa";
const walkthroughId = "00000000-0000-4000-8000-000000000001";
const floorId = "00000000-0000-4000-8000-000000000002";

type Call = { table: string; op: string; payload?: unknown; filters: Array<[string, unknown]> };

function client(rows: { floor: unknown; existing: unknown }) {
  const calls: Call[] = [];
  const from = (table: string) => {
    const call: Call = { table, op: "select", filters: [] };
    calls.push(call);
    const builder: Record<string, unknown> = {};
    builder.select = () => builder;
    builder.eq = (column: string, value: unknown) => {
      call.filters.push([column, value]);
      return builder;
    };
    builder.is = () => builder;
    builder.maybeSingle = async () => ({
      data: table === "floors" ? rows.floor : rows.existing,
      error: null,
    });
    builder.update = (payload: unknown) => {
      call.op = "update";
      call.payload = payload;
      return builder;
    };
    builder.insert = async (payload: unknown) => {
      call.op = "insert";
      call.payload = payload;
      return { error: null };
    };
    builder.then = (resolve: (value: unknown) => unknown) => resolve({ error: null });
    return builder;
  };
  return { calls, client: { from } };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(requireUser).mockResolvedValue({ id: userId } as never);
  vi.mocked(authorizeWalkthroughAction).mockResolvedValue({ walkthroughId } as never);
});

describe("savePageLocationAction", () => {
  it("adds the page's Building, Wing and Floor, trimmed, with blank as not set", async () => {
    const fake = client({ floor: { id: floorId }, existing: null });
    vi.mocked(createClient).mockResolvedValue(fake.client as never);

    const result = await savePageLocationAction({
      walkthroughId,
      floorId,
      pageIndex: 2,
      building: " HP 20 ",
      wing: "  ",
      floorLabel: "Level 2",
    });

    expect(result).toEqual({
      ok: true,
      location: { building: "HP 20", wing: null, floorLabel: "Level 2" },
    });
    const insert = fake.calls.find((call) => call.op === "insert");
    expect(insert?.table).toBe("page_locations");
    expect(insert?.payload).toEqual({
      owner_id: userId,
      walkthrough_id: walkthroughId,
      floor_id: floorId,
      page_index: 2,
      building: "HP 20",
      wing: null,
      floor_label: "Level 2",
    });
  });

  it("updates an existing page row without changing its owner", async () => {
    const fake = client({ floor: { id: floorId }, existing: { id: "row-1" } });
    vi.mocked(createClient).mockResolvedValue(fake.client as never);

    await savePageLocationAction({ walkthroughId, floorId, pageIndex: 0, building: "HP 30" });

    const update = fake.calls.find((call) => call.op === "update");
    expect(update?.payload).toEqual({ building: "HP 30", wing: null, floor_label: null });
    expect(update?.payload).not.toHaveProperty("owner_id");
    expect(update?.filters).toContainEqual(["id", "row-1"]);
  });

  it("refuses bad input and readers", async () => {
    expect(
      await savePageLocationAction({ walkthroughId, floorId: "nope", pageIndex: 0 }),
    ).toEqual({ ok: false, reason: "Invalid page." });
    expect(
      await savePageLocationAction({ walkthroughId, floorId, pageIndex: 0, building: "x".repeat(121) }),
    ).toMatchObject({ ok: false, reason: "Building is too long (max 120)." });

    vi.mocked(authorizeWalkthroughAction).mockResolvedValueOnce(null as never);
    const fake = client({ floor: { id: floorId }, existing: null });
    vi.mocked(createClient).mockResolvedValue(fake.client as never);
    expect(await savePageLocationAction({ walkthroughId, floorId, pageIndex: 0 })).toMatchObject({
      ok: false,
    });
    expect(fake.calls.some((call) => call.op !== "select")).toBe(false);
  });

  it("refuses a page from another walkthrough", async () => {
    const fake = client({ floor: null, existing: null });
    vi.mocked(createClient).mockResolvedValue(fake.client as never);

    expect(await savePageLocationAction({ walkthroughId, floorId, pageIndex: 0 })).toEqual({
      ok: false,
      reason: "Page not found.",
    });
  });

  it("saves Building, Wing, and Floor on added blank pages with pageIndex > 1,000,000 (#391)", async () => {
    const fake = client({ floor: { id: floorId }, existing: null });
    vi.mocked(createClient).mockResolvedValue(fake.client as never);

    const result = await savePageLocationAction({
      walkthroughId,
      floorId,
      pageIndex: 1_000_001,
      building: "Numbat Hall",
      wing: "West",
      floorLabel: "Level 2",
    });

    expect(result).toEqual({
      ok: true,
      location: { building: "Numbat Hall", wing: "West", floorLabel: "Level 2" },
    });
    const insert = fake.calls.find((call) => call.op === "insert");
    expect(insert?.payload).toMatchObject({
      page_index: 1_000_001,
      building: "Numbat Hall",
      wing: "West",
      floor_label: "Level 2",
    });
  });
});
