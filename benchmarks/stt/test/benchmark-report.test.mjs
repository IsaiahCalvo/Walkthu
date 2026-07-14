import assert from "node:assert/strict";
import test from "node:test";

import { scoreBenchmark } from "../lib/benchmark-report.mjs";

test("aggregates successful quality separately while charging failed attempts to economics", () => {
  const config = {
    schemaVersion: 1,
    benchmarkId: "synthetic-aggregate",
    datasetRules: {
      minimumFixtures: 2,
      minimumLongFixtures: 0,
      requiredConditions: [],
      requiredSources: [],
      requiredDurationBands: [],
    },
    scoring: {
      timestampTargetMs: 1_000,
      truncationCoverageFloor: 0.9,
      initialAlignmentBandWords: 64,
      maximumAlignmentBandWords: 4_096,
    },
    candidates: [
      {
        id: "candidate-a",
        provider: "provider-a",
        model: "model-a",
        profile: "cloud-standard-candidate",
        billingKind: "paid-cloud",
      },
    ],
  };
  const manifest = {
    schemaVersion: 1,
    benchmarkId: "synthetic-aggregate",
    over60MinuteCaseApproved: false,
    fixtures: [
      {
        id: "fixture-a",
        audioRef: "private://fixture-a.webm",
        source: "browser",
        container: "webm",
        durationMs: 100_000,
        language: "en-US",
        conditions: [],
        speakerCount: 1,
        consentConfirmed: true,
        redactionConfirmed: true,
      },
      {
        id: "fixture-b",
        audioRef: "private://fixture-b.m4a",
        source: "mobile",
        container: "m4a",
        durationMs: 200_000,
        language: "en-US",
        conditions: [],
        speakerCount: 1,
        consentConfirmed: true,
        redactionConfirmed: true,
      },
    ],
  };
  const references = {
    schemaVersion: 1,
    benchmarkId: "synthetic-aggregate",
    references: [
      {
        fixtureId: "fixture-a",
        transcript: "install the red panel today",
        cues: [],
        entities: [{ id: "e1", kind: "domain_term", text: "red panel", aliases: [] }],
      },
      { fixtureId: "fixture-b", transcript: "close door", cues: [], entities: [] },
    ],
  };
  const runs = {
    schemaVersion: 1,
    benchmarkId: "synthetic-aggregate",
    runs: [
      {
        runId: "run-a",
        candidateId: "candidate-a",
        fixtureId: "fixture-a",
        status: "succeeded",
        transcript: "install red pane today",
        cues: [],
        wallClockMs: 25_000,
        billableSeconds: 100,
        costUsd: 0.05,
        costBasis: "provider_reported",
        retryCount: 0,
        fallbackUsed: false,
        providerReportedTruncated: false,
        longFileWarningShown: null,
        confidence: {
          available: false,
          scope: "none",
          mean: null,
          limitations: ["not_returned"],
        },
        hypothesisEntities: [{ kind: "domain_term", text: "red pane" }],
        entityReviewConfirmed: true,
        peakMemoryMb: 512,
      },
      {
        runId: "run-b",
        candidateId: "candidate-a",
        fixtureId: "fixture-b",
        status: "failed",
        wallClockMs: 40_000,
        billableSeconds: 0,
        costUsd: 0.02,
        costBasis: "provider_reported",
        retryCount: 2,
        fallbackUsed: true,
        errorCode: "provider_timeout",
        providerReportedTruncated: false,
        longFileWarningShown: null,
        confidence: {
          available: false,
          scope: "none",
          mean: null,
          limitations: ["not_returned"],
        },
      },
    ],
  };

  const report = scoreBenchmark({
    config,
    manifest,
    references,
    runs,
    generatedAt: "2026-07-14T00:00:00.000Z",
  });

  assert.equal(report.schemaVersion, 1);
  assert.equal(report.acceptanceReady, true);
  assert.equal(report.candidates.length, 1);
  assert.deepEqual(report.candidates[0], {
    candidateId: "candidate-a",
    billableCoverageRate: 1,
    costCoverageRate: 1,
    costPerAttemptedAudioHourUsd: 0.84,
    emptyOutputRunCount: 1,
    errorCodes: { provider_timeout: 1 },
    entityErrorRate: 2,
    entityF1: 0,
    entityFalseNegativeCount: 1,
    entityFalsePositiveCount: 1,
    entityPrecision: 0,
    entityReviewCoverageRate: 1,
    entityTruePositiveCount: 0,
    failedRunCount: 1,
    failureRate: 0.5,
    fallbackRunCount: 1,
    longFileWarningMissCount: 0,
    meanConfidence: null,
    medianBatteryDeltaPercent: null,
    medianInstallSizeMb: null,
    medianPeakMemoryMb: 512,
    medianRealTimeFactor: 0.225,
    medianTimestampStartErrorMs: null,
    model: "model-a",
    profile: "cloud-standard-candidate",
    provider: "provider-a",
    referenceEntityRecall: 0,
    reportedTruncationRunCount: 0,
    retryCount: 2,
    runCount: 2,
    skippedRunCount: 0,
    speakerAccuracy: null,
    successfulAudioHours: 0.027778,
    successfulRunCount: 1,
    suspectedTruncationRunCount: 0,
    supportsConfidence: false,
    supportsCues: false,
    supportsSpeakers: false,
    timedOutRunCount: 0,
    totalAttemptedAudioHours: 0.083333,
    totalBillableSeconds: 100,
    totalCostUsd: 0.07,
    timestampWithinTargetRate: null,
    weightedWer: 0.4,
  });
  assert.equal(JSON.stringify(report).includes("install the red panel"), false);
  assert.equal(JSON.stringify(report).includes("private://"), false);

  runs.runs[1].costUsd = null;
  const unknownCostReport = scoreBenchmark({
    config,
    manifest,
    references,
    runs,
    generatedAt: "2026-07-14T00:00:00.000Z",
  });
  assert.equal(unknownCostReport.candidates[0].costCoverageRate, 0.5);
  assert.equal(unknownCostReport.candidates[0].totalCostUsd, null);
  assert.equal(unknownCostReport.candidates[0].costPerAttemptedAudioHourUsd, null);
});
