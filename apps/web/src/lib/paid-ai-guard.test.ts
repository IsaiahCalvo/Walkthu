import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import {
  assertPaidAiUsageAllowed,
  assertPaidAiTextUsageAllowed,
  getDailyCloudTranscriptionQuota,
  isCloudAiEnabled,
  type PaidAiGuardSupabase,
} from "./paid-ai-guard";

describe("isCloudAiEnabled", () => {
  it("fails closed unless cloud AI is explicitly enabled", () => {
    expect(isCloudAiEnabled({})).toBe(false);
    expect(isCloudAiEnabled({ WALKTHROUGH_CLOUD_AI_ENABLED: "false" })).toBe(
      false,
    );
    expect(isCloudAiEnabled({ WALKTHROUGH_CLOUD_AI_ENABLED: "true" })).toBe(
      true,
    );
    expect(
      isCloudAiEnabled({
        WALKTHROUGH_CLOUD_AI_ENABLED: "true",
        WALKTHROUGH_DISABLE_CLOUD_AI: "true",
      }),
    ).toBe(false);
  });
});

describe("assertPaidAiUsageAllowed", () => {
  it("does not apply paid API limits to offline mode", async () => {
    const supabase = createGuardSupabaseMock({
      activeAiJobCount: 99,
      recentAiJobCount: 99,
    });

    await expect(
      assertPaidAiUsageAllowed({
        supabase,
        ownerId: "owner-1",
        feature: "meeting_notes",
        mode: "offline",
        env: { WALKTHROUGH_DISABLE_CLOUD_AI: "true" },
      }),
    ).resolves.toEqual({ ok: true });
    expect(supabase.selectCalls).toEqual([]);
  });

  it("blocks cloud-capable work when cloud AI is not explicitly enabled", async () => {
    const supabase = createGuardSupabaseMock({});

    await expect(
      assertPaidAiUsageAllowed({
        supabase,
        ownerId: "owner-1",
        feature: "cloud_transcription",
        mode: "cloud",
        requestedSeconds: 30,
        env: {},
      }),
    ).resolves.toEqual({
      ok: false,
      reason: "Cloud AI is currently disabled.",
    });
    expect(supabase.selectCalls).toEqual([]);
  });

  it("blocks users that already have too many active paid AI jobs", async () => {
    const supabase = createGuardSupabaseMock({ activeAiJobCount: 2 });

    await expect(
      assertPaidAiUsageAllowed({
        supabase,
        ownerId: "owner-1",
        feature: "meeting_notes",
        mode: "auto",
        env: {
          WALKTHROUGH_CLOUD_AI_ENABLED: "true",
          WALKTHROUGH_AI_MAX_ACTIVE_JOBS_PER_USER: "2",
        },
      }),
    ).resolves.toEqual({
      ok: false,
      reason: "Too many AI jobs are already running. Try again shortly.",
    });
  });

  it("blocks repeated paid AI job bursts inside the hourly window", async () => {
    const supabase = createGuardSupabaseMock({
      activeAiJobCount: 0,
      recentAiJobCount: 8,
    });

    await expect(
      assertPaidAiUsageAllowed({
        supabase,
        ownerId: "owner-1",
        feature: "meeting_notes",
        mode: "cloud",
        env: {
          WALKTHROUGH_CLOUD_AI_ENABLED: "true",
          WALKTHROUGH_AI_MAX_JOBS_PER_HOUR_PER_USER: "8",
        },
        now: new Date("2026-06-03T12:00:00Z"),
      }),
    ).resolves.toEqual({
      ok: false,
      reason: "AI rate limit reached. Try again later.",
    });
  });

  it("blocks cloud transcription after the daily safety cap", async () => {
    const supabase = createGuardSupabaseMock({
      activeAiJobCount: 0,
      recentAiJobCount: 0,
      cloudTranscriptionUsageRows: [{ quantity: 3_500 }],
    });

    await expect(
      assertPaidAiUsageAllowed({
        supabase,
        ownerId: "owner-1",
        feature: "cloud_transcription",
        mode: "cloud",
        requestedSeconds: 200,
        env: {
          WALKTHROUGH_CLOUD_AI_ENABLED: "true",
          WALKTHROUGH_AI_MAX_CLOUD_TRANSCRIPTION_SECONDS_PER_DAY: "3600",
        },
        now: new Date("2026-06-03T12:00:00Z"),
      }),
    ).resolves.toEqual({
      ok: false,
      reason: "Daily cloud transcription safety limit reached. Try again later.",
    });
  });

  it("allows cloud-capable work inside active, burst, and daily usage limits", async () => {
    const supabase = createGuardSupabaseMock({
      activeAiJobCount: 1,
      recentAiJobCount: 2,
      cloudTranscriptionUsageRows: [{ quantity: 600 }],
    });

    await expect(
      assertPaidAiUsageAllowed({
        supabase,
        ownerId: "owner-1",
        feature: "cloud_transcription",
        mode: "auto",
        requestedSeconds: 120,
        env: {
          WALKTHROUGH_CLOUD_AI_ENABLED: "true",
          WALKTHROUGH_AI_MAX_ACTIVE_JOBS_PER_USER: "2",
          WALKTHROUGH_AI_MAX_JOBS_PER_HOUR_PER_USER: "8",
          WALKTHROUGH_AI_MAX_CLOUD_TRANSCRIPTION_SECONDS_PER_DAY: "3600",
        },
      }),
    ).resolves.toEqual({ ok: true });
  });

  it("blocks cloud meeting notes when transcript text exceeds the request cap", async () => {
    const supabase = createGuardSupabaseMock({
      activeAiJobCount: 0,
      recentAiJobCount: 0,
    });

    await expect(
      assertPaidAiTextUsageAllowed({
        supabase,
        ownerId: "owner-1",
        feature: "meeting_notes",
        mode: "cloud",
        requestedCharacters: 121,
        env: {
          WALKTHROUGH_CLOUD_AI_ENABLED: "true",
          WALKTHROUGH_AI_MAX_MEETING_NOTES_CHARS: "120",
        },
      }),
    ).resolves.toEqual({
      ok: false,
      reason: "Transcript is too long for cloud meeting notes.",
    });
  });

  it("blocks TTS when daily text usage would exceed the safety cap", async () => {
    const supabase = createGuardSupabaseMock({
      activeAiJobCount: 0,
      recentAiJobCount: 0,
      cloudTranscriptionUsageRows: [{ quantity: 90 }],
    });

    await expect(
      assertPaidAiTextUsageAllowed({
        supabase,
        ownerId: "owner-1",
        feature: "tts",
        mode: "cloud",
        requestedCharacters: 20,
        env: {
          WALKTHROUGH_CLOUD_AI_ENABLED: "true",
          WALKTHROUGH_AI_MAX_TTS_CHARS: "1000",
          WALKTHROUGH_AI_MAX_TTS_CHARS_PER_DAY: "100",
        },
      }),
    ).resolves.toEqual({
      ok: false,
      reason: "Daily TTS AI safety limit reached. Try again later.",
    });
  });
});

function createGuardSupabaseMock(input: {
  activeAiJobCount?: number;
  recentAiJobCount?: number;
  cloudTranscriptionUsageRows?: Array<{ quantity: number | null }>;
  failedTakeSeconds?: number[];
}) {
  const selectCalls: Array<{ table: string; columns: string }> = [];
  let aiJobSelectCount = 0;
  const supabase = {
    selectCalls,
    from(table: string) {
      return {
        select(columns: string) {
          selectCalls.push({ table, columns });
          if (table === "ai_jobs" && columns === "metadata") {
            return makeGuardQuery({
              data: (input.failedTakeSeconds ?? []).map((estimatedSeconds) => ({
                metadata: { estimatedSeconds },
              })),
              error: null,
            });
          }
          if (table === "ai_jobs") {
            aiJobSelectCount += 1;
            return makeGuardQuery({
              data: [],
              error: null,
              count:
                aiJobSelectCount === 1
                  ? (input.activeAiJobCount ?? 0)
                  : (input.recentAiJobCount ?? 0),
            });
          }
          return makeGuardQuery({
            data: input.cloudTranscriptionUsageRows ?? [],
            error: null,
          });
        },
      };
    },
  };
  return supabase as PaidAiGuardSupabase & {
    selectCalls: Array<{ table: string; columns: string }>;
  };
}

function makeGuardQuery(result: {
  data: Array<{ quantity?: number | null; metadata?: unknown }> | null;
  error: { message?: string } | null;
  count?: number | null;
}) {
  const query = {
    eq: vi.fn(() => query),
    in: vi.fn(() => query),
    gte: vi.fn(() => query),
    then: (
      resolve: (value: typeof result) => unknown,
      reject?: (reason: unknown) => unknown,
    ) => Promise.resolve(result).then(resolve, reject),
  };
  return query;
}

it("reads the same rolling daily allowance for the Settings meter and the guard", async () => {
  const supabase = createGuardSupabaseMock({ cloudTranscriptionUsageRows: [{ quantity: 600 }] });
  await expect(getDailyCloudTranscriptionQuota({
    supabase, ownerId: "owner-1", now: new Date("2026-12-07T12:00:00Z"),
    env: { WALKTHROUGH_AI_MAX_CLOUD_TRANSCRIPTION_SECONDS_PER_DAY: "3600" },
  })).resolves.toEqual({ ok: true, limitSeconds: 3600, availableSeconds: 3000 });
});

it("counts failed takes an engine may have billed for toward the daily cap (#839)", async () => {
  const supabase = createGuardSupabaseMock({
    cloudTranscriptionUsageRows: [{ quantity: 600 }],
    failedTakeSeconds: [1200, 1200],
  });
  await expect(getDailyCloudTranscriptionQuota({
    supabase, ownerId: "owner-1", now: new Date("2026-12-07T12:00:00Z"),
    env: { WALKTHROUGH_AI_MAX_CLOUD_TRANSCRIPTION_SECONDS_PER_DAY: "3600" },
  })).resolves.toEqual({ ok: true, limitSeconds: 3600, availableSeconds: 600 });
});

it("lets a 3-hour walk's transcript have a Summary (#859)", async () => {
  await expect(assertPaidAiTextUsageAllowed({
    supabase: createGuardSupabaseMock({}),
    ownerId: "owner-1", feature: "meeting_notes", mode: "cloud",
    requestedCharacters: 162_000,
    env: { WALKTHROUGH_CLOUD_AI_ENABLED: "true" },
  })).resolves.toEqual({ ok: true });
});
