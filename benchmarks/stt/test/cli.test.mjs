import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import test from "node:test";

const execFileAsync = promisify(execFile);
const cliPath = fileURLToPath(new URL("../cli.mjs", import.meta.url));

test("CLI produces redacted score/economics artifacts and refuses pending signoff", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "walkthrough-stt-cli-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const config = {
    schemaVersion: 1,
    benchmarkId: "synthetic-cli",
    datasetRules: {
      minimumFixtures: 1,
      minimumLongFixtures: 0,
      requiredConditions: [],
      requiredSources: [],
      requiredDurationBands: [],
    },
    scoring: {
      timestampTargetMs: 1_000,
      truncationCoverageFloor: 0.9,
      initialAlignmentBandWords: 64,
      maximumAlignmentBandWords: 4_096,
    },
    candidates: [
      {
        id: "candidate-a",
        provider: "provider-a",
        model: "model-a",
        profile: "cloud-standard-candidate",
        billingKind: "paid-cloud",
      },
    ],
  };
  const manifest = {
    schemaVersion: 1,
    benchmarkId: "synthetic-cli",
    over60MinuteCaseApproved: false,
    fixtures: [
      {
        id: "fixture-a",
        audioRef: "private://fixture-a.webm",
        source: "browser",
        container: "webm",
        durationMs: 60_000,
        language: "en-US",
        conditions: [],
        speakerCount: 1,
        consentConfirmed: true,
        redactionConfirmed: true,
      },
    ],
  };
  const references = {
    schemaVersion: 1,
    benchmarkId: "synthetic-cli",
    references: [
      {
        fixtureId: "fixture-a",
        transcript: "private reference phrase",
        cues: [],
        entities: [],
      },
    ],
  };
  const runs = {
    schemaVersion: 1,
    benchmarkId: "synthetic-cli",
    runs: [
      {
        runId: "run-a",
        candidateId: "candidate-a",
        fixtureId: "fixture-a",
        status: "succeeded",
        transcript: "private hypothesis phrase",
        cues: [],
        wallClockMs: 30_000,
        billableSeconds: 60,
        costUsd: 0.01,
        costBasis: "provider_reported",
        retryCount: 0,
        fallbackUsed: false,
        providerReportedTruncated: false,
        longFileWarningShown: null,
        confidence: {
          available: false,
          scope: "none",
          mean: null,
          limitations: ["not_returned"],
        },
        hypothesisEntities: [],
        entityReviewConfirmed: true,
      },
    ],
  };
  const scenarios = {
    schemaVersion: 1,
    benchmarkId: "synthetic-cli",
    scenarios: [
      {
        id: "pro-test",
        plan: "Pro test",
        candidateId: "candidate-a",
        monthlyPriceUsd: 10,
        includedAudioHours: 1,
        utilizationRates: [1],
        fixedMonthlyCostUsd: 1,
        otherVariableCostPerUsedHourUsd: 0,
        providerCostPerAudioHourOverrideUsd: null,
      },
    ],
  };
  const signoff = {
    schemaVersion: 1,
    benchmarkId: "synthetic-cli",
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
  };

  for (const [name, value] of Object.entries({ config, manifest, references, runs, scenarios, signoff })) {
    await writeFile(join(directory, `${name}.json`), `${JSON.stringify(value)}\n`);
  }
  const scoreDirectory = join(directory, "score");
  await runCli([
    "score",
    "--config",
    join(directory, "config.json"),
    "--manifest",
    join(directory, "manifest.json"),
    "--references",
    join(directory, "references.json"),
    "--runs",
    join(directory, "runs.json"),
    "--out-dir",
    scoreDirectory,
    "--generated-at",
    "2026-07-14T00:00:00.000Z",
  ]);
  const scoreJson = await readFile(join(scoreDirectory, "benchmark-results.redacted.json"), "utf8");
  assert.doesNotMatch(scoreJson, /private reference phrase|private hypothesis phrase|private:\/\//);

  const economicsDirectory = join(directory, "economics");
  await runCli([
    "economics",
    "--report",
    join(scoreDirectory, "benchmark-results.redacted.json"),
    "--scenarios",
    join(directory, "scenarios.json"),
    "--out-dir",
    economicsDirectory,
  ]);

  await assert.rejects(
    runCli([
      "report",
      "--report",
      join(scoreDirectory, "benchmark-results.redacted.json"),
      "--economics",
      join(economicsDirectory, "economics.redacted.json"),
      "--signoff",
      join(directory, "signoff.json"),
      "--out-dir",
      join(directory, "decision"),
    ]),
    (error) => error.code === 2,
  );
  const decision = await readFile(join(directory, "decision", "decision-report.md"), "utf8");
  assert.match(decision, /NOT APPROVED — pending human signoff/);
});

test("preflight reports credential presence without printing values", async () => {
  const secret = "must-never-appear-in-output";
  const { stdout, stderr } = await execFileAsync(process.execPath, [cliPath, "preflight"], {
    env: {
      PATH: process.env.PATH,
      DEEPGRAM_API_KEY: secret,
      WALKTHROUGH_WHISPER_MODEL: "/approved/private/model.bin",
    },
  });
  const report = JSON.parse(stdout);

  assert.equal(report.cloud.deepgramCredentialPresent, true);
  assert.equal(report.cloud.assemblyAiCredentialPresent, false);
  assert.equal(report.local.whisperModelConfigured, true);
  assert.doesNotMatch(`${stdout}${stderr}`, new RegExp(secret));
  assert.doesNotMatch(`${stdout}${stderr}`, /approved\/private\/model/);
});

async function runCli(arguments_) {
  return execFileAsync(process.execPath, [cliPath, ...arguments_], {
    env: { ...process.env, TZ: "UTC" },
  });
}
