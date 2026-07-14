import assert from "node:assert/strict";
import test from "node:test";

import { calculateEconomics } from "../lib/economics.mjs";

test("calculates utilization and gross margin from measured candidate cost", () => {
  const benchmarkReport = {
    schemaVersion: 1,
    benchmarkId: "synthetic-economics",
    generatedAt: "2026-07-14T00:00:00.000Z",
    candidates: [
      {
        candidateId: "candidate-a",
        costPerAttemptedAudioHourUsd: 0.84,
      },
    ],
  };
  const scenarios = {
    schemaVersion: 1,
    benchmarkId: "synthetic-economics",
    scenarios: [
      {
        id: "pro-test",
        plan: "Pro test",
        candidateId: "candidate-a",
        monthlyPriceUsd: 100,
        includedAudioHours: 10,
        utilizationRates: [0.5, 1],
        fixedMonthlyCostUsd: 10,
        otherVariableCostPerUsedHourUsd: 0.16,
        providerCostPerAudioHourOverrideUsd: null,
      },
    ],
  };

  const result = calculateEconomics({ benchmarkReport, scenarios });

  assert.deepEqual(result.blockers, []);
  assert.deepEqual(result.scenarios[0], {
    candidateCostSource: "measured",
    candidateId: "candidate-a",
    id: "pro-test",
    includedAudioHours: 10,
    monthlyPriceUsd: 100,
    plan: "Pro test",
    rows: [
      {
        grossMargin: 0.85,
        grossProfitUsd: 85,
        revenueUsd: 100,
        totalCostUsd: 15,
        usedAudioHours: 5,
        utilizationRate: 0.5,
        variableCostUsd: 5,
      },
      {
        grossMargin: 0.8,
        grossProfitUsd: 80,
        revenueUsd: 100,
        totalCostUsd: 20,
        usedAudioHours: 10,
        utilizationRate: 1,
        variableCostUsd: 10,
      },
    ],
    variableCostPerAudioHourUsd: 1,
  });
});
