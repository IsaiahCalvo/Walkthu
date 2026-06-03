import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
  createSupabaseAdminClient: vi.fn(),
  requireUser: vi.fn(),
  revalidatePath: vi.fn(),
  assertPaidAiTextUsageAllowed: vi.fn(),
  enqueueAndRunMeetingNotesJob: vi.fn(),
}));

vi.mock("@/utils/supabase/server", () => ({
  createClient: mocks.createClient,
}));

vi.mock("@/lib/supabase-admin", () => ({
  createSupabaseAdminClient: mocks.createSupabaseAdminClient,
}));

vi.mock("@/lib/auth", () => ({
  requireUser: mocks.requireUser,
}));

vi.mock("next/cache", () => ({
  revalidatePath: mocks.revalidatePath,
}));

vi.mock("@/lib/paid-ai-guard", () => ({
  assertPaidAiTextUsageAllowed: mocks.assertPaidAiTextUsageAllowed,
}));

vi.mock("@/lib/meeting-notes-job-worker", () => ({
  enqueueAndRunMeetingNotesJob: mocks.enqueueAndRunMeetingNotesJob,
}));

import { generateMeetingNotesForTranscriptAction } from "./meeting-note-actions";

describe("generateMeetingNotesForTranscriptAction", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it("uses the server admin client for generated meeting-note writes", async () => {
    const supabase = createMeetingNoteActionSupabaseMock();
    const adminSupabase = createMeetingNoteActionSupabaseMock();
    mocks.requireUser.mockResolvedValue({
      id: "owner-1",
      email: "owner@example.com",
      displayName: null,
      accountPlan: "developer",
      billingPlanId: "developer",
      preferences: {},
    });
    mocks.createClient.mockResolvedValue(supabase);
    mocks.createSupabaseAdminClient.mockReturnValue(adminSupabase);
    mocks.assertPaidAiTextUsageAllowed.mockResolvedValue({ ok: true });
    mocks.enqueueAndRunMeetingNotesJob.mockResolvedValue({
      ok: true,
      job: { id: "meeting-job-1", status: "succeeded" },
      reused: false,
      execution: {
        insightId: "insight-1",
        actionItemCount: 2,
      },
    });

    const result = await generateMeetingNotesForTranscriptAction({
      walkthroughId: "walk-1",
      transcriptId: "transcript-1",
      mode: "cloud",
    });

    expect(result).toMatchObject({
      ok: true,
      meetingNotesJobId: "meeting-job-1",
      insightId: "insight-1",
      actionItemCount: 2,
    });
    expect(mocks.enqueueAndRunMeetingNotesJob).toHaveBeenCalledWith(
      expect.objectContaining({
        supabase: adminSupabase,
        ownerId: "owner-1",
        transcriptText: "Cleaned transcript text.",
        providerProfile: "cloud",
      }),
    );
  });
});

function createMeetingNoteActionSupabaseMock() {
  return {
    from(table: string) {
      return {
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            eq: vi.fn(() => ({
              eq: vi.fn(() => ({
                is: vi.fn(() => ({
                  maybeSingle: vi.fn(async () => ({
                    data:
                      table === "transcripts"
                        ? {
                            id: "transcript-1",
                            walkthrough_id: "walk-1",
                            recording_id: "recording-1",
                            storage_path: "transcripts/cleaned.txt",
                            kind: "cleaned",
                            revision: 4,
                          }
                        : null,
                    error: null,
                  })),
                })),
              })),
            })),
          })),
        })),
      };
    },
    storage: {
      from: vi.fn(() => ({
        download: vi.fn(async () => ({
          data: new Blob(["Cleaned transcript text."], {
            type: "text/plain;charset=utf-8",
          }),
          error: null,
        })),
      })),
    },
  };
}
