import { beforeEach, describe, expect, it, vi } from "vitest";
import { requireUser } from "@/lib/auth";
import { PRIVATE_DETAILS_API_CACHE } from "@/lib/http-cache";
import { getWalkthroughDetails } from "@/lib/walkthroughs";
import { GET } from "./route";

vi.mock("@/lib/auth", () => ({
  requireUser: vi.fn(async () => ({ id: "user-1" })),
}));

vi.mock("@/lib/walkthroughs", async () => {
  const actual = await vi.importActual<typeof import("@/lib/walkthroughs")>(
    "@/lib/walkthroughs",
  );
  return {
    ...actual,
    getWalkthroughDetails: vi.fn(async () => ({
      id: "walkthrough-1",
      name: "Main house",
      address: null,
      status: "synced",
      updated_at: "2026-05-29T12:00:00Z",
      owner_id: "user-1",
      detailLevel: "initial",
      floors: [],
      shares: [],
      nodes: [],
      nodeTypes: [],
      templates: [],
      mediaAssets: [],
      notes: [],
      audioRecordings: [],
      transcripts: [],
      transcriptCues: [],
      transcriptInsights: [],
      actionItems: [],
      nodeMedia: {},
      nodeAudio: {},
      globalMedia: [],
      nodeNotes: {},
      walkthroughNotes: null,
      activeRecording: null,
      latestCompletedRecording: null,
      hasCleanedTranscript: false,
      audioRanges: [],
      annotationsByPage: {},
    })),
  };
});

const requireUserMock = vi.mocked(requireUser);
const getWalkthroughDetailsMock = vi.mocked(getWalkthroughDetails);

describe("walkthrough details API", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns cacheable private initial details with server timings", async () => {
    const response = await GET(
      new Request("http://localhost/api/walkthroughs/walkthrough-1/details?level=initial"),
      { params: Promise.resolve({ id: "walkthrough-1" }) },
    );

    expect(requireUserMock).toHaveBeenCalledTimes(1);
    expect(getWalkthroughDetailsMock).toHaveBeenCalledWith("walkthrough-1", {
      detailLevel: "initial",
    });
    expect(response.headers.get("cache-control")).toBe(
      PRIVATE_DETAILS_API_CACHE,
    );
    expect(response.headers.get("server-timing")).toContain("details;dur=");
    await expect(response.json()).resolves.toEqual({
      details: expect.objectContaining({
        id: "walkthrough-1",
        detailLevel: "initial",
      }),
    });
  });
});
