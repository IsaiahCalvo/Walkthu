export function buildDecisionReport({ benchmarkReport, economicsReport, signoff }) {
  const blockers = [];
  if (
    benchmarkReport?.benchmarkId !== economicsReport?.benchmarkId ||
    benchmarkReport?.benchmarkId !== signoff?.benchmarkId
  ) {
    blockers.push(issue("benchmark_id_mismatch", "All report inputs must use the same benchmarkId."));
  }
  if (benchmarkReport?.acceptanceReady !== true) {
    blockers.push(issue("benchmark_evidence_incomplete", "Dataset, references, or run matrix is incomplete."));
  }
  for (const blocker of benchmarkReport?.blockers ?? []) {
    blockers.push(issue(`benchmark_${blocker.code}`, blocker.message));
  }
  for (const blocker of economicsReport?.blockers ?? []) {
    blockers.push(issue(`economics_${blocker.code}`, blocker.message));
  }
  if (!Array.isArray(economicsReport?.scenarios) || economicsReport.scenarios.length === 0) {
    blockers.push(issue("economics_scenarios_missing", "At least one complete economics scenario is required."));
  }
  if (signoff?.status !== "approved") {
    blockers.push(issue("human_signoff_pending", "Explicit human pricing/profile signoff is still pending."));
  } else {
    validateApprovedSignoff(signoff, benchmarkReport, economicsReport, blockers);
  }

  const approved = blockers.length === 0;
  return {
    schemaVersion: 1,
    benchmarkId: benchmarkReport?.benchmarkId ?? null,
    approved,
    blockers,
    markdown: renderMarkdown({ benchmarkReport, economicsReport, signoff, approved, blockers }),
  };
}

function validateApprovedSignoff(signoff, benchmarkReport, economicsReport, blockers) {
  if (!nonEmptyString(signoff.reviewer) || !isIsoDate(signoff.reviewedAt)) {
    blockers.push(issue("invalid_human_signoff", "Approved signoff needs reviewer and reviewedAt."));
  }
  const decisions = signoff.decisions ?? {};
  const candidateById = new Map(
    (benchmarkReport?.candidates ?? []).map((candidate) => [candidate.candidateId, candidate]),
  );
  const profileDecisions = [
    ["cloudStandardCandidateId", "cloud-standard-candidate"],
    ["cloudPremiumBestCandidateId", "cloud-premium-best-candidate"],
    ["localFinalCandidateId", "local-final-candidate"],
  ];
  const selectedCandidateIds = new Set();
  for (const [field, expectedProfile] of profileDecisions) {
    const value = decisions[field];
    const candidate = candidateById.get(value);
    if (!nonEmptyString(value) || (value !== "none" && !candidate)) {
      blockers.push(issue("invalid_profile_decision", `${field} must name a measured candidate or "none".`));
      continue;
    }
    if (value === "none") continue;
    selectedCandidateIds.add(value);
    if (candidate.profile !== expectedProfile) {
      blockers.push(issue("profile_candidate_mismatch", `${field} must select a ${expectedProfile} candidate.`));
    }
    if (!(candidate.successfulRunCount > 0)) {
      blockers.push(issue("selected_candidate_has_no_success", `${field} must select a candidate with a successful measured run.`));
    }
    if (!nonNegativeNumber(candidate.costPerAttemptedAudioHourUsd)) {
      blockers.push(issue("selected_candidate_cost_missing", `${field} must select a candidate with complete measured cost evidence.`));
    }
    if (
      (expectedProfile === "cloud-standard-candidate" || candidate.supportsCues === true) &&
      !unitRate(candidate.timestampWithinTargetRate)
    ) {
      blockers.push(issue("selected_candidate_timestamp_missing", `${field} needs measured real-cue timestamp evidence.`));
    }
    if (candidate.supportsSpeakers === true && !unitRate(candidate.speakerAccuracy)) {
      blockers.push(issue("selected_candidate_speaker_evidence_missing", `${field} needs measured multi-speaker evidence.`));
    }
  }
  if (
    !Array.isArray(decisions.fallbackOrder) ||
    decisions.fallbackOrder.length === 0 ||
    new Set(decisions.fallbackOrder).size !== decisions.fallbackOrder.length ||
    decisions.fallbackOrder.some((value) => !selectedCandidateIds.has(value))
  ) {
    blockers.push(issue("invalid_fallback_decision", "fallbackOrder must contain unique selected candidate ids."));
  }
  if (!Number.isFinite(decisions.freeCloudMinutesPerMonth) || decisions.freeCloudMinutesPerMonth < 0) {
    blockers.push(issue("invalid_free_entitlement", "Free cloud minutes must be an explicit non-negative number."));
  }
  if (
    !Array.isArray(decisions.proEntitlements) ||
    decisions.proEntitlements.length === 0 ||
    decisions.proEntitlements.some(
      (entitlement) =>
        !nonEmptyString(entitlement?.plan) ||
        !candidateById.has(entitlement?.candidateId) ||
        !selectedCandidateIds.has(entitlement?.candidateId) ||
        !candidateById.get(entitlement?.candidateId)?.profile?.startsWith("cloud-") ||
        !Number.isFinite(entitlement?.includedCloudHours) ||
        entitlement.includedCloudHours < 0 ||
        !Number.isFinite(entitlement?.maximumJobHours) ||
        entitlement.maximumJobHours <= 0,
    )
  ) {
    blockers.push(issue("missing_pro_entitlements", "Every Pro entitlement needs a selected measured candidate, included hours, and a maximum job length."));
  }
  for (const entitlement of Array.isArray(decisions.proEntitlements) ? decisions.proEntitlements : []) {
    const candidate = candidateById.get(entitlement?.candidateId);
    if (candidate && !candidate.profile?.startsWith("cloud-")) {
      blockers.push(issue("pro_entitlement_requires_cloud_candidate", `Pro includedCloudHours for ${entitlement?.plan ?? "unknown"} must use a selected cloud candidate.`));
    }
  }
  if (!nonEmptyString(decisions.enterprisePolicy)) {
    blockers.push(issue("missing_enterprise_policy", "Enterprise transcription policy must be explicit."));
  }
  if (
    !Array.isArray(decisions.featureFlags) ||
    decisions.featureFlags.length === 0 ||
    decisions.featureFlags.some((flag) => !nonEmptyString(flag))
  ) {
    blockers.push(issue("missing_feature_flags", "Feature-flag rollout decisions must be explicit."));
  }

  validateEconomicsLinkage({
    decisions,
    economicsReport,
    selectedCandidateIds,
    blockers,
  });
}

function validateEconomicsLinkage({ decisions, economicsReport, selectedCandidateIds, blockers }) {
  const scenarios = Array.isArray(economicsReport?.scenarios) ? economicsReport.scenarios : [];
  for (const candidateId of selectedCandidateIds) {
    if (!scenarios.some((scenario) => scenario.candidateId === candidateId && hasRequiredUtilization(scenario))) {
      blockers.push(issue("selected_candidate_economics_missing", `Selected candidate ${candidateId} needs a complete 25/50/75/100% economics scenario.`));
    }
  }

  const standardId = decisions.cloudStandardCandidateId;
  if (standardId === "none") {
    if (decisions.freeCloudMinutesPerMonth > 0) {
      blockers.push(issue("free_entitlement_without_candidate", "A positive Free cloud allowance needs a Cloud Standard candidate."));
    }
  } else {
    const expectedHours = decisions.freeCloudMinutesPerMonth / 60;
    const freeScenario = scenarios.find(
      (scenario) =>
        normalizedPlan(scenario.plan) === "free" &&
        scenario.candidateId === standardId &&
        scenario.monthlyPriceUsd === 0 &&
        approximatelyEqual(scenario.includedAudioHours, expectedHours) &&
        hasRequiredUtilization(scenario),
    );
    if (!freeScenario) {
      blockers.push(issue("missing_free_economics_scenario", "Free needs matching Cloud Standard candidate, allowance, and 25/50/75/100% economics."));
    }
  }

  for (const entitlement of Array.isArray(decisions.proEntitlements) ? decisions.proEntitlements : []) {
    const matchingScenario = scenarios.find(
      (scenario) =>
        normalizedPlan(scenario.plan) === normalizedPlan(entitlement?.plan) &&
        scenario.candidateId === entitlement?.candidateId &&
        approximatelyEqual(scenario.includedAudioHours, entitlement?.includedCloudHours) &&
        hasRequiredUtilization(scenario),
    );
    if (!matchingScenario) {
      blockers.push(issue("missing_pro_economics_scenario", `Pro entitlement ${entitlement?.plan ?? "unknown"} needs matching candidate, included hours, and 25/50/75/100% economics.`));
    }
  }
}

function hasRequiredUtilization(scenario) {
  const rates = new Set(
    (Array.isArray(scenario?.rows) ? scenario.rows : [])
      .map((row) => row?.utilizationRate)
      .filter((value) => typeof value === "number" && Number.isFinite(value))
      .map((value) => Number(value.toFixed(6))),
  );
  return [0.25, 0.5, 0.75, 1].every((rate) => rates.has(rate));
}

function normalizedPlan(value) {
  return nonEmptyString(value) ? value.trim().toLocaleLowerCase("en-US") : "";
}

function approximatelyEqual(left, right) {
  return Number.isFinite(left) && Number.isFinite(right) && Math.abs(left - right) < 1e-6;
}

function nonNegativeNumber(value) {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

function unitRate(value) {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 1;
}

function renderMarkdown({ benchmarkReport, economicsReport, signoff, approved, blockers }) {
  const lines = [
    "# Phase 0 STT Benchmark Decision Report",
    "",
    approved
      ? "Status: Approved production contract"
      : "Status: NOT APPROVED — pending human signoff",
    "",
    `Benchmark: ${cell(benchmarkReport?.benchmarkId)}`,
    `Generated: ${cell(benchmarkReport?.generatedAt)}`,
    "",
    "## Evidence coverage",
    "",
    `- Fixtures: ${numberCell(benchmarkReport?.coverage?.fixtureCount)}`,
    `- Logical runs: ${numberCell(benchmarkReport?.coverage?.runCount)} / ${numberCell(benchmarkReport?.coverage?.expectedRunCount)}`,
    `- Evidence acceptance gate: ${benchmarkReport?.acceptanceReady === true ? "passed" : "blocked"}`,
    "",
    "## Candidate results",
    "",
    "| Candidate | Provider | Model | Profile | Success | Failure rate | WER | Entity P/R/F1 | Entity error | Timestamp target | Speaker accuracy | Median RTF | Cost/audio hour |",
    "| --- | --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |",
  ];
  for (const candidate of benchmarkReport?.candidates ?? []) {
    lines.push(
      `| ${cell(candidate.candidateId)} | ${cell(candidate.provider)} | ${cell(candidate.model)} | ${cell(candidate.profile)} | ${numberCell(candidate.successfulRunCount)}/${numberCell(candidate.runCount)} | ${percentCell(candidate.failureRate)} | ${percentCell(candidate.weightedWer)} | ${percentCell(candidate.entityPrecision)} / ${percentCell(candidate.referenceEntityRecall)} / ${percentCell(candidate.entityF1)} | ${numberCell(candidate.entityErrorRate)} | ${percentCell(candidate.timestampWithinTargetRate)} | ${percentCell(candidate.speakerAccuracy)} | ${numberCell(candidate.medianRealTimeFactor)} | ${moneyCell(candidate.costPerAttemptedAudioHourUsd)} |`,
    );
  }

  lines.push(
    "",
    "## Failure and truncation evidence",
    "",
    "| Candidate | Failed | Timed out | Retries | Fallbacks | Empty output | Reported truncation | Suspected truncation | Long-warning misses |",
    "| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |",
  );
  for (const candidate of benchmarkReport?.candidates ?? []) {
    lines.push(
      `| ${cell(candidate.candidateId)} | ${numberCell(candidate.failedRunCount)} | ${numberCell(candidate.timedOutRunCount)} | ${numberCell(candidate.retryCount)} | ${numberCell(candidate.fallbackRunCount)} | ${numberCell(candidate.emptyOutputRunCount)} | ${numberCell(candidate.reportedTruncationRunCount)} | ${numberCell(candidate.suspectedTruncationRunCount)} | ${numberCell(candidate.longFileWarningMissCount)} |`,
    );
  }

  lines.push("", "## Economics", "");
  if ((economicsReport?.scenarios ?? []).length === 0) {
    lines.push("No complete economics scenarios supplied.");
  } else {
    for (const scenario of economicsReport.scenarios) {
      lines.push(
        `### ${cell(scenario.plan)} (${cell(scenario.id)})`,
        "",
        `Candidate: ${cell(scenario.candidateId)}; variable cost/audio hour: ${moneyCell(scenario.variableCostPerAudioHourUsd)} (${cell(scenario.candidateCostSource)})`,
        "",
        "| Utilization | Used hours | Revenue | Total cost | Gross profit | Gross margin |",
        "| ---: | ---: | ---: | ---: | ---: | ---: |",
      );
      for (const row of scenario.rows ?? []) {
        lines.push(
          `| ${percentCell(row.utilizationRate)} | ${numberCell(row.usedAudioHours)} | ${moneyCell(row.revenueUsd)} | ${moneyCell(row.totalCostUsd)} | ${moneyCell(row.grossProfitUsd)} | ${percentCell(row.grossMargin)} |`,
        );
      }
      lines.push("");
    }
  }

  lines.push("## Human decisions", "");
  if (approved) {
    const decisions = signoff.decisions;
    lines.push(
      `- Reviewer: ${cell(signoff.reviewer)} (${cell(signoff.reviewedAt)})`,
      `- Cloud Standard: ${cell(decisions.cloudStandardCandidateId)}`,
      `- Cloud Premium Best: ${cell(decisions.cloudPremiumBestCandidateId)}`,
      `- Local Final: ${cell(decisions.localFinalCandidateId)}`,
      `- Fallback order: ${(decisions.fallbackOrder ?? []).map(cell).join(" → ")}`,
      `- Free cloud allowance: ${numberCell(decisions.freeCloudMinutesPerMonth)} minutes/month`,
      `- Enterprise policy: ${cell(decisions.enterprisePolicy)}`,
    );
  } else {
    lines.push("Selections and entitlements remain non-contractual until a human approves the signoff artifact.");
  }

  if (blockers.length > 0) {
    lines.push("", "## Remaining blockers", "");
    for (const blocker of blockers) lines.push(`- ${cell(blocker.code)}: ${cell(blocker.message)}`);
  }
  return `${lines.join("\n")}\n`;
}

function issue(code, message) {
  return { code, message };
}

function cell(value) {
  if (value === null || value === undefined || value === "") return "—";
  return String(value).replaceAll("|", "\\|").replaceAll("\n", " ");
}

function numberCell(value) {
  return typeof value === "number" && Number.isFinite(value) ? String(value) : "—";
}

function percentCell(value) {
  return typeof value === "number" && Number.isFinite(value)
    ? `${Number((value * 100).toFixed(2))}%`
    : "—";
}

function moneyCell(value) {
  return typeof value === "number" && Number.isFinite(value) ? `$${value.toFixed(4)}` : "—";
}

function nonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function isIsoDate(value) {
  return nonEmptyString(value) && Number.isFinite(Date.parse(value));
}
