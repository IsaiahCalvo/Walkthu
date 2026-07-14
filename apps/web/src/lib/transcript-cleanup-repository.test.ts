import { describe, expect, it, vi } from "vitest";
import { loadEffectiveTranscriptCleanupRules } from "./transcript-cleanup-repository";

describe("loadEffectiveTranscriptCleanupRules", () => {
  it("maps only the server-scoped effective rule contract", async () => {
    const rpc = vi.fn(async () => ({
      data: [
        {
          id: "rule-personal",
          source_text: "server box",
          replacement_text: "Command Connector",
          scope: "personal",
          priority: 50,
        },
        {
          id: "rule-org",
          source_text: "east data",
          replacement_text: "Eastern Datacom",
          scope: "organization",
          priority: 10,
        },
      ],
      error: null,
    }));

    const result = await loadEffectiveTranscriptCleanupRules({
      supabase: { rpc },
      actorId: "actor-1",
      organizationId: "org-1",
    });

    expect(rpc).toHaveBeenCalledWith("effective_transcript_cleanup_rules", {
      p_actor_id: "actor-1",
      p_organization_id: "org-1",
    });
    expect(result).toEqual({
      ok: true,
      rules: [
        {
          id: "rule-personal",
          sourceText: "server box",
          replacementText: "Command Connector",
          source: "personal",
          priority: 50,
        },
        {
          id: "rule-org",
          sourceText: "east data",
          replacementText: "Eastern Datacom",
          source: "organization",
          priority: 10,
        },
      ],
    });
  });

  it("fails closed when the rule store is unavailable or malformed", async () => {
    await expect(
      loadEffectiveTranscriptCleanupRules({
        supabase: {
          rpc: vi.fn(async () => ({
            data: null,
            error: { message: "database unavailable" },
          })),
        },
        actorId: "actor-1",
        organizationId: null,
      }),
    ).resolves.toEqual({
      ok: false,
      reason: "Transcript corrections are temporarily unavailable.",
    });

    await expect(
      loadEffectiveTranscriptCleanupRules({
        supabase: {
          rpc: vi.fn(async () => ({
            data: [{ id: "bad", scope: "outside" }],
            error: null,
          })),
        },
        actorId: "actor-1",
        organizationId: null,
      }),
    ).resolves.toEqual({
      ok: false,
      reason: "Transcript corrections are temporarily unavailable.",
    });
  });
});
