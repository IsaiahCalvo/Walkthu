import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import {
  currentOpenAiNotesModel,
  generateMeetingIntelligence,
  OPENAI_TEXT_PRICES,
  reasoningFor,
} from "./meeting-intelligence-server";

describe("generateMeetingIntelligence", () => {
  it("uses qwen through the local Ollama endpoint when offline is selected", async () => {
    const fetchImpl = vi.fn(async (_url: string, _init: RequestInit) => ({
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
      walkNodes: ["D-117", "East stair", "Camera"],
      mode: "offline",
      fetchImpl,
      env: {
        WALKTHROUGH_LOCAL_LLM_URL: "http://localhost:11434/api/generate",
        WALKTHROUGH_LOCAL_LLM_MODEL: "qwen3:8b",
      },
    });

    expect(fetchImpl).toHaveBeenCalledWith(
      "http://localhost:11434/api/generate",
      expect.objectContaining({ body: expect.stringContaining("D-117") }),
    );
    expect(fetchImpl).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ body: expect.stringContaining("only source for named equipment") }),
    );
    expect(result.provider).toBe("offline");
    expect(result.model).toBe("qwen3:8b");
    expect(result.insight.actionItems[0]?.title).toBe("Call Lisa");
    expect(result.insight.sections[0]?.title).toBe("Key Outcomes");
    expect(result.insight.documentJson).toEqual(expect.objectContaining({ type: "doc" }));
  });

  it("gives up on a local model that never answers and goes on to the cloud (#797)", async () => {
    const fetchImpl = vi.fn((url: RequestInfo | URL, init?: RequestInit) =>
      String(url).includes("11434")
        ? new Promise((_, reject) => {
            init?.signal?.addEventListener("abort", () => reject(new Error("aborted")));
          })
        : Promise.resolve({
            ok: true,
            json: async () => ({
              candidates: [{ content: { parts: [{ text: JSON.stringify({ summary: "Walked the lobby." }) }] } }],
            }),
          }),
    ) as unknown as typeof fetch;

    const result = await generateMeetingIntelligence({
      transcript: "Walked the lobby.",
      mode: "auto",
      fetchImpl,
      env: {
        WALKTHROUGH_LOCAL_LLM_URL: "http://localhost:11434/api/generate",
        WALKTHROUGH_LOCAL_LLM_TIMEOUT_MS: "20",
        WALKTHROUGH_CLOUD_AI_ENABLED: "true",
        GEMINI_API_KEY: "gem_test",
      },
    });

    expect(result.provider).toBe("cloud");
  });

  it("uses Gemini for cloud notes when a Gemini key is configured", async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({
        candidates: [
          {
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    summary: "Reviewed panel access.",
                    talkingPoints: ["Panel is locked"],
                    sections: [],
                    actionItems: [
                      {
                        owner: "Isaiah",
                        title: "Confirm panel access",
                        due: null,
                        evidenceQuote: "Confirm panel access before Tuesday.",
                      },
                    ],
                    nextSteps: ["Confirm access"],
                  }),
                },
              ],
            },
          },
        ],
      }),
    }));
    const fetchImpl = fetchMock as unknown as typeof fetch;

    const result = await generateMeetingIntelligence({
      transcript: "Confirm panel access before Tuesday.",
      mode: "cloud",
      fetchImpl,
      env: { WALKTHROUGH_CLOUD_AI_ENABLED: "true", GEMINI_API_KEY: "gem_test" },
    });

    expect(result.provider).toBe("cloud");
    expect(result.model).toBe("gemini-2.5-flash");
    expect(result.insight.actionItems[0]?.evidenceQuote).toBe(
      "Confirm panel access before Tuesday.",
    );
    expect(fetchImpl).toHaveBeenCalledWith(
      expect.stringContaining("generativelanguage.googleapis.com"),
      expect.any(Object),
    );
    const [url, init] = fetchMock.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).not.toContain("key=");
    expect(init.headers).toMatchObject({ "x-goog-api-key": "gem_test" });
  });

  it("falls back to GPT strict JSON when Gemini returns malformed JSON", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          candidates: [{ content: { parts: [{ text: "not-json" }] } }],
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          output_text: JSON.stringify({
            summary: "Reviewed access.",
            talkingPoints: [],
            sections: [],
            actionItems: [
              {
                owner: null,
                title: "Confirm access",
                due: null,
                evidenceQuote: "Confirm access.",
              },
            ],
            nextSteps: ["Confirm access"],
          }),
        }),
      });
    const fetchImpl = fetchMock as unknown as typeof fetch;

    const result = await generateMeetingIntelligence({
      transcript: "Confirm access.",
      mode: "cloud",
      fetchImpl,
      env: {
        WALKTHROUGH_CLOUD_AI_ENABLED: "true",
        WALKTHROUGH_OPENAI_SCHEMA_FALLBACK_ENABLED: "true",
        GEMINI_API_KEY: "gem_test",
        OPENAI_API_KEY: "openai_test",
      },
      holdCredit: async () => async () => {},
    });

    expect(result.provider).toBe("cloud");
    expect(result.model).toBe("gpt-6-luna");
    expect(result.insight.actionItems[0]?.evidenceQuote).toBe("Confirm access.");
    expect(JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))).toMatchObject({
      generationConfig: { maxOutputTokens: 2048 },
    });
    expect(JSON.parse(String(fetchMock.mock.calls[1]?.[1]?.body))).toMatchObject({
      max_output_tokens: 2048,
    });
  });

  it("does not call cloud note providers when keys exist but cloud AI is not enabled", async () => {
    const fetchImpl = vi.fn() as unknown as typeof fetch;

    const result = await generateMeetingIntelligence({
      transcript: "Confirm access.",
      mode: "cloud",
      fetchImpl,
      env: { GEMINI_API_KEY: "gem_test", OPENAI_API_KEY: "openai_test" },
    });

    expect(result.provider).toBe("fallback");
    expect(fetchImpl).not.toHaveBeenCalled();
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
  it("uses OpenAI first on the credit budget when it is the chosen notes engine", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        output_text: JSON.stringify({
          summary: "Walked the lobby.",
          talkingPoints: [],
          sections: [],
          actionItems: [],
          nextSteps: [],
        }),
        usage: { input_tokens: 1000, output_tokens: 500 },
      }),
    });
    const holds: number[] = [];
    const settled: number[] = [];
    const result = await generateMeetingIntelligence({
      transcript: "Walked the lobby.",
      mode: "cloud",
      fetchImpl: fetchMock as unknown as typeof fetch,
      env: {
        WALKTHROUGH_CLOUD_AI_ENABLED: "true",
        WALKTHROUGH_NOTES_PROVIDER: "openai",
        GEMINI_API_KEY: "gem_test",
        OPENAI_API_KEY: "openai_test",
      },
      holdCredit: async ({ micros }) => {
        holds.push(micros);
        return async (actual) => {
          settled.push(actual);
        };
      },
    });

    expect(result.provider).toBe("cloud");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain("api.openai.com");
    // Default notes model gpt-6-luna: $0.10 in, $0.50 out per million tokens.
    expect(holds[0]).toBeGreaterThan(2048 * 0.5);
    expect(settled).toEqual([Math.ceil(1000 * 0.1 + 500 * 0.5)]);
  });

  it("never calls OpenAI once the month's credit is used up", async () => {
    const fetchMock = vi.fn();
    const result = await generateMeetingIntelligence({
      transcript: "Walked the lobby.",
      mode: "cloud",
      fetchImpl: fetchMock as unknown as typeof fetch,
      env: {
        WALKTHROUGH_CLOUD_AI_ENABLED: "true",
        WALKTHROUGH_NOTES_PROVIDER: "openai",
        OPENAI_API_KEY: "openai_test",
      },
      holdCredit: async () => null,
    });

    expect(fetchMock).not.toHaveBeenCalled();
    expect(result.provider).toBe("fallback");
  });
});

describe("notes model settings", () => {
  it("asks thinking models for the lowest effort unless told", () => {
    expect(reasoningFor("gpt-6-luna", undefined)).toBe("none");
    expect(reasoningFor("gpt-6-luna", "low")).toBe("low");
    expect(reasoningFor("gpt-6-luna", "none")).toBe("none");
    expect(reasoningFor("gpt-4.1-mini", "low")).toBeNull();
  });

  it("prices Luna and sends its effort", async () => {
    expect(OPENAI_TEXT_PRICES["gpt-6-luna"]).toEqual([0.1, 0.5]);
    const fetchImpl = vi.fn(async () => ({
      ok: true,
      headers: new Headers({ "content-type": "application/json" }),
      text: async () => JSON.stringify({ output_text: JSON.stringify({ summary: "Two cameras.", talkingPoints: [], sections: [], actionItems: [], nextSteps: [] }), usage: { input_tokens: 1000, output_tokens: 200 } }),
      json: async () => ({ output_text: JSON.stringify({ summary: "Two cameras.", talkingPoints: [], sections: [], actionItems: [], nextSteps: [] }), usage: { input_tokens: 1000, output_tokens: 200 } }),
    })) as unknown as typeof fetch;
    const settled: number[] = [];
    const result = await generateMeetingIntelligence({
      transcript: "Two cameras in the lobby.",
      mode: "cloud",
      env: {
        OPENAI_API_KEY: "k",
        WALKTHROUGH_CLOUD_AI_ENABLED: "true",
        WALKTHROUGH_NOTES_PROVIDER: "openai",
        WALKTHROUGH_OPENAI_NOTES_MODEL: "gpt-6-luna",
      },
      fetchImpl,
      holdCredit: async () => async (micros) => {
        settled.push(micros);
      },
    });
    expect(result.model).toBe("gpt-6-luna");
    const body = JSON.parse((fetchImpl as unknown as ReturnType<typeof vi.fn>).mock.calls[0][1].body as string);
    expect(body.reasoning).toEqual({ effort: "none" });
    // 1000 in at $0.10 + 200 out at $0.50 per million = 200 micros.
    expect(settled).toEqual([200]);
  });

  it("moves a backup notes model OpenAI retires on Jan 14, 2027 to gpt-6-luna", async () => {
    for (const retired of ["gpt-4o-mini", "gpt-4o", "gpt-4.1", "gpt-4.1-mini", "gpt-4o-mini-2024-07-18"]) {
      expect(currentOpenAiNotesModel(retired)).toBe("gpt-6-luna");
    }
    expect(currentOpenAiNotesModel("gpt-5.4-mini")).toBe("gpt-5.4-mini");
    const answer = { output_text: JSON.stringify({ summary: "Two cameras.", talkingPoints: [], sections: [], actionItems: [], nextSteps: [] }), usage: { input_tokens: 10, output_tokens: 2 } };
    const fetchImpl = vi.fn(async () => ({
      ok: true,
      headers: new Headers({ "content-type": "application/json" }),
      text: async () => JSON.stringify(answer),
      json: async () => answer,
    })) as unknown as typeof fetch;
    const result = await generateMeetingIntelligence({
      transcript: "Two cameras in the lobby.",
      mode: "cloud",
      env: {
        OPENAI_API_KEY: "k",
        WALKTHROUGH_CLOUD_AI_ENABLED: "true",
        WALKTHROUGH_NOTES_PROVIDER: "openai",
        WALKTHROUGH_GPT_SCHEMA_FALLBACK_MODEL: "gpt-4o-mini",
      },
      fetchImpl,
      holdCredit: async () => async () => {},
    });
    expect(result.model).toBe("gpt-6-luna");
    const body = JSON.parse((fetchImpl as unknown as ReturnType<typeof vi.fn>).mock.calls[0][1].body as string);
    expect(body.model).toBe("gpt-6-luna");
  });
});
