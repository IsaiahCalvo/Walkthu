import { describe, expect, it, vi } from "vitest";
import { generateMeetingIntelligence } from "./meeting-intelligence-server";

describe("generateMeetingIntelligence", () => {
  it("uses Gemma through the local LLM endpoint when offline is selected", async () => {
    const fetchImpl = vi.fn(async () => ({
      ok: true,
      text: async () =>
        JSON.stringify({
          response: JSON.stringify({
            summary: "Reviewed the camera upgrade.",
            talkingPoints: ["Confirm coax type"],
            sections: [
              {
                title: "Key Outcomes",
                kind: "key_outcomes",
                body: "Reviewed the camera upgrade.",
                items: [],
              },
              {
                title: "Action Items",
                kind: "action_items",
                items: ["Isaiah: Call Lisa"],
              },
            ],
            actionItems: [{ owner: "Isaiah", title: "Call Lisa", due: null }],
            nextSteps: ["Schedule customer meeting"],
          }),
        }),
    })) as unknown as typeof fetch;

    const result = await generateMeetingIntelligence({
      transcript: "Call Lisa. Confirm coax type.",
      mode: "offline",
      fetchImpl,
      env: {
        WALKTHROUGH_LOCAL_LLM_URL: "http://localhost:11434/api/generate",
        WALKTHROUGH_LOCAL_LLM_MODEL: "gemma4:e4b",
      },
    });

    expect(result.provider).toBe("offline");
    expect(result.model).toBe("gemma4:e4b");
    expect(result.insight.actionItems[0]?.title).toBe("Call Lisa");
    expect(result.insight.sections[0]?.title).toBe("Key Outcomes");
    expect(result.insight.documentJson).toEqual(expect.objectContaining({ type: "doc" }));
  });

  it("falls back to deterministic notes when no model is configured", async () => {
    const result = await generateMeetingIntelligence({
      transcript: "Follow up with Lisa. The roof camera needs local power.",
      mode: "offline",
      env: {},
      fetchImpl: vi.fn() as unknown as typeof fetch,
    });

    expect(result.provider).toBe("fallback");
    expect(result.insight.actionItems[0]?.title).toBe("Follow up with Lisa");
  });
});
