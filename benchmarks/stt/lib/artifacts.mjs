const FORBIDDEN_KEYS = new Set([
  "aliases",
  "audioref",
  "cues",
  "errormessage",
  "filepath",
  "hypothesisentities",
  "providerpayload",
  "rawpayload",
  "requestid",
  "storagepath",
  "text",
  "transcript",
]);

export function assertRedactedArtifact(value) {
  visit(value, "$", new Set());
  return value;
}

export function candidateSummaryCsv(report) {
  const columns = [
    "candidateId",
    "costCoverageRate",
    "billableCoverageRate",
    "provider",
    "model",
    "profile",
    "runCount",
    "successfulRunCount",
    "failureRate",
    "weightedWer",
    "referenceEntityRecall",
    "entityPrecision",
    "entityF1",
    "entityErrorRate",
    "entityTruePositiveCount",
    "entityFalsePositiveCount",
    "entityFalseNegativeCount",
    "entityReviewCoverageRate",
    "timestampWithinTargetRate",
    "medianTimestampStartErrorMs",
    "speakerAccuracy",
    "medianRealTimeFactor",
    "meanConfidence",
    "failedRunCount",
    "timedOutRunCount",
    "retryCount",
    "fallbackRunCount",
    "emptyOutputRunCount",
    "reportedTruncationRunCount",
    "suspectedTruncationRunCount",
    "longFileWarningMissCount",
    "totalBillableSeconds",
    "totalCostUsd",
    "costPerAttemptedAudioHourUsd",
    "medianPeakMemoryMb",
    "medianBatteryDeltaPercent",
    "medianInstallSizeMb",
  ];
  return rowsToCsv(columns, report?.candidates ?? []);
}

export function scoredRunsCsv(report) {
  const columns = [
    "runId",
    "fixtureId",
    "candidateId",
    "status",
    "durationMs",
    "wer",
    "entityRecall",
    "entityPrecision",
    "entityF1",
    "entityErrorRate",
    "entityTruePositiveCount",
    "entityFalsePositiveCount",
    "entityFalseNegativeCount",
    "medianStartErrorMs",
    "p95StartErrorMs",
    "timestampWithinTargetRate",
    "speakerAccuracy",
    "wallClockMs",
    "realTimeFactor",
    "billableSeconds",
    "costUsd",
    "costBasis",
    "costPerAudioHourUsd",
    "retryCount",
    "fallbackUsed",
    "errorCode",
    "characterCount",
    "wordCount",
    "emptyOutput",
    "truncation",
    "longFileWarningShown",
    "confidenceScope",
    "meanConfidence",
    "confidenceLimitations",
    "peakMemoryMb",
    "batteryDeltaPercent",
    "installSizeMb",
  ];
  const rows = (report?.runs ?? []).map((run) => ({
    runId: run.runId,
    fixtureId: run.fixtureId,
    candidateId: run.candidateId,
    status: run.status,
    durationMs: run.durationMs,
    wer: run.wer?.rate,
    entityRecall: run.entities?.recall,
    entityPrecision: run.entities?.precision,
    entityF1: run.entities?.f1,
    entityErrorRate: run.entities?.errorRate,
    entityTruePositiveCount: run.entities?.truePositiveCount,
    entityFalsePositiveCount: run.entities?.falsePositiveCount,
    entityFalseNegativeCount: run.entities?.falseNegativeCount,
    medianStartErrorMs: run.timing?.medianStartErrorMs,
    p95StartErrorMs: run.timing?.p95StartErrorMs,
    timestampWithinTargetRate: run.timing?.withinTargetRate,
    speakerAccuracy: run.speakers?.accuracy,
    wallClockMs: run.runtime?.wallClockMs,
    realTimeFactor: run.runtime?.realTimeFactor,
    billableSeconds: run.cost?.billableSeconds,
    costUsd: run.cost?.costUsd,
    costBasis: run.cost?.costBasis,
    costPerAudioHourUsd: run.cost?.costPerAudioHourUsd,
    retryCount: run.retryCount,
    fallbackUsed: run.fallbackUsed,
    errorCode: run.errorCode,
    characterCount: run.output?.characterCount,
    wordCount: run.output?.wordCount,
    emptyOutput: run.output?.empty,
    truncation: run.output?.truncation,
    longFileWarningShown: run.longFileWarningShown,
    confidenceScope: run.confidence?.scope,
    meanConfidence: run.confidence?.mean,
    confidenceLimitations: run.confidence?.limitations?.join(";"),
    peakMemoryMb: run.resources?.peakMemoryMb,
    batteryDeltaPercent: run.resources?.batteryDeltaPercent,
    installSizeMb: run.resources?.installSizeMb,
  }));
  return rowsToCsv(columns, rows);
}

export function economicsCsv(report) {
  const columns = [
    "scenarioId",
    "plan",
    "candidateId",
    "candidateCostSource",
    "variableCostPerAudioHourUsd",
    "utilizationRate",
    "usedAudioHours",
    "revenueUsd",
    "variableCostUsd",
    "totalCostUsd",
    "grossProfitUsd",
    "grossMargin",
  ];
  const rows = [];
  for (const scenario of report?.scenarios ?? []) {
    for (const row of scenario.rows ?? []) {
      rows.push({
        scenarioId: scenario.id,
        plan: scenario.plan,
        candidateId: scenario.candidateId,
        candidateCostSource: scenario.candidateCostSource,
        variableCostPerAudioHourUsd: scenario.variableCostPerAudioHourUsd,
        utilizationRate: row.utilizationRate,
        usedAudioHours: row.usedAudioHours,
        revenueUsd: row.revenueUsd,
        variableCostUsd: row.variableCostUsd,
        totalCostUsd: row.totalCostUsd,
        grossProfitUsd: row.grossProfitUsd,
        grossMargin: row.grossMargin,
      });
    }
  }
  return rowsToCsv(columns, rows);
}

function visit(value, path, seen) {
  if (value === null || value === undefined) return;
  if (typeof value === "string") {
    if (value.includes("private://")) {
      throw new Error(`Redacted artifact contains a private fixture reference at ${path}.`);
    }
    if (/^(?:\/[A-Za-z0-9._-]+){2,}/.test(value) || /^[A-Za-z]:\\/.test(value)) {
      throw new Error(`Redacted artifact contains an absolute filesystem path at ${path}.`);
    }
    if (/[?&](?:token|signature|x-amz-signature)=/i.test(value)) {
      throw new Error(`Redacted artifact contains a signed URL at ${path}.`);
    }
    return;
  }
  if (typeof value !== "object" || seen.has(value)) return;
  seen.add(value);
  if (Array.isArray(value)) {
    value.forEach((item, index) => visit(item, `${path}[${index}]`, seen));
    return;
  }
  for (const [key, child] of Object.entries(value)) {
    const normalized = key.toLocaleLowerCase("en-US");
    if (FORBIDDEN_KEYS.has(normalized)) {
      throw new Error(`Redacted artifact contains forbidden key ${key} at ${path}.`);
    }
    if (normalized === "entities" && Array.isArray(child)) {
      throw new Error(`Redacted artifact contains raw entity rows at ${path}.${key}.`);
    }
    visit(child, `${path}.${key}`, seen);
  }
}

function rowsToCsv(columns, rows) {
  const lines = [columns.join(",")];
  for (const row of rows) {
    lines.push(columns.map((column) => csvCell(row?.[column])).join(","));
  }
  return `${lines.join("\n")}\n`;
}

function csvCell(value) {
  if (value === null || value === undefined) return "";
  const rendered = typeof value === "object" ? JSON.stringify(value) : String(value);
  return /[",\r\n]/.test(rendered) ? `"${rendered.replaceAll('"', '""')}"` : rendered;
}
