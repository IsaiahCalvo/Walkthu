import { describe, expect, it, vi } from "vitest";
import { recordBillingUsageEvent } from "./billing-usage-events";

describe("recordBillingUsageEvent", () => {
  it("inserts AI job and provider metadata", async () => {
    const supabase = mockBillingSupabase();

    await expect(
      recordBillingUsageEvent({
        supabase,
        userId: "owner-1",
        organizationId: "org-1",
        feature: "cloud_transcription",
        quantity: 123.2,
        unit: "seconds",
        sourceId: "recording-1",
        sourceTable: "audio_recordings",
        aiJobId: "job-1",
        providerName: "deepgram",
        providerModel: "nova",
        providerProfile: "cloud",
        providerRequestId: "provider-request-1",
        metadata: {
          walkthroughId: "walk-1",
        },
      }),
    ).resolves.toEqual({ ok: true, inserted: true });

    expect(supabase.insert).toHaveBeenCalledWith({
      owner_id: "owner-1",
      organization_id: "org-1",
      feature: "cloud_transcription",
      quantity: 124,
      unit: "seconds",
      source_id: "recording-1",
      source_table: "audio_recordings",
      ai_job_id: "job-1",
      provider_name: "deepgram",
      provider_model: "nova",
      provider_profile: "cloud",
      provider_request_id: "provider-request-1",
      metadata: {
        walkthroughId: "walk-1",
      },
    });
  });

  it("treats duplicate retry inserts as already recorded", async () => {
    const supabase = mockBillingSupabase({
      code: "23505",
      message: "duplicate key value violates unique constraint",
    });

    await expect(
      recordBillingUsageEvent({
        supabase,
        userId: "owner-1",
        feature: "cloud_transcription",
        quantity: 60,
        unit: "seconds",
        sourceId: "recording-1",
        sourceTable: "audio_recordings",
        aiJobId: "job-1",
        providerName: "deepgram",
        providerRequestId: "provider-request-1",
      }),
    ).resolves.toEqual({ ok: true, inserted: false });
  });

  it("allows a different AI job to produce a distinct row", async () => {
    const supabase = mockBillingSupabase();

    await recordBillingUsageEvent({
      supabase,
      userId: "owner-1",
      feature: "cloud_transcription",
      quantity: 60,
      unit: "seconds",
      sourceId: "recording-1",
      sourceTable: "audio_recordings",
      aiJobId: "job-2",
      providerName: "deepgram",
      providerRequestId: "provider-request-2",
    });

    expect(supabase.insert).toHaveBeenCalledWith(
      expect.objectContaining({
        ai_job_id: "job-2",
        provider_request_id: "provider-request-2",
      }),
    );
  });

  it("records job idempotency without an optional provider request id", async () => {
    const supabase = mockBillingSupabase();

    await expect(
      recordBillingUsageEvent({
        supabase,
        userId: "owner-1",
        feature: "cloud_transcription",
        quantity: 60,
        unit: "seconds",
        sourceId: "recording-1",
        sourceTable: "audio_recordings",
        aiJobId: "job-1",
        providerName: "openai",
        providerRequestId: null,
      }),
    ).resolves.toEqual({ ok: true, inserted: true });

    expect(supabase.insert).toHaveBeenCalledWith(
      expect.not.objectContaining({
        provider_request_id: expect.anything(),
      }),
    );
  });
});

function mockBillingSupabase(error: unknown = null) {
  const insert = vi.fn(async () => ({ error }));
  return {
    insert,
    from: vi.fn((table: string) => {
      expect(table).toBe("billing_usage_events");
      return { insert };
    }),
  };
}
