import assert from "node:assert/strict";
import test from "node:test";

import {
  assertRedactedArtifact,
  candidateSummaryCsv,
  scoredRunsCsv,
} from "../lib/artifacts.mjs";

test("redaction guard rejects private transcript/audio fields", () => {
  assert.throws(
    () =>
      assertRedactedArtifact({
        benchmarkId: "example",
        runs: [{ fixtureId: "fixture-a", transcript: "private words" }],
      }),
    /forbidden key transcript/,
  );
  assert.throws(
    () => assertRedactedArtifact({ benchmarkId: "example", source: "private:\/\/audio.m4a" }),
    /private fixture reference/,
  );
});

test("renders stable CSV fields without raw text or paths", () => {
  const report = {
    candidates: [
      {
        candidateId: "candidate-a",
        provider: "provider,a",
        model: "model-a",
        profile: "cloud-standard-candidate",
        runCount: 1,
        successfulRunCount: 1,
        failureRate: 0,
        weightedWer: 0.2,
        referenceEntityRecall: 1,
        medianRealTimeFactor: 0.5,
        totalCostUsd: 0.1,
        costPerAttemptedAudioHourUsd: 0.6,
      },
    ],
    runs: [
      {
        runId: "run-a",
        fixtureId: "fixture-a",
        candidateId: "candidate-a",
        status: "succeeded",
        durationMs: 600_000,
        wer: { rate: 0.2 },
        entities: { referenceRecall: 1 },
        timing: { medianStartErrorMs: 100, p95StartErrorMs: 200, withinTargetRate: 1 },
        speakers: { accuracy: null },
        runtime: { wallClockMs: 300_000, realTimeFactor: 0.5 },
        cost: { billableSeconds: 600, costUsd: 0.1, costPerAudioHourUsd: 0.6 },
        retryCount: 0,
        fallbackUsed: false,
        errorCode: null,
        output: { characterCount: 100, wordCount: 20, empty: false, truncation: "not_assessable" },
        longFileWarningShown: null,
      },
    ],
  };

  const candidateCsv = candidateSummaryCsv(report);
  const runCsv = scoredRunsCsv(report);

  assert.match(candidateCsv, /"provider,a"/);
  assert.match(runCsv, /fixture-a/);
  assert.doesNotMatch(`${candidateCsv}\n${runCsv}`, /private:\/\//);
  assert.doesNotMatch(`${candidateCsv}\n${runCsv}`, /transcript/i);
});
