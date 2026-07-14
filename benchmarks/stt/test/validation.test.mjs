import assert from "node:assert/strict";
import test from "node:test";

import { validateBenchmarkInputs } from "../lib/validation.mjs";

function validInputs() {
  return {
    config: {
      schemaVersion: 1,
      benchmarkId: "synthetic-validation",
      datasetRules: {
        minimumFixtures: 2,
        minimumLongFixtures: 0,
        longThresholdMs: 1_800_000,
        over60MinuteThresholdMs: 3_600_000,
        requireOver60MinuteWhenApproved: true,
        requiredConditions: ["quiet-near-field", "construction-noise", "multi-speaker"],
        requiredSources: ["browser", "mobile"],
        requireMobileM4a: true,
        requiredDurationBands: ["short", "medium"],
        shortMaximumMs: 300_000,
        mediumMaximumMs: 1_800_000,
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
    },
    manifest: {
      schemaVersion: 1,
      benchmarkId: "synthetic-validation",
      over60MinuteCaseApproved: false,
      fixtures: [
        {
          id: "fixture-a",
          audioRef: "private://fixture-a.m4a",
          source: "mobile",
          container: "m4a",
          durationMs: 120_000,
          language: "en-US",
          conditions: ["quiet-near-field"],
          speakerCount: 1,
          consentConfirmed: true,
          redactionConfirmed: true,
        },
        {
          id: "fixture-b",
          audioRef: "private://fixture-b.webm",
          source: "browser",
          container: "webm",
          durationMs: 600_000,
          language: "en-US",
          conditions: ["construction-noise", "multi-speaker"],
          speakerCount: 2,
          consentConfirmed: true,
          redactionConfirmed: true,
        },
      ],
    },
    references: {
      schemaVersion: 1,
      benchmarkId: "synthetic-validation",
      references: [
        { fixtureId: "fixture-a", transcript: "alpha", cues: [], entities: [] },
        { fixtureId: "fixture-b", transcript: "bravo", cues: [], entities: [] },
      ],
    },
    runs: {
      schemaVersion: 1,
      benchmarkId: "synthetic-validation",
      runs: [
        {
          runId: "run-a",
          candidateId: "candidate-a",
          fixtureId: "fixture-a",
          status: "succeeded",
          transcript: "alpha",
          cues: [],
          wallClockMs: 10_000,
          billableSeconds: 120,
          costUsd: 0.01,
          costBasis: "provider_reported",
          retryCount: 0,
          fallbackUsed: false,
          providerReportedTruncated: false,
          longFileWarningShown: null,
          confidence: {
            available: true,
            scope: "word",
            mean: 0.91,
            limitations: ["provider_calibrated"],
          },
          hypothesisEntities: [],
          entityReviewConfirmed: true,
        },
        {
          runId: "run-b",
          candidateId: "candidate-a",
          fixtureId: "fixture-b",
          status: "succeeded",
          transcript: "bravo",
          cues: [],
          wallClockMs: 20_000,
          billableSeconds: 600,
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
          hypothesisEntities: [],
          entityReviewConfirmed: true,
        },
      ],
    },
  };
}

test("accepts a structurally valid and complete benchmark matrix", () => {
  const result = validateBenchmarkInputs(validInputs());

  assert.equal(result.structurallyValid, true);
  assert.equal(result.acceptanceReady, true);
  assert.deepEqual(result.errors, []);
  assert.deepEqual(result.blockers, []);
  assert.deepEqual(result.coverage, {
    candidateCount: 1,
    expectedRunCount: 2,
    fixtureCount: 2,
    longFixtureCount: 0,
    over60MinuteFixtureCount: 0,
    referenceCount: 2,
    runCount: 2,
  });
});

test("separates external acceptance blockers from malformed input", () => {
  const inputs = validInputs();
  inputs.manifest.fixtures[0].consentConfirmed = false;
  inputs.manifest.fixtures[1].redactionConfirmed = false;
  inputs.config.datasetRules.minimumLongFixtures = 1;

  const result = validateBenchmarkInputs(inputs);

  assert.equal(result.structurallyValid, true);
  assert.equal(result.acceptanceReady, false);
  assert.deepEqual(
    result.blockers.map((blocker) => blocker.code).sort(),
    ["consent_not_confirmed", "insufficient_long_fixtures", "redaction_not_confirmed"],
  );
});

test("blocks acceptance when runtime, cost, confidence, or entity-review evidence is absent", () => {
  const inputs = validInputs();
  inputs.runs.runs[0].wallClockMs = null;
  inputs.runs.runs[0].billableSeconds = null;
  inputs.runs.runs[0].costUsd = null;
  inputs.runs.runs[0].costBasis = "unknown";
  delete inputs.runs.runs[0].confidence;
  delete inputs.runs.runs[0].hypothesisEntities;
  inputs.runs.runs[0].entityReviewConfirmed = false;

  const result = validateBenchmarkInputs(inputs);
  const codes = new Set(result.blockers.map((blocker) => blocker.code));

  assert.equal(result.structurallyValid, true);
  assert.equal(result.acceptanceReady, false);
  for (const code of [
    "missing_wall_clock_evidence",
    "missing_billable_seconds_evidence",
    "missing_cost_evidence",
    "unknown_cost_basis",
    "missing_confidence_evidence",
    "missing_hypothesis_entity_annotations",
    "entity_review_not_confirmed",
  ]) {
    assert.equal(codes.has(code), true, `expected blocker ${code}`);
  }
});

test("blocks advertised cue, speaker, and confidence capabilities without measured output", () => {
  const inputs = validInputs();
  inputs.config.candidates[0].capabilities = {
    cues: true,
    speakers: true,
    confidence: true,
  };
  inputs.runs.runs[1].confidence = {
    available: false,
    scope: "none",
    mean: null,
    limitations: ["not_returned"],
  };

  const result = validateBenchmarkInputs(inputs);
  const codes = new Set(result.blockers.map((blocker) => blocker.code));

  assert.equal(result.acceptanceReady, false);
  assert.equal(codes.has("missing_advertised_cue_evidence"), true);
  assert.equal(codes.has("missing_advertised_speaker_evidence"), true);
  assert.equal(codes.has("missing_advertised_confidence_evidence"), true);
});

test("requires timed, speaker-labeled, and entity references when Phase 0 enables them", () => {
  const inputs = validInputs();
  inputs.config.datasetRules.requireReferenceCues = true;
  inputs.config.datasetRules.requireSpeakerLabelsForMultiSpeaker = true;
  inputs.config.datasetRules.requireEntitiesForDomainFixtures = true;
  inputs.manifest.fixtures[0].conditions.push("domain-entities");

  const result = validateBenchmarkInputs(inputs);
  const codes = new Set(result.blockers.map((blocker) => blocker.code));

  assert.equal(result.structurallyValid, true);
  assert.equal(codes.has("missing_reference_cues"), true);
  assert.equal(codes.has("missing_reference_speaker_labels"), true);
  assert.equal(codes.has("missing_reference_entities"), true);
});

test("rejects unsafe paths, invalid cue ranges, raw confidence labels, and unclassified failures", () => {
  const inputs = validInputs();
  inputs.manifest.fixtures[0].audioRef = "/Users/example/private.m4a";
  inputs.references.references[0].cues = [
    { startMs: 2_000, endMs: 1_000, text: "invalid range" },
  ];
  inputs.runs.runs[0].confidence = {
    available: true,
    scope: "word",
    mean: 0.8,
    limitations: ["raw provider said something secret"],
  };
  inputs.runs.runs[1].status = "failed";
  delete inputs.runs.runs[1].transcript;
  delete inputs.runs.runs[1].cues;

  const result = validateBenchmarkInputs(inputs);
  const codes = new Set(result.errors.map((error) => error.code));

  assert.equal(result.structurallyValid, false);
  assert.equal(codes.has("unsafe_audio_ref"), true);
  assert.equal(codes.has("invalid_cue_range"), true);
  assert.equal(codes.has("invalid_confidence_limitation"), true);
  assert.equal(codes.has("missing_failure_error_code"), true);
});

test("blocks long local runs without warning screenshot/log evidence", () => {
  const inputs = validInputs();
  inputs.config.candidates[0].profile = "local-final-candidate";
  inputs.config.scoring.longFileWarningThresholdMs = 100_000;
  inputs.config.scoring.requireLongFileWarningEvidence = true;

  const result = validateBenchmarkInputs(inputs);
  const codes = new Set(result.blockers.map((blocker) => blocker.code));

  assert.equal(result.structurallyValid, true);
  assert.equal(codes.has("missing_long_file_warning_observation"), true);
  assert.equal(codes.has("missing_long_file_warning_evidence"), true);
});
