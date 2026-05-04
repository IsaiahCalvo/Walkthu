import {
  buildFallbackMeetingIntelligence,
  meetingIntelligencePrompt,
  parseMeetingIntelligenceJson,
  type MeetingIntelligence,
} from "@walkthrough/shared";

export type MeetingIntelligenceMode = "auto" | "offline" | "cloud";

export type MeetingIntelligenceProvider = "offline" | "cloud" | "fallback";

export type GenerateMeetingIntelligenceInput = {
  transcript: string;
  mode: MeetingIntelligenceMode;
  env?: Record<string, string | undefined>;
  fetchImpl?: typeof fetch;
};

export type GenerateMeetingIntelligenceResult = {
  provider: MeetingIntelligenceProvider;
  model: string | null;
  insight: MeetingIntelligence;
  rawOutput: unknown;
};

export async function generateMeetingIntelligence(
  input: GenerateMeetingIntelligenceInput,
): Promise<GenerateMeetingIntelligenceResult> {
  const env = input.env ?? process.env;
  const fetcher = input.fetchImpl ?? fetch;
  const prompt = meetingIntelligencePrompt(input.transcript);

  if (input.mode === "offline" || input.mode === "auto") {
    const offline = await tryLocalGemma({ prompt, env, fetcher });
    if (offline) return offline;
    if (input.mode === "offline") return fallback(input.transcript);
  }

  if (input.mode === "cloud" || input.mode === "auto") {
    const cloud = await tryCloudOpenAi({ prompt, env, fetcher });
    if (cloud) return cloud;
  }

  return fallback(input.transcript);
}

async function tryLocalGemma(input: {
  prompt: string;
  env: Record<string, string | undefined>;
  fetcher: typeof fetch;
}): Promise<GenerateMeetingIntelligenceResult | null> {
  const url = input.env.WALKTHROUGH_LOCAL_LLM_URL;
  const model = input.env.WALKTHROUGH_LOCAL_LLM_MODEL ?? "gemma4:e4b";
  if (!url) return null;

  try {
    const response = await input.fetcher(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        prompt: input.prompt,
        stream: false,
        format: "json",
      }),
    });
    if (!response.ok) return null;
    const raw = await response.text();
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const content =
      typeof parsed.response === "string"
        ? parsed.response
        : typeof parsed.output === "string"
          ? parsed.output
          : raw;
    return {
      provider: "offline",
      model,
      insight: parseMeetingIntelligenceJson(content),
      rawOutput: parsed,
    };
  } catch {
    return null;
  }
}

async function tryCloudOpenAi(input: {
  prompt: string;
  env: Record<string, string | undefined>;
  fetcher: typeof fetch;
}): Promise<GenerateMeetingIntelligenceResult | null> {
  const apiKey = input.env.OPENAI_API_KEY;
  if (!apiKey) return null;
  const model = input.env.WALKTHROUGH_CLOUD_LLM_MODEL ?? "gpt-4o-mini";

  try {
    const response = await input.fetcher("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        input: input.prompt,
        text: {
          format: {
            type: "json_schema",
            name: "walkthrough_meeting_intelligence",
            schema: {
              type: "object",
              additionalProperties: false,
              properties: {
                summary: { type: "string" },
                talkingPoints: { type: "array", items: { type: "string" } },
                sections: {
                  type: "array",
                  items: {
                    type: "object",
                    additionalProperties: false,
                    properties: {
                      title: { type: "string" },
                      kind: { type: "string" },
                      body: { type: "string" },
                      items: { type: "array", items: { type: "string" } },
                    },
                    required: ["title", "kind", "body", "items"],
                  },
                },
                actionItems: {
                  type: "array",
                  items: {
                    type: "object",
                    additionalProperties: false,
                    properties: {
                      owner: { type: ["string", "null"] },
                      title: { type: "string" },
                      due: { type: ["string", "null"] },
                    },
                    required: ["owner", "title", "due"],
                  },
                },
                nextSteps: { type: "array", items: { type: "string" } },
              },
              required: ["summary", "talkingPoints", "sections", "actionItems", "nextSteps"],
            },
          },
        },
      }),
    });
    if (!response.ok) return null;
    const raw = (await response.json()) as Record<string, unknown>;
    const content = extractOpenAiText(raw);
    if (!content) return null;
    return {
      provider: "cloud",
      model,
      insight: parseMeetingIntelligenceJson(content),
      rawOutput: raw,
    };
  } catch {
    return null;
  }
}

function extractOpenAiText(raw: Record<string, unknown>): string | null {
  if (typeof raw.output_text === "string") return raw.output_text;
  const output = raw.output;
  if (!Array.isArray(output)) return null;
  for (const item of output) {
    const content = (item as Record<string, unknown>).content;
    if (!Array.isArray(content)) continue;
    for (const part of content) {
      const record = part as Record<string, unknown>;
      if (typeof record.text === "string") return record.text;
    }
  }
  return null;
}

function fallback(transcript: string): GenerateMeetingIntelligenceResult {
  return {
    provider: "fallback",
    model: null,
    insight: buildFallbackMeetingIntelligence(transcript),
    rawOutput: {},
  };
}
