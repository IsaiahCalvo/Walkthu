import { beforeEach, describe, expect, it, vi } from "vitest";
import { requireUser } from "@/lib/auth";
import { loadAnnotationsByPage } from "@/lib/walkthrough-read-model/details-annotations";
import { createClient } from "@/utils/supabase/server";
import { GET } from "./route";

vi.mock("@/lib/auth", () => ({
  requireUser: vi.fn(async () => ({ id: "user-1" })),
}));

vi.mock("@/utils/supabase/server", () => ({
  createClient: vi.fn(async () => ({ from: vi.fn() })),
}));

vi.mock("@/lib/walkthrough-read-model/details-annotations", () => ({
  loadAnnotationsByPage: vi.fn(async () => ({
    "floor-1:0": [{ id: "ann-1" }],
  })),
}));

describe("walkthrough annotations (all sheets) API", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("requires auth and returns every sheet's annotations", async () => {
    const supabase = { from: vi.fn() };
    vi.mocked(createClient).mockResolvedValueOnce(supabase as never);

    const response = await GET(
      new Request("http://localhost/api/walkthroughs/walkthrough-1/annotations/all"),
      { params: Promise.resolve({ id: "walkthrough-1" }) },
    );

    expect(requireUser).toHaveBeenCalledOnce();
    expect(loadAnnotationsByPage).toHaveBeenCalledWith({
      supabase,
      walkthroughId: "walkthrough-1",
    });
    await expect(response.json()).resolves.toEqual({
      annotationsByPage: { "floor-1:0": [{ id: "ann-1" }] },
    });
  });
});
