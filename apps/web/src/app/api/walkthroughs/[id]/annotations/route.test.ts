import { beforeEach, describe, expect, it, vi } from "vitest";
import { requireUser } from "@/lib/auth";
import { loadAnnotationsForPage } from "@/lib/walkthrough-read-model/details-annotations";
import { createClient } from "@/utils/supabase/server";
import { GET } from "./route";

vi.mock("@/lib/auth", () => ({
  requireUser: vi.fn(async () => ({ id: "user-1" })),
}));

vi.mock("@/utils/supabase/server", () => ({
  createClient: vi.fn(async () => ({ from: vi.fn() })),
}));

vi.mock("@/lib/walkthrough-read-model/details-annotations", async () => {
  const actual = await vi.importActual<
    typeof import("@/lib/walkthrough-read-model/details-annotations")
  >("@/lib/walkthrough-read-model/details-annotations");
  return {
    ...actual,
    loadAnnotationsForPage: vi.fn(async () => [
      {
        id: "ann-1",
        walkthrough_id: "walkthrough-1",
        floor_id: "floor-1",
        pageIndex: 2,
        kind: "pen",
        stroke: {
          points: [{ xPct: 0.1, yPct: 0.2 }],
          color: "#000000",
          opacity: 1,
          widthPx: 2,
        },
        updated_at: "2026-05-29T12:00:00.000Z",
      },
    ]),
  };
});

const requireUserMock = vi.mocked(requireUser);
const createClientMock = vi.mocked(createClient);
const loadAnnotationsForPageMock = vi.mocked(loadAnnotationsForPage);

describe("walkthrough annotations API", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("requires auth and loads one walkthrough page", async () => {
    const supabase = { from: vi.fn() };
    createClientMock.mockResolvedValueOnce(supabase as never);

    const response = await GET(
      new Request(
        "http://localhost/api/walkthroughs/walkthrough-1/annotations?floorId=floor-1&pageIndex=2",
      ),
      { params: Promise.resolve({ id: "walkthrough-1" }) },
    );

    await expect(response.json()).resolves.toEqual({
      annotations: [
        expect.objectContaining({
          id: "ann-1",
          floor_id: "floor-1",
          pageIndex: 2,
        }),
      ],
    });
    expect(requireUserMock).toHaveBeenCalledTimes(1);
    expect(loadAnnotationsForPageMock).toHaveBeenCalledWith({
      supabase,
      walkthroughId: "walkthrough-1",
      floorId: "floor-1",
      pageIndex: 2,
    });
  });

  it("returns 400 for invalid page params", async () => {
    const response = await GET(
      new Request(
        "http://localhost/api/walkthroughs/walkthrough-1/annotations?floorId=floor-1&pageIndex=-1",
      ),
      { params: Promise.resolve({ id: "walkthrough-1" }) },
    );

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({
      error: "Invalid pageIndex",
    });
    expect(requireUserMock).toHaveBeenCalledTimes(1);
    expect(createClientMock).not.toHaveBeenCalled();
    expect(loadAnnotationsForPageMock).not.toHaveBeenCalled();
  });
});
