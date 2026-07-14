import assert from "node:assert/strict";
import test from "node:test";

import { scoreRun } from "../lib/scoring.mjs";

const scoringConfig = {
  timestampTargetMs: 1_000,
  truncationCoverageFloor: 0.9,
  initialAlignmentBandWords: 64,
  maximumAlignmentBandWords: 4_096,
};

function baseInput() {
  return {
    fixture: {
      id: "fixture-a",
      durationMs: 100_000,
      conditions: ["quiet-near-field"],
      source: "browser",
      container: "webm",
      speakerCount: 1,
    },
    candidate: {
      id: "candidate-a",
      provider: "provider-a",
      model: "model-a",
      profile: "cloud-standard-candidate",
      billingKind: "paid-cloud",
    },
    reference: {
      fixtureId: "fixture-a",
      transcript: "Install the red panel today.",
      cues: [],
      entities: [],
    },
    run: {
      runId: "run-a",
      fixtureId: "fixture-a",
      candidateId: "candidate-a",
      status: "succeeded",
      transcript: "Install red pane today.",
      cues: [],
      wallClockMs: 25_000,
      billableSeconds: 100,
      costUsd: 0.05,
      costBasis: "provider_reported",
      retryCount: 0,
      fallbackUsed: false,
      providerReportedTruncated: false,
      longFileWarningShown: null,
      hypothesisEntities: [],
      entityReviewConfirmed: true,
    },
    scoring: scoringConfig,
  };
}

test("scores WER, runtime, output size, and measured cost from known literals", () => {
  const result = scoreRun(baseInput());

  assert.deepEqual(result.wer, {
    alignmentApproximate: false,
    deletions: 1,
    errors: 2,
    hypothesisWordCount: 4,
    insertions: 0,
    rate: 0.4,
    referenceWordCount: 5,
    substitutions: 1,
  });
  assert.deepEqual(result.runtime, {
    realTimeFactor: 0.25,
    wallClockMs: 25_000,
  });
  assert.deepEqual(result.cost, {
    billableSeconds: 100,
    costBasis: "provider_reported",
    costPerAudioHourUsd: 1.8,
    costUsd: 0.05,
  });
  assert.deepEqual(result.output, {
    characterCount: 23,
    cueCoverage: null,
    empty: false,
    truncation: "not_assessable",
    wordCount: 4,
  });
});

test("reports reference entity recall by domain kind without exposing entity text", () => {
  const input = baseInput();
  input.reference.entities = [
    {
      id: "entity-1",
      kind: "name",
      text: "Riverton Mechanical",
      aliases: ["Riverton"],
    },
    {
      id: "entity-2",
      kind: "address",
      text: "24 North Pine Street",
      aliases: ["24 N Pine St"],
    },
    {
      id: "entity-3",
      kind: "quantity",
      text: "three-quarter inch",
      aliases: ["three quarter inch"],
    },
  ];
  input.run.transcript = "Riverton needs a three quarter inch fitting at 24 North Pine Road.";
  input.run.hypothesisEntities = [
    { kind: "name", text: "Riverton" },
    { kind: "quantity", text: "three quarter inch" },
    { kind: "address", text: "24 North Pine Road" },
  ];

  const result = scoreRun(input);

  assert.deepEqual(result.entities, {
    byKind: {
      address: {
        errorRate: 2,
        f1: 0,
        falseNegativeCount: 1,
        falsePositiveCount: 1,
        hypothesisCount: 1,
        precision: 0,
        recall: 0,
        referenceCount: 1,
        truePositiveCount: 0,
      },
      name: {
        errorRate: 0,
        f1: 1,
        falseNegativeCount: 0,
        falsePositiveCount: 0,
        hypothesisCount: 1,
        precision: 1,
        recall: 1,
        referenceCount: 1,
        truePositiveCount: 1,
      },
      quantity: {
        errorRate: 0,
        f1: 1,
        falseNegativeCount: 0,
        falsePositiveCount: 0,
        hypothesisCount: 1,
        precision: 1,
        recall: 1,
        referenceCount: 1,
        truePositiveCount: 1,
      },
    },
    errorRate: 0.666667,
    f1: 0.666667,
    falseNegativeCount: 1,
    falsePositiveCount: 1,
    hypothesisCount: 3,
    method: "human_reviewed_exact_canonical_alias_entity_matching",
    precision: 0.666667,
    recall: 0.666667,
    referenceCount: 3,
    truePositiveCount: 2,
  });
  assert.equal(JSON.stringify(result.entities).includes("Riverton"), false);
  assert.equal(JSON.stringify(result.entities).includes("Pine"), false);
});

test("charges human-reviewed hallucinated entities as false positives", () => {
  const input = baseInput();
  input.reference.entities = [
    { id: "entity-1", kind: "name", text: "Riverton Mechanical", aliases: ["Riverton"] },
  ];
  input.run.transcript = "Riverton and invented Acme Roofing will attend.";
  input.run.hypothesisEntities = [
    { kind: "name", text: "Riverton" },
    { kind: "name", text: "Acme Roofing" },
  ];

  const result = scoreRun(input);

  assert.equal(result.entities.truePositiveCount, 1);
  assert.equal(result.entities.falsePositiveCount, 1);
  assert.equal(result.entities.falseNegativeCount, 0);
  assert.equal(result.entities.precision, 0.5);
  assert.equal(result.entities.recall, 1);
  assert.equal(result.entities.f1, 0.666667);
  assert.equal(result.entities.errorRate, 1);
});

test("scores cue timing and speaker attribution after label-invariant alignment", () => {
  const input = baseInput();
  input.fixture.durationMs = 4_000;
  input.fixture.speakerCount = 2;
  input.reference.transcript = "inspected valve closed door";
  input.reference.cues = [
    { startMs: 0, endMs: 2_000, text: "inspected valve", speakerLabel: "foreman" },
    { startMs: 2_000, endMs: 4_000, text: "closed door", speakerLabel: "inspector" },
  ];
  input.run.transcript = "inspected valve closed door";
  input.run.cues = [
    { startMs: 250, endMs: 2_250, text: "inspected valve", speakerLabel: "speaker-1" },
    { startMs: 2_500, endMs: 4_500, text: "closed door", speakerLabel: "speaker-2" },
  ];

  const result = scoreRun(input);

  assert.deepEqual(result.timing, {
    matchedWordCount: 4,
    medianEndErrorMs: 375,
    medianStartErrorMs: 375,
    method: "aligned_word_cue_interpolation",
    p95EndErrorMs: 500,
    p95StartErrorMs: 500,
    supported: true,
    targetMs: 1_000,
    withinTargetRate: 1,
  });
  assert.deepEqual(result.speakers, {
    accuracy: 1,
    alignedWordCount: 4,
    errorRate: 0,
    hypothesisSpeakerCount: 2,
    mappingApproximate: false,
    referenceSpeakerCount: 2,
    supported: true,
  });
});

test("flags likely truncation and preserves only safe failure/confidence signals", () => {
  const input = baseInput();
  input.fixture.durationMs = 10_000;
  input.run.cues = [{ startMs: 0, endMs: 8_000, text: "install red pane today" }];
  input.run.errorCode = null;
  input.run.confidence = {
    available: true,
    scope: "word",
    mean: 0.82,
    limitations: ["provider_calibrated"],
  };

  const result = scoreRun(input);

  assert.equal(result.output.cueCoverage, 0.8);
  assert.equal(result.output.truncation, "suspected");
  assert.deepEqual(result.confidence, {
    available: true,
    limitations: ["provider_calibrated"],
    mean: 0.82,
    scope: "word",
  });
  assert.equal(result.errorCode, null);
  assert.equal(Object.hasOwn(result, "transcript"), false);
  assert.equal(Object.hasOwn(result, "cues"), false);
});

test("does not turn provider failures into artificial 100% WER", () => {
  const input = baseInput();
  input.reference.entities = [
    { id: "entity-1", kind: "domain_term", text: "red panel", aliases: [] },
  ];
  input.run.status = "failed";
  delete input.run.transcript;
  delete input.run.cues;
  input.run.errorCode = "provider_timeout";

  const result = scoreRun(input);

  assert.equal(result.wer.rate, null);
  assert.equal(result.wer.errors, null);
  assert.equal(result.entities.recall, null);
  assert.equal(result.entities.truePositiveCount, null);
  assert.equal(result.output.empty, true);
});
