import { scoreRun } from "./scoring.mjs";
import { validateBenchmarkInputs } from "./validation.mjs";

export class BenchmarkValidationError extends Error {
  constructor(validation) {
    super("Benchmark inputs contain structural errors.");
    this.name = "BenchmarkValidationError";
    this.validation = validation;
  }
}

export function scoreBenchmark({ config, manifest, references, runs, generatedAt }) {
  const validation = validateBenchmarkInputs({ config, manifest, references, runs });
  if (!validation.structurallyValid) throw new BenchmarkValidationError(validation);

  const fixtureById = new Map(manifest.fixtures.map((fixture) => [fixture.id, fixture]));
  const referenceById = new Map(
    references.references.map((reference) => [reference.fixtureId, reference]),
  );
  const candidateById = new Map(config.candidates.map((candidate) => [candidate.id, candidate]));
  const scoredRuns = [...runs.runs]
    .sort((left, right) =>
      `${left.candidateId}\u0000${left.fixtureId}`.localeCompare(
        `${right.candidateId}\u0000${right.fixtureId}`,
      ),
    )
    .map((run) =>
      scoreRun({
        fixture: fixtureById.get(run.fixtureId),
        candidate: candidateById.get(run.candidateId),
        reference: referenceById.get(run.fixtureId),
        run,
        scoring: config.scoring,
      }),
    );
  const candidates = config.candidates
    .map((candidate) => aggregateCandidate(candidate, scoredRuns, config.scoring))
    .sort((left, right) => left.candidateId.localeCompare(right.candidateId));

  return {
    schemaVersion: 1,
    benchmarkId: config.benchmarkId,
    generatedAt: generatedAt ?? new Date().toISOString(),
    acceptanceReady: validation.acceptanceReady,
    coverage: validation.coverage,
    blockers: validation.blockers,
    methodology: {
      entityMetric: "Human-reviewed hypothesis entity mentions are one-to-one matched by kind against normalized reference canonical/alias phrases. Precision, recall, F1, false positives/negatives, and (FP+FN)/reference entity error rate are reported.",
      speakerMetric: "Exact aligned words after a one-to-one, label-invariant speaker mapping; greedy approximation is marked for more than 12 labels.",
      timestampMetric: "Absolute start/end error on exact aligned words; cue times are evenly interpolated across words inside each cue.",
      truncationMetric: "Provider report wins; otherwise the last cue end divided by fixture duration is compared with the configured floor. Text-only output is not assessable.",
      werMetric: "Case-folded Unicode word alignment with substitutions, deletions, and insertions divided by reference words; capped band alignments are marked approximate.",
    },
    candidates,
    runs: scoredRuns,
  };
}

function aggregateCandidate(candidate, allRuns, scoring) {
  const runs = allRuns.filter((run) => run.candidateId === candidate.id);
  const successful = runs.filter((run) => run.status === "succeeded");
  const attempted = runs.filter((run) => run.status !== "skipped");
  const failedRunCount = runs.filter((run) => run.status === "failed").length;
  const timedOutRunCount = runs.filter((run) => run.status === "timed_out").length;
  const skippedRunCount = runs.filter((run) => run.status === "skipped").length;
  const totalAttemptedAudioHours = sum(attempted.map((run) => run.durationMs)) / 3_600_000;
  const successfulAudioHours = sum(successful.map((run) => run.durationMs)) / 3_600_000;
  const knownCosts = attempted.filter((run) => run.cost.costUsd !== null);
  const knownBillable = attempted.filter((run) => run.cost.billableSeconds !== null);
  const costCoverageRate = attempted.length > 0 ? knownCosts.length / attempted.length : null;
  const billableCoverageRate = attempted.length > 0 ? knownBillable.length / attempted.length : null;
  const totalCostUsd = costCoverageRate === 1 ? sum(knownCosts.map((run) => run.cost.costUsd)) : null;
  const totalBillableSeconds =
    billableCoverageRate === 1
      ? sum(knownBillable.map((run) => run.cost.billableSeconds))
      : null;
  const scoredReferenceWords = sum(successful.map((run) => run.wer.referenceWordCount));
  const werErrors = sum(successful.map((run) => run.wer.errors));
  const entityEvidenceRuns = successful.filter(
    (run) => run.entities.truePositiveCount !== null,
  );
  const referenceEntities = sum(entityEvidenceRuns.map((run) => run.entities.referenceCount));
  const hypothesisEntities = sum(entityEvidenceRuns.map((run) => run.entities.hypothesisCount));
  const truePositiveEntities = sum(entityEvidenceRuns.map((run) => run.entities.truePositiveCount));
  const falsePositiveEntities = sum(entityEvidenceRuns.map((run) => run.entities.falsePositiveCount));
  const falseNegativeEntities = sum(entityEvidenceRuns.map((run) => run.entities.falseNegativeCount));
  const realTimeFactors = attempted
    .map((run) => run.runtime.realTimeFactor)
    .filter((value) => value !== null);
  const denominator = attempted.length;
  const timedRuns = successful.filter((run) => run.timing.supported);
  const timedWords = sum(timedRuns.map((run) => run.timing.matchedWordCount));
  const speakerRuns = successful.filter((run) => run.speakers.supported);
  const speakerWords = sum(speakerRuns.map((run) => run.speakers.alignedWordCount));
  const confidenceValues = successful
    .map((run) => run.confidence.mean)
    .filter((value) => value !== null);
  const errorCodes = {};
  for (const code of [...new Set(runs.map((run) => run.errorCode).filter(Boolean))].sort()) {
    errorCodes[code] = runs.filter((run) => run.errorCode === code).length;
  }

  return {
    billableCoverageRate:
      billableCoverageRate === null ? null : roundMetric(billableCoverageRate),
    candidateId: candidate.id,
    supportsConfidence: candidate.capabilities?.confidence === true,
    supportsCues: candidate.capabilities?.cues === true,
    supportsSpeakers: candidate.capabilities?.speakers === true,
    costCoverageRate: costCoverageRate === null ? null : roundMetric(costCoverageRate),
    costPerAttemptedAudioHourUsd:
      totalCostUsd !== null && totalAttemptedAudioHours > 0
        ? roundMetric(totalCostUsd / totalAttemptedAudioHours)
        : null,
    emptyOutputRunCount: attempted.filter((run) => run.output.empty).length,
    errorCodes,
    entityErrorRate:
      referenceEntities > 0
        ? roundMetric((falsePositiveEntities + falseNegativeEntities) / referenceEntities)
        : falsePositiveEntities > 0
          ? 1
          : null,
    entityF1:
      referenceEntities > 0
        ? roundMetric(
            (2 * truePositiveEntities) /
              (2 * truePositiveEntities + falsePositiveEntities + falseNegativeEntities),
          )
        : null,
    entityFalseNegativeCount: falseNegativeEntities,
    entityFalsePositiveCount: falsePositiveEntities,
    entityPrecision:
      hypothesisEntities > 0
        ? roundMetric(truePositiveEntities / hypothesisEntities)
        : referenceEntities > 0
          ? 0
          : null,
    entityTruePositiveCount: truePositiveEntities,
    entityReviewCoverageRate:
      successful.length > 0
        ? roundMetric(entityEvidenceRuns.length / successful.length)
        : null,
    failedRunCount,
    failureRate:
      denominator > 0 ? roundMetric((failedRunCount + timedOutRunCount) / denominator) : null,
    fallbackRunCount: runs.filter((run) => run.fallbackUsed).length,
    longFileWarningMissCount: runs.filter(
      (run) =>
        run.billingKind === "local-compute" &&
        run.durationMs > positiveNumber(scoring?.longFileWarningThresholdMs, 600_000) &&
        run.longFileWarningShown === false,
    ).length,
    meanConfidence:
      confidenceValues.length > 0
        ? roundMetric(sum(confidenceValues) / confidenceValues.length)
        : null,
    medianBatteryDeltaPercent: medianNullable(
      runs.map((run) => run.resources.batteryDeltaPercent),
    ),
    medianInstallSizeMb: medianNullable(runs.map((run) => run.resources.installSizeMb)),
    medianPeakMemoryMb: medianNullable(runs.map((run) => run.resources.peakMemoryMb)),
    medianRealTimeFactor:
      realTimeFactors.length > 0 ? roundMetric(median(realTimeFactors)) : null,
    medianTimestampStartErrorMs: medianNullable(
      timedRuns.map((run) => run.timing.medianStartErrorMs),
    ),
    model: candidate.model,
    profile: candidate.profile,
    provider: candidate.provider,
    referenceEntityRecall:
      referenceEntities > 0 ? roundMetric(truePositiveEntities / referenceEntities) : null,
    reportedTruncationRunCount: runs.filter((run) => run.output.truncation === "reported").length,
    retryCount: sum(runs.map((run) => run.retryCount)),
    runCount: runs.length,
    skippedRunCount,
    speakerAccuracy:
      speakerWords > 0
        ? roundMetric(
            sum(
              speakerRuns.map(
                (run) => run.speakers.accuracy * run.speakers.alignedWordCount,
              ),
            ) / speakerWords,
          )
        : null,
    successfulAudioHours: roundMetric(successfulAudioHours),
    successfulRunCount: successful.length,
    suspectedTruncationRunCount: runs.filter((run) => run.output.truncation === "suspected").length,
    timedOutRunCount,
    totalAttemptedAudioHours: roundMetric(totalAttemptedAudioHours),
    totalBillableSeconds:
      totalBillableSeconds === null ? null : roundMetric(totalBillableSeconds),
    totalCostUsd: totalCostUsd === null ? null : roundMetric(totalCostUsd),
    timestampWithinTargetRate:
      timedWords > 0
        ? roundMetric(
            sum(
              timedRuns.map(
                (run) => run.timing.withinTargetRate * run.timing.matchedWordCount,
              ),
            ) / timedWords,
          )
        : null,
    weightedWer: scoredReferenceWords > 0 ? roundMetric(werErrors / scoredReferenceWords) : null,
  };
}

function sum(values) {
  return values.reduce(
    (total, value) => total + (typeof value === "number" && Number.isFinite(value) ? value : 0),
    0,
  );
}

function median(values) {
  const sorted = [...values].sort((left, right) => left - right);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? (sorted[middle - 1] + sorted[middle]) / 2
    : sorted[middle];
}

function medianNullable(values) {
  const present = values.filter(
    (value) => typeof value === "number" && Number.isFinite(value),
  );
  return present.length > 0 ? roundMetric(median(present)) : null;
}

function roundMetric(value) {
  return Number(value.toFixed(6));
}

function positiveNumber(value, fallback) {
  return typeof value === "number" && Number.isFinite(value) && value > 0
    ? value
    : fallback;
}
