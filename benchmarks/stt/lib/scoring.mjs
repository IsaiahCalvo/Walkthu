import { alignTokenSequences, tokenizeTranscript } from "./alignment.mjs";

export function scoreRun({ fixture, candidate, reference, run, scoring }) {
  const referenceTokens = tokenizeTranscript(reference?.transcript ?? "");
  const hypothesisText = typeof run?.transcript === "string" ? run.transcript : "";
  const hypothesisTokens = tokenizeTranscript(hypothesisText);
  const succeeded = run?.status === "succeeded";
  const alignment = succeeded
    ? alignTokenSequences(referenceTokens, hypothesisTokens, {
        initialBandWords: scoring?.initialAlignmentBandWords,
        maximumBandWords: scoring?.maximumAlignmentBandWords,
      })
    : { operations: [], approximate: false };
  const substitutions = succeeded ? countOperations(alignment.operations, "substitution") : null;
  const deletions = succeeded ? countOperations(alignment.operations, "deletion") : null;
  const insertions = succeeded ? countOperations(alignment.operations, "insertion") : null;
  const errors = succeeded ? substitutions + deletions + insertions : null;
  const durationMs = finiteNumber(fixture?.durationMs);
  const wallClockMs = nullableNonNegative(run?.wallClockMs);
  const costUsd = nullableNonNegative(run?.costUsd);
  const cues = Array.isArray(run?.cues) ? run.cues : [];
  const cueCoverage = calculateCueCoverage(cues, durationMs);
  const truncation = classifyTruncation({
    explicit: run?.providerReportedTruncated === true,
    cueCoverage,
    floor: positiveNumber(scoring?.truncationCoverageFloor, 0.9),
  });
  const cueScores = scoreCues(reference?.cues, run?.cues, scoring);

  return {
    runId: run?.runId ?? null,
    fixtureId: fixture?.id ?? run?.fixtureId ?? null,
    candidateId: candidate?.id ?? run?.candidateId ?? null,
    provider: candidate?.provider ?? null,
    model: candidate?.model ?? null,
    profile: candidate?.profile ?? null,
    billingKind: candidate?.billingKind ?? null,
    status: run?.status ?? null,
    durationMs,
    source: fixture?.source ?? null,
    container: fixture?.container ?? null,
    conditions: Array.isArray(fixture?.conditions) ? [...fixture.conditions].sort() : [],
    retryCount: nullableNonNegative(run?.retryCount),
    fallbackUsed: run?.fallbackUsed === true,
    longFileWarningShown: run?.longFileWarningShown ?? null,
    errorCode:
      typeof run?.errorCode === "string" && /^[a-z0-9_]+$/.test(run.errorCode)
        ? run.errorCode
        : null,
    confidence: sanitizeConfidence(run?.confidence),
    wer: {
      alignmentApproximate: alignment.approximate,
      deletions,
      errors,
      hypothesisWordCount: hypothesisTokens.length,
      insertions,
      rate: succeeded && referenceTokens.length > 0 ? roundMetric(errors / referenceTokens.length) : null,
      referenceWordCount: referenceTokens.length,
      substitutions,
    },
    entities: scoreEntities(
      reference?.entities,
      run?.hypothesisEntities,
      succeeded && Array.isArray(run?.hypothesisEntities) && run?.entityReviewConfirmed === true,
    ),
    timing: cueScores.timing,
    speakers: cueScores.speakers,
    runtime: {
      realTimeFactor:
        wallClockMs !== null && durationMs > 0
          ? roundMetric(wallClockMs / durationMs)
          : null,
      wallClockMs,
    },
    cost: {
      billableSeconds: nullableNonNegative(run?.billableSeconds),
      costBasis:
        typeof run?.costBasis === "string" && /^[a-z_]+$/.test(run.costBasis)
          ? run.costBasis
          : null,
      costPerAudioHourUsd:
        costUsd !== null && durationMs > 0
          ? roundMetric((costUsd * 3_600_000) / durationMs)
          : null,
      costUsd,
    },
    resources: {
      batteryDeltaPercent: nullableNonNegative(run?.batteryDeltaPercent),
      installSizeMb: nullableNonNegative(run?.installSizeMb),
      peakMemoryMb: nullableNonNegative(run?.peakMemoryMb),
    },
    output: {
      characterCount: hypothesisText.length,
      cueCoverage,
      empty: hypothesisTokens.length === 0,
      truncation,
      wordCount: hypothesisTokens.length,
    },
  };
}

function sanitizeConfidence(raw) {
  const available = raw?.available === true;
  const mean =
    typeof raw?.mean === "number" && Number.isFinite(raw.mean) && raw.mean >= 0 && raw.mean <= 1
      ? roundMetric(raw.mean)
      : null;
  const limitations = Array.isArray(raw?.limitations)
    ? [...new Set(raw.limitations.filter((value) => typeof value === "string" && /^[a-z0-9_]+$/.test(value)))].sort()
    : [];
  const scope = ["word", "utterance", "transcript", "none"].includes(raw?.scope)
    ? raw.scope
    : "none";
  return { available, limitations, mean: available ? mean : null, scope: available ? scope : "none" };
}

function scoreCues(referenceCues, hypothesisCues, scoring) {
  const referenceWords = flattenCueWords(referenceCues);
  const hypothesisWords = flattenCueWords(hypothesisCues);
  const targetMs = positiveNumber(scoring?.timestampTargetMs, 1_000);
  if (referenceWords.length === 0 || hypothesisWords.length === 0) {
    return {
      timing: unsupportedTiming(targetMs),
      speakers: unsupportedSpeakers(referenceWords, hypothesisWords),
    };
  }

  const alignment = alignTokenSequences(
    referenceWords.map((word) => word.token),
    hypothesisWords.map((word) => word.token),
    {
      initialBandWords: scoring?.initialAlignmentBandWords,
      maximumBandWords: scoring?.maximumAlignmentBandWords,
    },
  );
  const pairs = alignment.operations
    .filter((operation) => operation.kind === "equal")
    .map((operation) => ({
      reference: referenceWords[operation.referenceIndex],
      hypothesis: hypothesisWords[operation.hypothesisIndex],
    }));
  if (pairs.length === 0) {
    return {
      timing: unsupportedTiming(targetMs),
      speakers: unsupportedSpeakers(referenceWords, hypothesisWords),
    };
  }

  const startErrors = pairs.map((pair) => Math.abs(pair.reference.startMs - pair.hypothesis.startMs));
  const endErrors = pairs.map((pair) => Math.abs(pair.reference.endMs - pair.hypothesis.endMs));
  const withinTargetCount = pairs.filter(
    (_pair, index) => startErrors[index] <= targetMs && endErrors[index] <= targetMs,
  ).length;

  return {
    timing: {
      matchedWordCount: pairs.length,
      medianEndErrorMs: roundMetric(median(endErrors)),
      medianStartErrorMs: roundMetric(median(startErrors)),
      method: "aligned_word_cue_interpolation",
      p95EndErrorMs: roundMetric(percentileNearestRank(endErrors, 0.95)),
      p95StartErrorMs: roundMetric(percentileNearestRank(startErrors, 0.95)),
      supported: true,
      targetMs,
      withinTargetRate: roundMetric(withinTargetCount / pairs.length),
    },
    speakers: scoreSpeakers(pairs, referenceWords, hypothesisWords),
  };
}

function flattenCueWords(rawCues) {
  const cues = Array.isArray(rawCues) ? rawCues : [];
  const words = [];
  for (const cue of cues) {
    const startMs = nullableNonNegative(cue?.startMs);
    const endMs = nullableNonNegative(cue?.endMs);
    const tokens = tokenizeTranscript(cue?.text ?? "");
    if (startMs === null || endMs === null || endMs < startMs || tokens.length === 0) continue;
    const wordDuration = (endMs - startMs) / tokens.length;
    for (const [index, token] of tokens.entries()) {
      words.push({
        token,
        startMs: startMs + wordDuration * index,
        endMs: startMs + wordDuration * (index + 1),
        speakerLabel:
          typeof cue?.speakerLabel === "string" && cue.speakerLabel.trim()
            ? cue.speakerLabel
            : null,
      });
    }
  }
  return words;
}

function scoreSpeakers(pairs, referenceWords, hypothesisWords) {
  const labeledPairs = pairs.filter(
    (pair) => pair.reference.speakerLabel !== null && pair.hypothesis.speakerLabel !== null,
  );
  const referenceLabels = sortedLabels(referenceWords);
  const hypothesisLabels = sortedLabels(hypothesisWords);
  if (labeledPairs.length === 0) {
    return unsupportedSpeakers(referenceWords, hypothesisWords);
  }

  const counts = hypothesisLabels.map((hypothesisLabel) =>
    referenceLabels.map(
      (referenceLabel) =>
        labeledPairs.filter(
          (pair) =>
            pair.hypothesis.speakerLabel === hypothesisLabel &&
            pair.reference.speakerLabel === referenceLabel,
        ).length,
    ),
  );
  const useApproximation = Math.max(referenceLabels.length, hypothesisLabels.length) > 12;
  const correct = useApproximation
    ? greedySpeakerMatches(counts)
    : optimalSpeakerMatches(counts, referenceLabels.length);
  const accuracy = correct / labeledPairs.length;
  return {
    accuracy: roundMetric(accuracy),
    alignedWordCount: labeledPairs.length,
    errorRate: roundMetric(1 - accuracy),
    hypothesisSpeakerCount: hypothesisLabels.length,
    mappingApproximate: useApproximation,
    referenceSpeakerCount: referenceLabels.length,
    supported: true,
  };
}

function unsupportedTiming(targetMs) {
  return {
    matchedWordCount: 0,
    medianEndErrorMs: null,
    medianStartErrorMs: null,
    method: "aligned_word_cue_interpolation",
    p95EndErrorMs: null,
    p95StartErrorMs: null,
    supported: false,
    targetMs,
    withinTargetRate: null,
  };
}

function unsupportedSpeakers(referenceWords, hypothesisWords) {
  return {
    accuracy: null,
    alignedWordCount: 0,
    errorRate: null,
    hypothesisSpeakerCount: sortedLabels(hypothesisWords).length,
    mappingApproximate: false,
    referenceSpeakerCount: sortedLabels(referenceWords).length,
    supported: false,
  };
}

function sortedLabels(words) {
  return [
    ...new Set(
      words
        .map((word) => word.speakerLabel)
        .filter((label) => typeof label === "string" && label.length > 0),
    ),
  ].sort();
}

function optimalSpeakerMatches(counts, referenceCount) {
  const memo = new Map();
  function visit(hypothesisIndex, usedMask) {
    if (hypothesisIndex >= counts.length) return 0;
    const key = `${hypothesisIndex}:${usedMask}`;
    const cached = memo.get(key);
    if (cached !== undefined) return cached;
    let best = visit(hypothesisIndex + 1, usedMask);
    for (let referenceIndex = 0; referenceIndex < referenceCount; referenceIndex += 1) {
      const bit = 1 << referenceIndex;
      if ((usedMask & bit) !== 0) continue;
      best = Math.max(
        best,
        counts[hypothesisIndex][referenceIndex] + visit(hypothesisIndex + 1, usedMask | bit),
      );
    }
    memo.set(key, best);
    return best;
  }
  return visit(0, 0);
}

function greedySpeakerMatches(counts) {
  const cells = [];
  for (const [hypothesisIndex, row] of counts.entries()) {
    for (const [referenceIndex, count] of row.entries()) {
      cells.push({ hypothesisIndex, referenceIndex, count });
    }
  }
  cells.sort((left, right) => right.count - left.count);
  const usedHypothesis = new Set();
  const usedReference = new Set();
  let total = 0;
  for (const cell of cells) {
    if (usedHypothesis.has(cell.hypothesisIndex) || usedReference.has(cell.referenceIndex)) continue;
    usedHypothesis.add(cell.hypothesisIndex);
    usedReference.add(cell.referenceIndex);
    total += cell.count;
  }
  return total;
}

function median(values) {
  const sorted = [...values].sort((left, right) => left - right);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? (sorted[middle - 1] + sorted[middle]) / 2
    : sorted[middle];
}

function percentileNearestRank(values, percentile) {
  const sorted = [...values].sort((left, right) => left - right);
  const index = Math.max(0, Math.ceil(percentile * sorted.length) - 1);
  return sorted[index];
}

function scoreEntities(rawReferences, rawHypotheses, scoreAvailable) {
  const references = (Array.isArray(rawReferences) ? rawReferences : []).map((entity) => ({
    aliases: [entity?.text, ...(Array.isArray(entity?.aliases) ? entity.aliases : [])]
      .map(normalizeEntityText)
      .filter(Boolean),
    kind: normalizedEntityKind(entity?.kind),
  }));
  const hypotheses = (Array.isArray(rawHypotheses) ? rawHypotheses : []).map((entity) => ({
    kind: normalizedEntityKind(entity?.kind),
    text: normalizeEntityText(entity?.text),
  }));
  const kinds = [
    ...new Set([...references.map((entity) => entity.kind), ...hypotheses.map((entity) => entity.kind)]),
  ].sort();
  const byKind = {};
  for (const kind of kinds) {
    const kindReferences = references.filter((entity) => entity.kind === kind);
    const kindHypotheses = hypotheses.filter((entity) => entity.kind === kind);
    byKind[kind] = entityCounts(kindReferences, kindHypotheses, scoreAvailable);
  }
  const counts = entityCounts(references, hypotheses, scoreAvailable);
  return {
    byKind,
    ...counts,
    method: "human_reviewed_exact_canonical_alias_entity_matching",
  };
}

function entityCounts(references, hypotheses, scoreAvailable) {
  const referenceCount = references.length;
  if (!scoreAvailable) {
    return {
      errorRate: null,
      f1: null,
      falseNegativeCount: null,
      falsePositiveCount: null,
      hypothesisCount: null,
      precision: null,
      recall: null,
      referenceCount,
      truePositiveCount: null,
    };
  }
  const truePositiveCount = maximumEntityMatches(references, hypotheses);
  const hypothesisCount = hypotheses.length;
  const falseNegativeCount = referenceCount - truePositiveCount;
  const falsePositiveCount = hypothesisCount - truePositiveCount;
  const precision = hypothesisCount > 0
    ? truePositiveCount / hypothesisCount
    : referenceCount > 0
      ? 0
      : null;
  const recall = referenceCount > 0 ? truePositiveCount / referenceCount : null;
  const f1 = precision !== null && recall !== null
    ? precision + recall > 0
      ? (2 * precision * recall) / (precision + recall)
      : 0
    : null;
  return {
    errorRate:
      referenceCount > 0
        ? roundMetric((falseNegativeCount + falsePositiveCount) / referenceCount)
        : falsePositiveCount > 0
          ? 1
          : null,
    f1: f1 === null ? null : roundMetric(f1),
    falseNegativeCount,
    falsePositiveCount,
    hypothesisCount,
    precision: precision === null ? null : roundMetric(precision),
    recall: recall === null ? null : roundMetric(recall),
    referenceCount,
    truePositiveCount,
  };
}

function maximumEntityMatches(references, hypotheses) {
  const hypothesisForReference = new Array(references.length).fill(-1);
  let count = 0;
  for (const [hypothesisIndex, hypothesis] of hypotheses.entries()) {
    const seenReferences = new Set();
    if (assignEntityMatch(hypothesisIndex, hypothesis, references, hypotheses, hypothesisForReference, seenReferences)) {
      count += 1;
    }
  }
  return count;
}

function assignEntityMatch(
  hypothesisIndex,
  hypothesis,
  references,
  hypotheses,
  hypothesisForReference,
  seenReferences,
) {
  for (const [referenceIndex, reference] of references.entries()) {
    if (
      seenReferences.has(referenceIndex) ||
      reference.kind !== hypothesis.kind ||
      !reference.aliases.includes(hypothesis.text)
    ) {
      continue;
    }
    seenReferences.add(referenceIndex);
    const priorHypothesisIndex = hypothesisForReference[referenceIndex];
    if (
      priorHypothesisIndex === -1 ||
      assignEntityMatch(
        priorHypothesisIndex,
        hypotheses[priorHypothesisIndex],
        references,
        hypotheses,
        hypothesisForReference,
        seenReferences,
      )
    ) {
      hypothesisForReference[referenceIndex] = hypothesisIndex;
      return true;
    }
  }
  return false;
}

function normalizeEntityText(value) {
  return tokenizeTranscript(typeof value === "string" ? value : "").join(" ");
}

function normalizedEntityKind(value) {
  return typeof value === "string" && value.trim() ? value.trim() : "unspecified";
}

function countOperations(operations, kind) {
  return operations.reduce((count, operation) => count + (operation.kind === kind ? 1 : 0), 0);
}

function calculateCueCoverage(cues, durationMs) {
  if (cues.length === 0 || !(durationMs > 0)) return null;
  const latestEndMs = cues.reduce((latest, cue) => {
    const endMs = nullableNonNegative(cue?.endMs);
    return endMs === null ? latest : Math.max(latest, endMs);
  }, 0);
  return roundMetric(Math.min(1, latestEndMs / durationMs));
}

function classifyTruncation({ explicit, cueCoverage, floor }) {
  if (explicit) return "reported";
  if (cueCoverage === null) return "not_assessable";
  return cueCoverage < floor ? "suspected" : "not_detected";
}

function finiteNumber(value) {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

function nullableNonNegative(value) {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null;
}

function positiveNumber(value, fallback) {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : fallback;
}

function roundMetric(value) {
  return Number(value.toFixed(6));
}
