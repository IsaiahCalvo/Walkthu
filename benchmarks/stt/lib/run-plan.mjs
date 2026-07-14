import { createHash } from "node:crypto";

export function buildRunPlan({ config, manifest, generatedAt }) {
  if (config?.benchmarkId !== manifest?.benchmarkId) {
    throw new Error("Run-plan inputs must use the same benchmarkId.");
  }
  const fixtures = Array.isArray(manifest?.fixtures) ? manifest.fixtures : [];
  const candidates = Array.isArray(config?.candidates) ? config.candidates : [];
  const entries = [];
  for (const fixture of fixtures) {
    for (const candidate of candidates) {
      entries.push({
        runId: stableRunId(config.benchmarkId, fixture.id, candidate.id),
        fixtureId: fixture.id,
        audioRef: fixture.audioRef,
        sha256: fixture.sha256 ?? null,
        durationMs: fixture.durationMs,
        candidateId: candidate.id,
        provider: candidate.provider,
        model: candidate.model,
        profile: candidate.profile,
        billingKind: candidate.billingKind,
        capabilities: candidate.capabilities ?? {},
        requiresSpendApproval: candidate.billingKind === "paid-cloud",
      });
    }
  }
  entries.sort((left, right) =>
    `${left.fixtureId}\u0000${left.candidateId}`.localeCompare(
      `${right.fixtureId}\u0000${right.candidateId}`,
    ),
  );
  const entryByPair = new Map(
    entries.map((entry) => [`${entry.fixtureId}\u0000${entry.candidateId}`, entry]),
  );
  const fixtureIds = [...new Set(entries.map((entry) => entry.fixtureId))].sort();
  const candidateIds = [...new Set(entries.map((entry) => entry.candidateId))].sort();
  const executionOrder = [];
  for (const [fixtureIndex, fixtureId] of fixtureIds.entries()) {
    for (let offset = 0; offset < candidateIds.length; offset += 1) {
      const candidateId = candidateIds[(fixtureIndex + offset) % candidateIds.length];
      const entry = entryByPair.get(`${fixtureId}\u0000${candidateId}`);
      if (entry) executionOrder.push(entry.runId);
    }
  }
  return {
    schemaVersion: 1,
    benchmarkId: config.benchmarkId,
    generatedAt: generatedAt ?? new Date().toISOString(),
    entries,
    executionOrder,
  };
}

function stableRunId(benchmarkId, fixtureId, candidateId) {
  const digest = createHash("sha256")
    .update(`${benchmarkId}\u0000${fixtureId}\u0000${candidateId}`)
    .digest("hex")
    .slice(0, 16);
  return `run-${digest}`;
}
