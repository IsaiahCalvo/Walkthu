import { afterEach, expect, it, vi } from "vitest";
import { generateMeetingIntelligence } from "./meeting-intelligence-server";

afterEach(() => vi.useRealTimers());

it("falls back when the Summary provider sends headers and stalls on the body", async () => {
  vi.useFakeTimers();
  let finishBody = () => {};
  const provider = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
    const signal = init?.signal;
    const body = new ReadableStream({
      start(controller) {
        finishBody = () => { if (!signal?.aborted) controller.close(); };
        signal?.addEventListener("abort", () => controller.error(signal.reason), { once: true });
      },
    });
    return new Response(body, { headers: { "content-type": "application/json" } });
  });

  let outcome = "still generating";
  const generation = generateMeetingIntelligence({
    transcript: "Replace the west door closer.",
    mode: "cloud",
    env: {
      WALKTHROUGH_CLOUD_AI_ENABLED: "true",
      WALKTHROUGH_GEMINI_TIMEOUT_MS: "100",
      GEMINI_API_KEY: "mock-fixture-value",
    },
    fetchImpl: provider,
  }).then((result) => { outcome = result.provider; });

  await vi.advanceTimersByTimeAsync(1000);
  const afterDeadline = outcome;
  finishBody();
  await generation;

  expect(provider).toHaveBeenCalledOnce();
  expect(afterDeadline).toBe("fallback");
});
