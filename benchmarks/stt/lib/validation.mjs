const RUN_STATUSES = new Set(["succeeded", "failed", "timed_out", "skipped"]);
const CANDIDATE_PROFILES = new Set([
  "cloud-standard-candidate",
  "cloud-premium-best-candidate",
  "local-final-candidate",
  "text-only-fallback-candidate",
]);
const BILLING_KINDS = new Set(["paid-cloud", "local-compute", "device-local", "no-provider"]);
const COST_BASES = new Set([
  "provider_reported",
  "invoice_rate",
  "measured_local_compute",
  "unknown",
]);
const CONFIDENCE_LIMITATIONS = new Set([
  "not_returned",
  "not_comparable",
  "provider_calibrated",
  "postprocessed",
  "unknown",
]);

export function validateBenchmarkInputs({ config, manifest, references, runs }) {
  const errors = [];
  const blockers = [];

  validateTopLevel(config, "config", errors);
  validateTopLevel(manifest, "manifest", errors);
  validateTopLevel(references, "references", errors);
  if (runs !== undefined) validateTopLevel(runs, "runs", errors);

  const benchmarkIds = [config, manifest, references, runs]
    .filter(Boolean)
    .map((value) => value?.benchmarkId)
    .filter((value) => typeof value === "string");
  if (new Set(benchmarkIds).size > 1) {
    addIssue(errors, "benchmark_id_mismatch", "$", "All inputs must use the same benchmarkId.");
  }

  const fixtures = Array.isArray(manifest?.fixtures) ? manifest.fixtures : [];
  const referenceRows = Array.isArray(references?.references) ? references.references : [];
  const candidates = Array.isArray(config?.candidates) ? config.candidates : [];
  const runRows = Array.isArray(runs?.runs) ? runs.runs : [];

  const fixtureIds = validateFixtures(fixtures, errors, blockers);
  const candidateIds = validateCandidates(candidates, errors);
  validateReferences(referenceRows, fixtureIds, errors);
  validateRuns(runRows, fixtures, fixtureIds, candidates, candidateIds, errors, blockers);
  validateLongFileWarningEvidence({
    runs: runRows,
    fixtures,
    candidates,
    scoring: isRecord(config?.scoring) ? config.scoring : {},
    blockers,
  });

  const rules = isRecord(config?.datasetRules) ? config.datasetRules : {};
  const longThresholdMs = positiveNumber(rules.longThresholdMs, 1_800_000);
  const over60ThresholdMs = positiveNumber(rules.over60MinuteThresholdMs, 3_600_000);
  const longFixtureCount = fixtures.filter(
    (fixture) => numberValue(fixture?.durationMs) > longThresholdMs,
  ).length;
  const over60MinuteFixtureCount = fixtures.filter(
    (fixture) => numberValue(fixture?.durationMs) > over60ThresholdMs,
  ).length;

  validateDatasetCoverage({ fixtures, manifest, rules, longFixtureCount, over60MinuteFixtureCount }, blockers);
  validateReferenceCoverage(fixtures, referenceRows, rules, blockers);
  validateRunCoverage(fixtures, candidates, runRows, blockers);

  const coverage = {
    candidateCount: candidates.length,
    expectedRunCount: candidates.length * fixtures.length,
    fixtureCount: fixtures.length,
    longFixtureCount,
    over60MinuteFixtureCount,
    referenceCount: referenceRows.length,
    runCount: runRows.length,
  };

  return {
    structurallyValid: errors.length === 0,
    acceptanceReady: errors.length === 0 && blockers.length === 0,
    errors,
    blockers,
    coverage,
  };
}

function validateTopLevel(value, name, errors) {
  if (!isRecord(value)) {
    addIssue(errors, "invalid_object", name, `${name} must be a JSON object.`);
    return;
  }
  if (value.schemaVersion !== 1) {
    addIssue(errors, "unsupported_schema_version", `${name}.schemaVersion`, "schemaVersion must be 1.");
  }
  if (!nonEmptyString(value.benchmarkId)) {
    addIssue(errors, "missing_benchmark_id", `${name}.benchmarkId`, "benchmarkId is required.");
  }
}

function validateFixtures(fixtures, errors, blockers) {
  const ids = new Set();
  for (const [index, fixture] of fixtures.entries()) {
    const path = `manifest.fixtures[${index}]`;
    if (!isRecord(fixture)) {
      addIssue(errors, "invalid_fixture", path, "Fixture must be an object.");
      continue;
    }
    if (!addUniqueId(ids, fixture.id, `${path}.id`, errors)) continue;
    if (!safeAudioRef(fixture.audioRef)) {
      addIssue(
        errors,
        "unsafe_audio_ref",
        `${path}.audioRef`,
        "audioRef must be a private:// URI or safe relative path without traversal.",
      );
    }
    if (!nonEmptyString(fixture.source)) {
      addIssue(errors, "missing_source", `${path}.source`, "source is required.");
    }
    if (!nonEmptyString(fixture.container)) {
      addIssue(errors, "missing_container", `${path}.container`, "container is required.");
    }
    if (!(numberValue(fixture.durationMs) > 0)) {
      addIssue(errors, "invalid_duration", `${path}.durationMs`, "durationMs must be positive.");
    }
    if (!nonEmptyString(fixture.language)) {
      addIssue(errors, "missing_language", `${path}.language`, "language is required.");
    }
    if (!Array.isArray(fixture.conditions) || fixture.conditions.some((value) => !nonEmptyString(value))) {
      addIssue(errors, "invalid_conditions", `${path}.conditions`, "conditions must be an array of labels.");
    }
    if (!Number.isInteger(fixture.speakerCount) || fixture.speakerCount < 1) {
      addIssue(errors, "invalid_speaker_count", `${path}.speakerCount`, "speakerCount must be at least 1.");
    }
    if (fixture.consentConfirmed !== true) {
      addIssue(
        blockers,
        "consent_not_confirmed",
        `${path}.consentConfirmed`,
        "Every fixture needs explicit consent confirmation.",
      );
    }
    if (fixture.redactionConfirmed !== true) {
      addIssue(
        blockers,
        "redaction_not_confirmed",
        `${path}.redactionConfirmed`,
        "Every fixture needs explicit redaction confirmation.",
      );
    }
  }
  return ids;
}

function validateCandidates(candidates, errors) {
  const ids = new Set();
  for (const [index, candidate] of candidates.entries()) {
    const path = `config.candidates[${index}]`;
    if (!isRecord(candidate)) {
      addIssue(errors, "invalid_candidate", path, "Candidate must be an object.");
      continue;
    }
    if (!addUniqueId(ids, candidate.id, `${path}.id`, errors)) continue;
    for (const field of ["provider", "model", "profile", "billingKind"]) {
      if (!nonEmptyString(candidate[field])) {
        addIssue(errors, `missing_candidate_${field}`, `${path}.${field}`, `${field} is required.`);
      }
    }
    if (nonEmptyString(candidate.profile) && !CANDIDATE_PROFILES.has(candidate.profile)) {
      addIssue(errors, "invalid_candidate_profile", `${path}.profile`, "Candidate profile is unsupported.");
    }
    if (nonEmptyString(candidate.billingKind) && !BILLING_KINDS.has(candidate.billingKind)) {
      addIssue(errors, "invalid_billing_kind", `${path}.billingKind`, "Candidate billingKind is unsupported.");
    }
    if (candidate.capabilities !== undefined) {
      if (
        !isRecord(candidate.capabilities) ||
        ["cues", "speakers", "confidence"].some(
          (field) => typeof candidate.capabilities[field] !== "boolean",
        )
      ) {
        addIssue(errors, "invalid_candidate_capabilities", `${path}.capabilities`, "Capabilities must contain boolean cues, speakers, and confidence fields.");
      }
    }
  }
  return ids;
}

function validateReferences(references, fixtureIds, errors) {
  const seen = new Set();
  for (const [index, reference] of references.entries()) {
    const path = `references.references[${index}]`;
    if (!isRecord(reference)) {
      addIssue(errors, "invalid_reference", path, "Reference must be an object.");
      continue;
    }
    if (!addUniqueId(seen, reference.fixtureId, `${path}.fixtureId`, errors)) continue;
    if (!fixtureIds.has(reference.fixtureId)) {
      addIssue(errors, "unknown_reference_fixture", `${path}.fixtureId`, "Reference fixtureId is not in the manifest.");
    }
    if (!nonEmptyString(reference.transcript)) {
      addIssue(errors, "missing_reference_transcript", `${path}.transcript`, "Reference transcript is required.");
    }
    if (!Array.isArray(reference.cues)) {
      addIssue(errors, "invalid_reference_cues", `${path}.cues`, "Reference cues must be an array.");
    } else {
      validateCues(reference.cues, `${path}.cues`, errors);
    }
    if (!Array.isArray(reference.entities)) {
      addIssue(errors, "invalid_reference_entities", `${path}.entities`, "Reference entities must be an array.");
    } else {
      validateEntities(reference.entities, `${path}.entities`, errors);
    }
  }
}

function validateRuns(runs, fixtures, fixtureIds, candidates, candidateIds, errors, blockers) {
  const runIds = new Set();
  const pairs = new Set();
  const candidateById = new Map(candidates.map((candidate) => [candidate?.id, candidate]));
  const fixtureById = new Map(fixtures.map((fixture) => [fixture?.id, fixture]));
  for (const [index, run] of runs.entries()) {
    const path = `runs.runs[${index}]`;
    if (!isRecord(run)) {
      addIssue(errors, "invalid_run", path, "Run must be an object.");
      continue;
    }
    addUniqueId(runIds, run.runId, `${path}.runId`, errors);
    if (!fixtureIds.has(run.fixtureId)) {
      addIssue(errors, "unknown_run_fixture", `${path}.fixtureId`, "Run fixtureId is not in the manifest.");
    }
    if (!candidateIds.has(run.candidateId)) {
      addIssue(errors, "unknown_run_candidate", `${path}.candidateId`, "Run candidateId is not configured.");
    }
    if (nonEmptyString(run.fixtureId) && nonEmptyString(run.candidateId)) {
      const pair = `${run.fixtureId}\u0000${run.candidateId}`;
      if (pairs.has(pair)) {
        addIssue(errors, "duplicate_run_pair", path, "Each fixture/candidate pair must have one logical run.");
      }
      pairs.add(pair);
    }
    if (!RUN_STATUSES.has(run.status)) {
      addIssue(errors, "invalid_run_status", `${path}.status`, "Run status is unsupported.");
    }
    if (run.status === "succeeded" && !nonEmptyString(run.transcript)) {
      addIssue(errors, "missing_run_transcript", `${path}.transcript`, "Successful runs require transcript text.");
    }
    if (run.status === "succeeded" && !Array.isArray(run.cues)) {
      addIssue(errors, "invalid_run_cues", `${path}.cues`, "Successful runs require a cues array.");
    } else if (Array.isArray(run.cues)) {
      validateCues(run.cues, `${path}.cues`, errors);
    }
    if (["failed", "timed_out", "skipped"].includes(run.status) && !safeCode(run.errorCode)) {
      addIssue(
        errors,
        "missing_failure_error_code",
        `${path}.errorCode`,
        "Failed, timed-out, and skipped runs require a safe snake_case errorCode.",
      );
    } else if (run.errorCode !== null && run.errorCode !== undefined && !safeCode(run.errorCode)) {
      addIssue(errors, "invalid_error_code", `${path}.errorCode`, "errorCode must be safe snake_case.");
    }
    for (const field of ["wallClockMs", "billableSeconds", "costUsd", "retryCount"]) {
      if (run[field] !== null && run[field] !== undefined && !(numberValue(run[field]) >= 0)) {
        addIssue(errors, `invalid_run_${field}`, `${path}.${field}`, `${field} must be non-negative or null.`);
      }
    }
    if (run.costBasis !== undefined && !COST_BASES.has(run.costBasis)) {
      addIssue(errors, "invalid_cost_basis", `${path}.costBasis`, "costBasis is unsupported.");
    }
    if (typeof run.fallbackUsed !== "boolean") {
      addIssue(errors, "invalid_fallback_flag", `${path}.fallbackUsed`, "fallbackUsed must be boolean.");
    }
    if (!Number.isInteger(run.retryCount) || run.retryCount < 0) {
      addIssue(errors, "invalid_retry_count", `${path}.retryCount`, "retryCount must be a non-negative integer.");
    }
    if (typeof run.providerReportedTruncated !== "boolean") {
      addIssue(errors, "invalid_truncation_flag", `${path}.providerReportedTruncated`, "providerReportedTruncated must be boolean.");
    }
    if (![true, false, null].includes(run.longFileWarningShown)) {
      addIssue(errors, "invalid_long_warning_flag", `${path}.longFileWarningShown`, "longFileWarningShown must be boolean or null.");
    }
    if (
      run.longFileWarningEvidenceHash !== null &&
      run.longFileWarningEvidenceHash !== undefined &&
      !/^[a-f0-9]{64}$/.test(run.longFileWarningEvidenceHash)
    ) {
      addIssue(
        errors,
        "invalid_long_warning_evidence_hash",
        `${path}.longFileWarningEvidenceHash`,
        "longFileWarningEvidenceHash must be a SHA-256 or null.",
      );
    }
    if (run.confidence !== undefined) validateConfidence(run.confidence, `${path}.confidence`, errors);
    if (run.hypothesisEntities !== undefined) {
      if (!Array.isArray(run.hypothesisEntities)) {
        addIssue(
          errors,
          "invalid_hypothesis_entities",
          `${path}.hypothesisEntities`,
          "hypothesisEntities must be an array of human-reviewed entity mentions.",
        );
      } else {
        validateHypothesisEntities(
          run.hypothesisEntities,
          `${path}.hypothesisEntities`,
          errors,
          run.transcript,
        );
      }
    }
    if (
      run.entityReviewConfirmed !== undefined &&
      typeof run.entityReviewConfirmed !== "boolean"
    ) {
      addIssue(
        errors,
        "invalid_entity_review_confirmation",
        `${path}.entityReviewConfirmed`,
        "entityReviewConfirmed must be boolean when supplied.",
      );
    }
    for (const field of ["peakMemoryMb", "batteryDeltaPercent", "installSizeMb"]) {
      if (run[field] !== null && run[field] !== undefined && !(numberValue(run[field]) >= 0)) {
        addIssue(errors, `invalid_run_${field}`, `${path}.${field}`, `${field} must be non-negative or null.`);
      }
    }

    validateRunEvidence({
      run,
      candidate: candidateById.get(run.candidateId),
      fixture: fixtureById.get(run.fixtureId),
      path,
      blockers,
    });
  }
}

function validateRunEvidence({ run, candidate, fixture, path, blockers }) {
  if (run.status === "skipped") return;
  if (!(numberValue(run.wallClockMs) > 0)) {
    addIssue(
      blockers,
      "missing_wall_clock_evidence",
      `${path}.wallClockMs`,
      `Run ${run.runId} needs positive end-to-end wall-clock timing.`,
    );
  }
  if (!(numberValue(run.billableSeconds) >= 0)) {
    addIssue(
      blockers,
      "missing_billable_seconds_evidence",
      `${path}.billableSeconds`,
      `Run ${run.runId} needs explicit billable seconds, including zero.`,
    );
  }
  if (!(numberValue(run.costUsd) >= 0)) {
    addIssue(
      blockers,
      "missing_cost_evidence",
      `${path}.costUsd`,
      `Run ${run.runId} needs explicit total attempt cost, including retries and failures.`,
    );
  }
  if (!COST_BASES.has(run.costBasis) || run.costBasis === "unknown") {
    addIssue(
      blockers,
      "unknown_cost_basis",
      `${path}.costBasis`,
      `Run ${run.runId} needs a measured, provider-reported, or invoice-rate cost basis.`,
    );
  }
  if (!isRecord(run.confidence)) {
    addIssue(
      blockers,
      "missing_confidence_evidence",
      `${path}.confidence`,
      `Run ${run.runId} needs explicit confidence availability and limitations.`,
    );
  }
  if (run.status === "succeeded") {
    if (!Array.isArray(run.hypothesisEntities)) {
      addIssue(
        blockers,
        "missing_hypothesis_entity_annotations",
        `${path}.hypothesisEntities`,
        `Run ${run.runId} needs human-reviewed hypothesis entity mentions, including an empty array.`,
      );
    }
    if (run.entityReviewConfirmed !== true) {
      addIssue(
        blockers,
        "entity_review_not_confirmed",
        `${path}.entityReviewConfirmed`,
        `Run ${run.runId} needs explicit human entity-review confirmation.`,
      );
    }
    if (candidate?.capabilities?.cues === true && run.cues?.length === 0) {
      addIssue(
        blockers,
        "missing_advertised_cue_evidence",
        `${path}.cues`,
        `Run ${run.runId} needs real cues because the candidate advertises cue support.`,
      );
    }
    if (
      candidate?.capabilities?.speakers === true &&
      fixture?.speakerCount > 1 &&
      new Set(
        (Array.isArray(run.cues) ? run.cues : [])
          .map((cue) => cue?.speakerLabel)
          .filter(nonEmptyString),
      ).size < 2
    ) {
      addIssue(
        blockers,
        "missing_advertised_speaker_evidence",
        `${path}.cues`,
        `Run ${run.runId} needs at least two output speaker labels for a multi-speaker fixture.`,
      );
    }
    if (candidate?.capabilities?.confidence === true && run.confidence?.available !== true) {
      addIssue(
        blockers,
        "missing_advertised_confidence_evidence",
        `${path}.confidence`,
        `Run ${run.runId} needs confidence output because the candidate advertises it.`,
      );
    }
  }
  if (["local-compute", "device-local"].includes(candidate?.billingKind)) {
    for (const [field, code, label] of [
      ["peakMemoryMb", "missing_peak_memory_evidence", "peak memory"],
      ["installSizeMb", "missing_install_size_evidence", "install/download size"],
    ]) {
      if (!(numberValue(run[field]) >= 0)) {
        addIssue(
          blockers,
          code,
          `${path}.${field}`,
          `Run ${run.runId} needs ${label} evidence for a local candidate.`,
        );
      }
    }
  }
  if (candidate?.billingKind === "device-local" && !(numberValue(run.batteryDeltaPercent) >= 0)) {
    addIssue(
      blockers,
      "missing_battery_evidence",
      `${path}.batteryDeltaPercent`,
      `Run ${run.runId} needs battery evidence for a device-local candidate.`,
    );
  }
}

function validateCues(cues, path, errors) {
  let priorStartMs = -1;
  for (const [index, cue] of cues.entries()) {
    const cuePath = `${path}[${index}]`;
    if (!isRecord(cue)) {
      addIssue(errors, "invalid_cue", cuePath, "Cue must be an object.");
      continue;
    }
    const startMs = numberValue(cue.startMs);
    const endMs = numberValue(cue.endMs);
    if (!(startMs >= 0) || !(endMs >= startMs)) {
      addIssue(errors, "invalid_cue_range", cuePath, "Cue start/end must be non-negative and end must not precede start.");
    }
    if (startMs < priorStartMs) {
      addIssue(errors, "unordered_cues", cuePath, "Cues must be ordered by startMs.");
    }
    priorStartMs = Number.isFinite(startMs) ? startMs : priorStartMs;
    if (!nonEmptyString(cue.text)) {
      addIssue(errors, "missing_cue_text", `${cuePath}.text`, "Cue text is required.");
    }
    if (cue.speakerLabel !== null && cue.speakerLabel !== undefined && !nonEmptyString(cue.speakerLabel)) {
      addIssue(errors, "invalid_speaker_label", `${cuePath}.speakerLabel`, "speakerLabel must be non-empty or null.");
    }
    if (
      cue.confidence !== null &&
      cue.confidence !== undefined &&
      !(numberValue(cue.confidence) >= 0 && numberValue(cue.confidence) <= 1)
    ) {
      addIssue(errors, "invalid_cue_confidence", `${cuePath}.confidence`, "Cue confidence must be between 0 and 1.");
    }
  }
}

function validateEntities(entities, path, errors) {
  const ids = new Set();
  for (const [index, entity] of entities.entries()) {
    const entityPath = `${path}[${index}]`;
    if (!isRecord(entity)) {
      addIssue(errors, "invalid_entity", entityPath, "Entity must be an object.");
      continue;
    }
    addUniqueId(ids, entity.id, `${entityPath}.id`, errors);
    if (!nonEmptyString(entity.kind)) {
      addIssue(errors, "missing_entity_kind", `${entityPath}.kind`, "Entity kind is required.");
    }
    if (!nonEmptyString(entity.text)) {
      addIssue(errors, "missing_entity_text", `${entityPath}.text`, "Entity text is required.");
    }
    if (!Array.isArray(entity.aliases) || entity.aliases.some((alias) => !nonEmptyString(alias))) {
      addIssue(errors, "invalid_entity_aliases", `${entityPath}.aliases`, "Entity aliases must be non-empty strings.");
    }
  }
}

function validateHypothesisEntities(entities, path, errors, transcript) {
  const normalizedTranscript = normalizedWords(transcript);
  for (const [index, entity] of entities.entries()) {
    const entityPath = `${path}[${index}]`;
    if (!isRecord(entity)) {
      addIssue(errors, "invalid_hypothesis_entity", entityPath, "Entity mention must be an object.");
      continue;
    }
    if (!nonEmptyString(entity.kind)) {
      addIssue(errors, "missing_hypothesis_entity_kind", `${entityPath}.kind`, "Entity mention kind is required.");
    }
    if (!nonEmptyString(entity.text)) {
      addIssue(errors, "missing_hypothesis_entity_text", `${entityPath}.text`, "Entity mention text is required.");
    } else {
      const normalizedText = normalizedWords(entity.text);
      if (
        normalizedText.length === 0 ||
        !containsSequence(normalizedTranscript, normalizedText)
      ) {
        addIssue(
          errors,
          "hypothesis_entity_not_in_transcript",
          `${entityPath}.text`,
          "Entity mention text must appear in the hypothesis transcript.",
        );
      }
    }
  }
}

function validateConfidence(confidence, path, errors) {
  if (!isRecord(confidence)) {
    addIssue(errors, "invalid_confidence", path, "confidence must be an object.");
    return;
  }
  if (typeof confidence.available !== "boolean") {
    addIssue(errors, "invalid_confidence_available", `${path}.available`, "confidence.available must be boolean.");
  }
  if (!["word", "utterance", "transcript", "none"].includes(confidence.scope)) {
    addIssue(errors, "invalid_confidence_scope", `${path}.scope`, "confidence.scope is unsupported.");
  }
  if (
    confidence.mean !== null &&
    confidence.mean !== undefined &&
    !(numberValue(confidence.mean) >= 0 && numberValue(confidence.mean) <= 1)
  ) {
    addIssue(errors, "invalid_confidence_mean", `${path}.mean`, "confidence.mean must be between 0 and 1 or null.");
  }
  if (!Array.isArray(confidence.limitations)) {
    addIssue(errors, "invalid_confidence_limitations", `${path}.limitations`, "confidence.limitations must be an array.");
  } else {
    if (confidence.limitations.length === 0) {
      addIssue(
        errors,
        "missing_confidence_limitation",
        `${path}.limitations`,
        "Every confidence observation needs at least one allowlisted limitation.",
      );
    }
    for (const [index, limitation] of confidence.limitations.entries()) {
      if (!CONFIDENCE_LIMITATIONS.has(limitation)) {
        addIssue(
          errors,
          "invalid_confidence_limitation",
          `${path}.limitations[${index}]`,
          "Use an allowlisted technical confidence limitation.",
        );
      }
    }
  }
  if (
    confidence.available === true &&
    !(numberValue(confidence.mean) >= 0 && numberValue(confidence.mean) <= 1)
  ) {
    addIssue(
      errors,
      "missing_available_confidence_mean",
      `${path}.mean`,
      "Available confidence needs a comparable mean value.",
    );
  }
  if (confidence.available === true && confidence.scope === "none") {
    addIssue(
      errors,
      "inconsistent_available_confidence",
      `${path}.scope`,
      "Available confidence needs a word, utterance, or transcript scope.",
    );
  }
  if (confidence.available === false) {
    if (confidence.scope !== "none" || confidence.mean !== null) {
      addIssue(
        errors,
        "inconsistent_unavailable_confidence",
        path,
        "Unavailable confidence must use scope none and mean null.",
      );
    }
    if (!confidence.limitations?.includes("not_returned") && !confidence.limitations?.includes("not_comparable")) {
      addIssue(
        errors,
        "missing_unavailable_confidence_limitation",
        `${path}.limitations`,
        "Unavailable confidence must say not_returned or not_comparable.",
      );
    }
  }
}

function validateDatasetCoverage(input, blockers) {
  const { fixtures, manifest, rules, longFixtureCount, over60MinuteFixtureCount } = input;
  const minimumFixtures = nonNegativeInteger(rules.minimumFixtures, 20);
  if (fixtures.length < minimumFixtures) {
    addIssue(blockers, "insufficient_fixture_count", "manifest.fixtures", `Need at least ${minimumFixtures} fixtures.`);
  }

  const minimumLongFixtures = nonNegativeInteger(rules.minimumLongFixtures, 3);
  if (longFixtureCount < minimumLongFixtures) {
    addIssue(blockers, "insufficient_long_fixtures", "manifest.fixtures", `Need at least ${minimumLongFixtures} long fixtures.`);
  }

  for (const condition of stringArray(rules.requiredConditions)) {
    if (!fixtures.some((fixture) => Array.isArray(fixture?.conditions) && fixture.conditions.includes(condition))) {
      addIssue(blockers, "missing_condition", "manifest.fixtures", `Missing required condition: ${condition}.`);
    }
  }
  for (const source of stringArray(rules.requiredSources)) {
    if (!fixtures.some((fixture) => fixture?.source === source)) {
      addIssue(blockers, "missing_source_coverage", "manifest.fixtures", `Missing required source: ${source}.`);
    }
  }
  if (rules.requireMobileM4a === true && !fixtures.some((fixture) => fixture?.source === "mobile" && fixture?.container === "m4a")) {
    addIssue(blockers, "missing_mobile_m4a", "manifest.fixtures", "Need at least one mobile .m4a fixture.");
  }
  if (rules.requireFixtureSha256 === true) {
    for (const fixture of fixtures) {
      if (typeof fixture?.sha256 !== "string" || !/^[a-f0-9]{64}$/.test(fixture.sha256)) {
        addIssue(
          blockers,
          "missing_fixture_sha256",
          "manifest.fixtures",
          `Fixture ${fixture?.id} needs the approved audio SHA-256.`,
        );
      }
    }
  }

  const shortMaximumMs = positiveNumber(rules.shortMaximumMs, 300_000);
  const mediumMaximumMs = positiveNumber(rules.mediumMaximumMs, 1_800_000);
  const presentBands = new Set(
    fixtures.map((fixture) => durationBand(numberValue(fixture?.durationMs), shortMaximumMs, mediumMaximumMs)),
  );
  for (const band of stringArray(rules.requiredDurationBands)) {
    if (!presentBands.has(band)) {
      addIssue(blockers, "missing_duration_band", "manifest.fixtures", `Missing required duration band: ${band}.`);
    }
  }

  if (
    rules.requireOver60MinuteWhenApproved === true &&
    manifest?.over60MinuteCaseApproved === true &&
    over60MinuteFixtureCount === 0
  ) {
    addIssue(blockers, "missing_approved_over60_fixture", "manifest.fixtures", "The approved over-60-minute case is missing.");
  }
}

function validateReferenceCoverage(fixtures, references, rules, blockers) {
  const referenceById = new Map(references.map((reference) => [reference?.fixtureId, reference]));
  const entityKinds = new Set(
    references.flatMap((reference) =>
      Array.isArray(reference?.entities) ? reference.entities.map((entity) => entity?.kind) : [],
    ),
  );
  for (const kind of stringArray(rules.requiredEntityKinds)) {
    if (!entityKinds.has(kind)) {
      addIssue(
        blockers,
        "missing_entity_kind_coverage",
        "references.references",
        `Missing required reference entity kind: ${kind}.`,
      );
    }
  }
  for (const fixture of fixtures) {
    const reference = referenceById.get(fixture?.id);
    if (nonEmptyString(fixture?.id) && !reference) {
      addIssue(blockers, "missing_reference", "references.references", `Missing reference for fixture ${fixture.id}.`);
      continue;
    }
    if (rules.requireReferenceCues === true && reference.cues.length === 0) {
      addIssue(
        blockers,
        "missing_reference_cues",
        "references.references",
        `Fixture ${fixture.id} needs human timed reference cues.`,
      );
    }
    if (
      rules.requireEntitiesForDomainFixtures === true &&
      fixture.conditions?.includes("domain-entities") &&
      reference.entities.length === 0
    ) {
      addIssue(
        blockers,
        "missing_reference_entities",
        "references.references",
        `Fixture ${fixture.id} needs human reference entities.`,
      );
    }
    if (
      rules.requireSpeakerLabelsForMultiSpeaker === true &&
      (fixture.speakerCount > 1 || fixture.conditions?.includes("multi-speaker"))
    ) {
      const labels = new Set(
        reference.cues
          .map((cue) => cue?.speakerLabel)
          .filter((label) => nonEmptyString(label)),
      );
      if (labels.size < 2) {
        addIssue(
          blockers,
          "missing_reference_speaker_labels",
          "references.references",
          `Fixture ${fixture.id} needs at least two human speaker labels.`,
        );
      }
    }
  }
}

function validateRunCoverage(fixtures, candidates, runs, blockers) {
  const pairs = new Set(runs.map((run) => `${run?.fixtureId}\u0000${run?.candidateId}`));
  if (candidates.length === 0) {
    addIssue(blockers, "no_candidates", "config.candidates", "At least one candidate is required.");
  }
  for (const run of runs) {
    if (run?.status === "skipped") {
      addIssue(
        blockers,
        "skipped_run",
        "runs.runs",
        `Run ${run?.runId} was skipped and does not satisfy measured coverage.`,
      );
    }
  }
  for (const fixture of fixtures) {
    for (const candidate of candidates) {
      if (!pairs.has(`${fixture?.id}\u0000${candidate?.id}`)) {
        addIssue(
          blockers,
          "missing_run",
          "runs.runs",
          `Missing run for fixture ${fixture?.id} and candidate ${candidate?.id}.`,
        );
      }
    }
  }
}

function validateLongFileWarningEvidence({ runs, fixtures, candidates, scoring, blockers }) {
  if (scoring.requireLongFileWarningEvidence !== true) return;
  const thresholdMs = positiveNumber(scoring.longFileWarningThresholdMs, 600_000);
  const fixtureById = new Map(fixtures.map((fixture) => [fixture?.id, fixture]));
  const candidateById = new Map(candidates.map((candidate) => [candidate?.id, candidate]));
  for (const run of runs) {
    if (run?.status === "skipped") continue;
    const fixture = fixtureById.get(run?.fixtureId);
    const candidate = candidateById.get(run?.candidateId);
    if (candidate?.profile !== "local-final-candidate" || !(fixture?.durationMs > thresholdMs)) {
      continue;
    }
    if (typeof run.longFileWarningShown !== "boolean") {
      addIssue(
        blockers,
        "missing_long_file_warning_observation",
        "runs.runs",
        `Run ${run?.runId} needs a long-file warning observation.`,
      );
    }
    if (
      typeof run.longFileWarningEvidenceHash !== "string" ||
      !/^[a-f0-9]{64}$/.test(run.longFileWarningEvidenceHash)
    ) {
      addIssue(
        blockers,
        "missing_long_file_warning_evidence",
        "runs.runs",
        `Run ${run?.runId} needs a screenshot/log SHA-256 for the long-file warning observation.`,
      );
    }
  }
}

function durationBand(durationMs, shortMaximumMs, mediumMaximumMs) {
  if (durationMs <= shortMaximumMs) return "short";
  if (durationMs <= mediumMaximumMs) return "medium";
  return "long";
}

function safeAudioRef(value) {
  if (!nonEmptyString(value) || value.includes("\0")) return false;
  if (value.startsWith("private://")) return !value.includes("..") && !value.includes("?") && !value.includes("#");
  return !value.startsWith("/") && !/^[A-Za-z]:[\\/]/.test(value) && !value.split(/[\\/]/).includes("..");
}

function addUniqueId(ids, value, path, errors) {
  if (!nonEmptyString(value)) {
    addIssue(errors, "missing_id", path, "A non-empty id is required.");
    return false;
  }
  if (ids.has(value)) {
    addIssue(errors, "duplicate_id", path, `Duplicate id: ${value}.`);
    return false;
  }
  ids.add(value);
  return true;
}

function addIssue(target, code, path, message) {
  target.push({ code, path, message });
}

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function nonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function safeCode(value) {
  return typeof value === "string" && /^[a-z0-9_]+$/.test(value);
}

function stringArray(value) {
  return Array.isArray(value) ? value.filter(nonEmptyString) : [];
}

function numberValue(value) {
  return typeof value === "number" && Number.isFinite(value) ? value : Number.NaN;
}

function positiveNumber(value, fallback) {
  const parsed = numberValue(value);
  return parsed > 0 ? parsed : fallback;
}

function nonNegativeInteger(value, fallback) {
  return Number.isInteger(value) && value >= 0 ? value : fallback;
}

function normalizedWords(value) {
  return typeof value === "string"
    ? value
        .normalize("NFKC")
        .toLocaleLowerCase("en-US")
        .match(/[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu) ?? []
    : [];
}

function containsSequence(words, sequence) {
  if (sequence.length === 0 || sequence.length > words.length) return false;
  for (let start = 0; start <= words.length - sequence.length; start += 1) {
    if (sequence.every((word, offset) => words[start + offset] === word)) return true;
  }
  return false;
}
