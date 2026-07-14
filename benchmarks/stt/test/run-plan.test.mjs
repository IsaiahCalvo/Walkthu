import assert from "node:assert/strict";
import test from "node:test";

import { buildRunPlan } from "../lib/run-plan.mjs";

test("expands a stable provider-neutral fixture/candidate matrix without invoking providers", () => {
  const plan = buildRunPlan({
    config: {
      schemaVersion: 1,
      benchmarkId: "synthetic-plan",
      candidates: [
        {
          id: "local-a",
          provider: "local-provider",
          model: "local-model",
          profile: "local-final-candidate",
          billingKind: "local-compute",
        },
        {
          id: "cloud-a",
          provider: "cloud-provider",
          model: "cloud-model",
          profile: "cloud-standard-candidate",
          billingKind: "paid-cloud",
        },
      ],
    },
    manifest: {
      schemaVersion: 1,
      benchmarkId: "synthetic-plan",
      fixtures: [
        { id: "fixture-b", audioRef: "private://fixture-b.m4a", durationMs: 20_000 },
        { id: "fixture-a", audioRef: "private://fixture-a.webm", durationMs: 10_000 },
      ],
    },
    generatedAt: "2026-07-14T00:00:00.000Z",
  });

  assert.equal(plan.entries.length, 4);
  assert.deepEqual(
    plan.entries.map((entry) => [entry.fixtureId, entry.candidateId, entry.requiresSpendApproval]),
    [
      ["fixture-a", "cloud-a", true],
      ["fixture-a", "local-a", false],
      ["fixture-b", "cloud-a", true],
      ["fixture-b", "local-a", false],
    ],
  );
  assert.match(plan.entries[0].runId, /^run-[a-f0-9]{16}$/);
  assert.equal(plan.entries[0].audioRef, "private://fixture-a.webm");
  const entryByRunId = new Map(plan.entries.map((entry) => [entry.runId, entry]));
  assert.deepEqual(
    plan.executionOrder.map((runId) => {
      const entry = entryByRunId.get(runId);
      return [entry.fixtureId, entry.candidateId];
    }),
    [
      ["fixture-a", "cloud-a"],
      ["fixture-a", "local-a"],
      ["fixture-b", "local-a"],
      ["fixture-b", "cloud-a"],
    ],
  );
});
