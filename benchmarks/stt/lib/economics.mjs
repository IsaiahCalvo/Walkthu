export function calculateEconomics({ benchmarkReport, scenarios }) {
  if (benchmarkReport?.benchmarkId !== scenarios?.benchmarkId) {
    throw new Error("Economics scenarios must use the benchmark report benchmarkId.");
  }
  const blockers = [];
  const scenarioInputs = Array.isArray(scenarios?.scenarios) ? scenarios.scenarios : [];
  if (scenarioInputs.length === 0) {
    blockers.push({
      code: "no_economics_scenarios",
      path: "scenarios.scenarios",
      message: "At least one explicit plan/utilization scenario is required.",
    });
  }
  const candidateCosts = new Map(
    (Array.isArray(benchmarkReport?.candidates) ? benchmarkReport.candidates : []).map(
      (candidate) => [candidate.candidateId, nullableNonNegative(candidate.costPerAttemptedAudioHourUsd)],
    ),
  );
  const calculatedScenarios = scenarioInputs
    .map((scenario, index) => calculateScenario(scenario, index, candidateCosts, blockers))
    .sort((left, right) => left.id.localeCompare(right.id));

  return {
    schemaVersion: 1,
    benchmarkId: benchmarkReport.benchmarkId,
    benchmarkGeneratedAt: benchmarkReport.generatedAt ?? null,
    blockers,
    scenarios: calculatedScenarios,
  };
}

function calculateScenario(scenario, index, candidateCosts, blockers) {
  const path = `scenarios.scenarios[${index}]`;
  const id = nonEmptyString(scenario?.id) ? scenario.id : `invalid-scenario-${index}`;
  const override = nullableNonNegative(scenario?.providerCostPerAudioHourOverrideUsd);
  const measured = candidateCosts.get(scenario?.candidateId) ?? null;
  const providerCost = override ?? measured;
  const candidateCostSource = override !== null ? "override" : measured !== null ? "measured" : "missing";
  const monthlyPriceUsd = nullableNonNegative(scenario?.monthlyPriceUsd);
  const includedAudioHours = nullableNonNegative(scenario?.includedAudioHours);
  const fixedMonthlyCostUsd = nullableNonNegative(scenario?.fixedMonthlyCostUsd);
  const otherVariableCost = nullableNonNegative(scenario?.otherVariableCostPerUsedHourUsd);
  const utilizationRates = Array.isArray(scenario?.utilizationRates)
    ? scenario.utilizationRates.filter(
        (value) => typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 1,
      )
    : [];

  if (providerCost === null) {
    blockers.push({
      code: "missing_variable_cost",
      path: `${path}.candidateId`,
      message: `Scenario ${id} needs a measured candidate cost or explicit override.`,
    });
  }
  for (const [field, value] of [
    ["monthlyPriceUsd", monthlyPriceUsd],
    ["includedAudioHours", includedAudioHours],
    ["fixedMonthlyCostUsd", fixedMonthlyCostUsd],
    ["otherVariableCostPerUsedHourUsd", otherVariableCost],
  ]) {
    if (value === null) {
      blockers.push({
        code: "missing_economics_input",
        path: `${path}.${field}`,
        message: `Scenario ${id} requires ${field}.`,
      });
    }
  }
  if (utilizationRates.length === 0 || utilizationRates.length !== scenario?.utilizationRates?.length) {
    blockers.push({
      code: "invalid_utilization_rates",
      path: `${path}.utilizationRates`,
      message: `Scenario ${id} needs utilization rates between 0 and 1.`,
    });
  }

  const complete =
    providerCost !== null &&
    monthlyPriceUsd !== null &&
    includedAudioHours !== null &&
    fixedMonthlyCostUsd !== null &&
    otherVariableCost !== null &&
    utilizationRates.length > 0 &&
    utilizationRates.length === scenario?.utilizationRates?.length;
  const variableCostPerAudioHourUsd = complete
    ? roundMoney(providerCost + otherVariableCost)
    : null;
  const rows = complete
    ? [...new Set(utilizationRates)]
        .sort((left, right) => left - right)
        .map((utilizationRate) => {
          const usedAudioHours = includedAudioHours * utilizationRate;
          const variableCostUsd = usedAudioHours * variableCostPerAudioHourUsd;
          const totalCostUsd = fixedMonthlyCostUsd + variableCostUsd;
          const grossProfitUsd = monthlyPriceUsd - totalCostUsd;
          return {
            grossMargin:
              monthlyPriceUsd > 0 ? roundMetric(grossProfitUsd / monthlyPriceUsd) : null,
            grossProfitUsd: roundMoney(grossProfitUsd),
            revenueUsd: roundMoney(monthlyPriceUsd),
            totalCostUsd: roundMoney(totalCostUsd),
            usedAudioHours: roundMetric(usedAudioHours),
            utilizationRate,
            variableCostUsd: roundMoney(variableCostUsd),
          };
        })
    : [];

  return {
    candidateCostSource,
    candidateId: scenario?.candidateId ?? null,
    id,
    includedAudioHours,
    monthlyPriceUsd,
    plan: scenario?.plan ?? null,
    rows,
    variableCostPerAudioHourUsd,
  };
}

function nullableNonNegative(value) {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null;
}

function nonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function roundMoney(value) {
  return Number(value.toFixed(6));
}

function roundMetric(value) {
  return Number(value.toFixed(6));
}
