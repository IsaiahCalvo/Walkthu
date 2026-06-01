import { beforeEach, describe, expect, it, vi } from "vitest";
import { requireUser } from "@/lib/auth";
import { loadAiJobsForWalkthrough } from "@/lib/ai-job-read-model";
import { createClient } from "@/utils/supabase/server";
import { GET } from "./route";

vi.mock("@/lib/auth", () => ({
  requireUser: vi.fn(async () => ({ id: "user-1" })),
}));

vi.mock("@/utils/supabase/server", () => ({
  createClient: vi.fn(async () => ({ from: vi.fn() })),
}));

vi.mock("@/lib/ai-job-read-model", async () => {
  const actual = await vi.importActual<typeof import("@/lib/ai-job-read-model")>(
    "@/lib/ai-job-read-model",
  );
  return {
    ...actual,
    loadAiJobsForWalkthrough: vi.fn(async () => ({
      ok: true,
      jobs: [
        {
          id: "job-1",
          surface: "transcription",
          status: "running",
          presentation: {
            label: "Transcribing",
            isActive: true,
            disablesPrimaryAction: true,
          },
        },
      ],
    })),
  };
});

const requireUserMock = vi.mocked(requireUser);
const createClientMock = vi.mocked(createClient);
const loadAiJobsForWalkthroughMock = vi.mocked(loadAiJobsForWalkthrough);

describe("walkthrough AI jobs API", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("requires auth and loads filtered AI jobs for a walkthrough", async () => {
    const supabase = { from: vi.fn() };
    createClientMock.mockResolvedValueOnce(supabase as never);

    const response = await GET(
      new Request(
        "http://localhost/api/walkthroughs/walkthrough-1/ai-jobs?surface=transcription&sourceTable=audio_recordings&sourceId=recording-1&limit=1",
      ),
      { params: Promise.resolve({ id: "walkthrough-1" }) },
    );

    await expect(response.json()).resolves.toEqual({
      jobs: [
        expect.objectContaining({
          id: "job-1",
          status: "running",
        }),
      ],
    });
    expect(requireUserMock).toHaveBeenCalledTimes(1);
    expect(loadAiJobsForWalkthroughMock).toHaveBeenCalledWith({
      supabase,
      walkthroughId: "walkthrough-1",
      surface: "transcription",
      sourceTable: "audio_recordings",
      sourceId: "recording-1",
      limit: 1,
    });
  });

  it("returns 400 before creating a client for invalid params", async () => {
    const response = await GET(
      new Request("http://localhost/api/walkthroughs/walkthrough-1/ai-jobs?limit=0"),
      { params: Promise.resolve({ id: "walkthrough-1" }) },
    );

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({ error: "Invalid limit" });
    expect(requireUserMock).toHaveBeenCalledTimes(1);
    expect(createClientMock).not.toHaveBeenCalled();
    expect(loadAiJobsForWalkthroughMock).not.toHaveBeenCalled();
  });
});
