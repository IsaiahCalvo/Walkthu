import assert from "node:assert/strict";
import test from "node:test";

import { buildDecisionReport } from "../lib/decision-report.mjs";

test("keeps pending human decisions visibly unapproved", () => {
  const result = buildDecisionReport({
    benchmarkReport: {
      schemaVersion: 1,
      benchmarkId: "synthetic-decision",
      generatedAt: "2026-07-14T00:00:00.000Z",
      acceptanceReady: true,
      blockers: [],
      coverage: { fixtureCount: 20, runCount: 40, expectedRunCount: 40 },
      candidates: [
        {
          candidateId: "candidate-a",
          provider: "provider-a",
          model: "model-a",
          profile: "cloud-standard-candidate",
          runCount: 20,
          successfulRunCount: 20,
          failureRate: 0,
          weightedWer: 0.1,
          referenceEntityRecall: 0.9,
          medianRealTimeFactor: 0.2,
          costPerAttemptedAudioHourUsd: 0.3,
        },
      ],
    },
    economicsReport: {
      schemaVersion: 1,
      benchmarkId: "synthetic-decision",
      blockers: [],
      scenarios: [],
    },
    signoff: {
      schemaVersion: 1,
      benchmarkId: "synthetic-decision",
      status: "pending",
      reviewer: null,
      reviewedAt: null,
      decisions: {
        cloudStandardCandidateId: null,
        cloudPremiumBestCandidateId: null,
        localFinalCandidateId: null,
        fallbackOrder: [],
        freeCloudMinutesPerMonth: null,
        proEntitlements: [],
        enterprisePolicy: null,
        featureFlags: [],
      },
    },
  });

  assert.equal(result.approved, false);
  assert.deepEqual(
    result.blockers.map((blocker) => blocker.code),
    ["economics_scenarios_missing", "human_signoff_pending"],
  );
  assert.match(result.markdown, /NOT APPROVED — pending human signoff/);
  assert.doesNotMatch(result.markdown, /Approved production contract/);
});

test("approves only a complete explicit human product contract", () => {
  const result = buildDecisionReport({
    benchmarkReport: {
      schemaVersion: 1,
      benchmarkId: "synthetic-approved",
      generatedAt: "2026-07-14T00:00:00.000Z",
      acceptanceReady: true,
      blockers: [],
      coverage: { fixtureCount: 20, runCount: 20, expectedRunCount: 20 },
      candidates: [
        {
          candidateId: "candidate-a",
          profile: "cloud-standard-candidate",
          supportsCues: true,
          supportsSpeakers: true,
          supportsConfidence: true,
          successfulRunCount: 20,
          costPerAttemptedAudioHourUsd: 0.3,
          timestampWithinTargetRate: 0.9,
          speakerAccuracy: 0.85,
        },
      ],
    },
    economicsReport: {
      schemaVersion: 1,
      benchmarkId: "synthetic-approved",
      blockers: [],
      scenarios: [
        {
          id: "free",
          plan: "Free",
          candidateId: "candidate-a",
          monthlyPriceUsd: 0,
          includedAudioHours: 0.5,
          rows: [0.25, 0.5, 0.75, 1].map((utilizationRate) => ({
            utilizationRate,
            grossMargin: null,
          })),
        },
        {
          id: "pro",
          plan: "Pro",
          candidateId: "candidate-a",
          monthlyPriceUsd: 20,
          includedAudioHours: 10,
          rows: [0.25, 0.5, 0.75, 1].map((utilizationRate) => ({
            utilizationRate,
            grossMargin: 0.8,
          })),
        },
      ],
    },
    signoff: {
      schemaVersion: 1,
      benchmarkId: "synthetic-approved",
      status: "approved",
      reviewer: "Product owner",
      reviewedAt: "2026-07-14T12:00:00.000Z",
      decisions: {
        cloudStandardCandidateId: "candidate-a",
        cloudPremiumBestCandidateId: "none",
        localFinalCandidateId: "none",
        fallbackOrder: ["candidate-a"],
        freeCloudMinutesPerMonth: 30,
        proEntitlements: [
          {
            plan: "Pro",
            candidateId: "candidate-a",
            includedCloudHours: 10,
            maximumJobHours: 2,
          },
        ],
        enterprisePolicy: "Contract profile",
        featureFlags: ["stt_cloud_standard"],
      },
    },
  });

  assert.equal(result.approved, true);
  assert.deepEqual(result.blockers, []);
  assert.match(result.markdown, /Approved production contract/);
});

test("rejects signoff when profile selections and plan economics do not match", () => {
  const result = buildDecisionReport({
    benchmarkReport: {
      schemaVersion: 1,
      benchmarkId: "synthetic-mismatch",
      generatedAt: "2026-07-14T00:00:00.000Z",
      acceptanceReady: true,
      blockers: [],
      coverage: { fixtureCount: 20, runCount: 40, expectedRunCount: 40 },
      candidates: [
        {
          candidateId: "candidate-standard",
          profile: "cloud-standard-candidate",
          successfulRunCount: 20,
          costPerAttemptedAudioHourUsd: 0.3,
        },
        {
          candidateId: "candidate-premium",
          profile: "cloud-premium-best-candidate",
          successfulRunCount: 20,
          costPerAttemptedAudioHourUsd: null,
        },
      ],
    },
    economicsReport: {
      schemaVersion: 1,
      benchmarkId: "synthetic-mismatch",
      blockers: [],
      scenarios: [
        {
          id: "unrelated",
          plan: "Pro",
          candidateId: "candidate-premium",
          includedAudioHours: 5,
          rows: [0.25, 0.5, 0.75, 1].map((utilizationRate) => ({ utilizationRate })),
        },
      ],
    },
    signoff: {
      schemaVersion: 1,
      benchmarkId: "synthetic-mismatch",
      status: "approved",
      reviewer: "Product owner",
      reviewedAt: "2026-07-14T12:00:00.000Z",
      decisions: {
        cloudStandardCandidateId: "candidate-premium",
        cloudPremiumBestCandidateId: "none",
        localFinalCandidateId: "none",
        fallbackOrder: ["candidate-premium"],
        freeCloudMinutesPerMonth: 30,
        proEntitlements: [
          {
            plan: "Pro",
            candidateId: "candidate-standard",
            includedCloudHours: 10,
            maximumJobHours: 2,
          },
        ],
        enterprisePolicy: "Contract profile",
        featureFlags: ["stt_cloud_standard"],
      },
    },
  });

  const codes = new Set(result.blockers.map((blocker) => blocker.code));
  assert.equal(result.approved, false);
  assert.equal(codes.has("profile_candidate_mismatch"), true);
  assert.equal(codes.has("selected_candidate_cost_missing"), true);
  assert.equal(codes.has("missing_free_economics_scenario"), true);
  assert.equal(codes.has("missing_pro_economics_scenario"), true);
});

test("rejects selected cloud candidates without structured evidence and local Pro hours", () => {
  const result = buildDecisionReport({
    benchmarkReport: {
      schemaVersion: 1,
      benchmarkId: "synthetic-structured",
      generatedAt: "2026-07-14T00:00:00.000Z",
      acceptanceReady: true,
      blockers: [],
      coverage: { fixtureCount: 20, runCount: 40, expectedRunCount: 40 },
      candidates: [
        {
          candidateId: "candidate-standard",
          profile: "cloud-standard-candidate",
          supportsCues: true,
          supportsSpeakers: true,
          supportsConfidence: true,
          successfulRunCount: 20,
          costPerAttemptedAudioHourUsd: 0.3,
          timestampWithinTargetRate: null,
          speakerAccuracy: null,
        },
        {
          candidateId: "candidate-local",
          profile: "local-final-candidate",
          supportsCues: true,
          supportsSpeakers: false,
          supportsConfidence: false,
          successfulRunCount: 20,
          costPerAttemptedAudioHourUsd: 0.1,
          timestampWithinTargetRate: 0.8,
          speakerAccuracy: null,
        },
      ],
    },
    economicsReport: {
      schemaVersion: 1,
      benchmarkId: "synthetic-structured",
      blockers: [],
      scenarios: [
        {
          id: "free",
          plan: "Free",
          candidateId: "candidate-standard",
          monthlyPriceUsd: 0,
          includedAudioHours: 0.5,
          rows: [0.25, 0.5, 0.75, 1].map((utilizationRate) => ({ utilizationRate })),
        },
        {
          id: "pro-local",
          plan: "Pro",
          candidateId: "candidate-local",
          monthlyPriceUsd: 20,
          includedAudioHours: 10,
          rows: [0.25, 0.5, 0.75, 1].map((utilizationRate) => ({ utilizationRate })),
        },
      ],
    },
    signoff: {
      schemaVersion: 1,
      benchmarkId: "synthetic-structured",
      status: "approved",
      reviewer: "Product owner",
      reviewedAt: "2026-07-14T12:00:00.000Z",
      decisions: {
        cloudStandardCandidateId: "candidate-standard",
        cloudPremiumBestCandidateId: "none",
        localFinalCandidateId: "candidate-local",
        fallbackOrder: ["candidate-standard", "candidate-local"],
        freeCloudMinutesPerMonth: 30,
        proEntitlements: [
          {
            plan: "Pro",
            candidateId: "candidate-local",
            includedCloudHours: 10,
            maximumJobHours: 2,
          },
        ],
        enterprisePolicy: "Contract profile",
        featureFlags: ["stt_cloud_standard"],
      },
    },
  });

  const codes = new Set(result.blockers.map((blocker) => blocker.code));
  assert.equal(result.approved, false);
  assert.equal(codes.has("selected_candidate_timestamp_missing"), true);
  assert.equal(codes.has("selected_candidate_speaker_evidence_missing"), true);
  assert.equal(codes.has("pro_entitlement_requires_cloud_candidate"), true);
});
