#!/usr/bin/env node

import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";

import {
  assertRedactedArtifact,
  candidateSummaryCsv,
  economicsCsv,
  scoredRunsCsv,
} from "./lib/artifacts.mjs";
import { BenchmarkValidationError, scoreBenchmark } from "./lib/benchmark-report.mjs";
import { buildDecisionReport } from "./lib/decision-report.mjs";
import { calculateEconomics } from "./lib/economics.mjs";
import { buildPreflightReport } from "./lib/preflight.mjs";
import { buildRunPlan } from "./lib/run-plan.mjs";
import { validateBenchmarkInputs } from "./lib/validation.mjs";

const [command, ...rawArguments] = process.argv.slice(2);

try {
  if (!command || command === "help" || command === "--help" || command === "-h") {
    process.stdout.write(usage());
  } else {
    const options = parseOptions(rawArguments);
    if (command === "preflight") await preflightCommand(options);
    else if (command === "validate") await validateCommand(options);
    else if (command === "plan") await planCommand(options);
    else if (command === "score") await scoreCommand(options);
    else if (command === "economics") await economicsCommand(options);
    else if (command === "report") await reportCommand(options);
    else throw new Error(`Unknown command: ${command}.\n\n${usage()}`);
  }
} catch (error) {
  if (error instanceof BenchmarkValidationError) {
    process.stderr.write(`${JSON.stringify(error.validation, null, 2)}\n`);
  } else {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  }
  process.exitCode = 1;
}

async function validateCommand(options) {
  const config = await loadRequiredJson(options, "config");
  const manifest = await loadRequiredJson(options, "manifest");
  const references = await loadRequiredJson(options, "references");
  const runs = options.runs
    ? await loadJson(options.runs)
    : { schemaVersion: 1, benchmarkId: config.benchmarkId, runs: [] };
  const validation = validateBenchmarkInputs({ config, manifest, references, runs });
  process.stdout.write(`${JSON.stringify(validation, null, 2)}\n`);
  process.exitCode = validation.structurallyValid
    ? validation.acceptanceReady
      ? 0
      : 2
    : 1;
}

async function preflightCommand(options) {
  if (Object.keys(options).length > 0) throw new Error("preflight does not accept options.");
  process.stdout.write(`${JSON.stringify(await buildPreflightReport(), null, 2)}\n`);
}

async function planCommand(options) {
  const config = await loadRequiredJson(options, "config");
  const manifest = await loadRequiredJson(options, "manifest");
  const output = requiredOption(options, "out");
  const plan = buildRunPlan({
    config,
    manifest,
    generatedAt: options["generated-at"],
  });
  await writeJson(output, plan);
  process.stdout.write(`${JSON.stringify({ output: resolve(output), runCount: plan.entries.length }, null, 2)}\n`);
}

async function scoreCommand(options) {
  const [config, manifest, references, runs] = await Promise.all([
    loadRequiredJson(options, "config"),
    loadRequiredJson(options, "manifest"),
    loadRequiredJson(options, "references"),
    loadRequiredJson(options, "runs"),
  ]);
  const outputDirectory = requiredOption(options, "out-dir");
  const report = scoreBenchmark({
    config,
    manifest,
    references,
    runs,
    generatedAt: options["generated-at"],
  });
  assertRedactedArtifact(report);
  await mkdir(outputDirectory, { recursive: true });
  await Promise.all([
    writeJson(`${outputDirectory}/benchmark-results.redacted.json`, report),
    writeFile(`${outputDirectory}/candidate-summary.redacted.csv`, candidateSummaryCsv(report)),
    writeFile(`${outputDirectory}/run-results.redacted.csv`, scoredRunsCsv(report)),
    writeFile(`${outputDirectory}/methodology.md`, renderMethodology(report)),
  ]);
  process.stdout.write(
    `${JSON.stringify(
      {
        acceptanceReady: report.acceptanceReady,
        blockers: report.blockers,
        outputDirectory: resolve(outputDirectory),
      },
      null,
      2,
    )}\n`,
  );
  if (!report.acceptanceReady) process.exitCode = 2;
}

async function economicsCommand(options) {
  const [benchmarkReport, scenarios] = await Promise.all([
    loadRequiredJson(options, "report"),
    loadRequiredJson(options, "scenarios"),
  ]);
  const outputDirectory = requiredOption(options, "out-dir");
  const economicsReport = calculateEconomics({ benchmarkReport, scenarios });
  assertRedactedArtifact(economicsReport);
  await mkdir(outputDirectory, { recursive: true });
  await Promise.all([
    writeJson(`${outputDirectory}/economics.redacted.json`, economicsReport),
    writeFile(`${outputDirectory}/economics.redacted.csv`, economicsCsv(economicsReport)),
  ]);
  process.stdout.write(
    `${JSON.stringify(
      { blockers: economicsReport.blockers, outputDirectory: resolve(outputDirectory) },
      null,
      2,
    )}\n`,
  );
  if (economicsReport.blockers.length > 0) process.exitCode = 2;
}

async function reportCommand(options) {
  const [benchmarkReport, economicsReport, signoff] = await Promise.all([
    loadRequiredJson(options, "report"),
    loadRequiredJson(options, "economics"),
    loadRequiredJson(options, "signoff"),
  ]);
  const outputDirectory = requiredOption(options, "out-dir");
  const decisionReport = buildDecisionReport({ benchmarkReport, economicsReport, signoff });
  assertRedactedArtifact(decisionReport);
  await mkdir(outputDirectory, { recursive: true });
  await Promise.all([
    writeJson(`${outputDirectory}/decision-report.redacted.json`, {
      schemaVersion: decisionReport.schemaVersion,
      benchmarkId: decisionReport.benchmarkId,
      approved: decisionReport.approved,
      blockers: decisionReport.blockers,
    }),
    writeFile(`${outputDirectory}/decision-report.md`, decisionReport.markdown),
  ]);
  process.stdout.write(
    `${JSON.stringify(
      {
        approved: decisionReport.approved,
        blockers: decisionReport.blockers,
        outputDirectory: resolve(outputDirectory),
      },
      null,
      2,
    )}\n`,
  );
  if (!decisionReport.approved) process.exitCode = 2;
}

function parseOptions(arguments_) {
  const options = {};
  for (let index = 0; index < arguments_.length; index += 1) {
    const argument = arguments_[index];
    if (!argument.startsWith("--")) throw new Error(`Unexpected argument: ${argument}.`);
    const key = argument.slice(2);
    const value = arguments_[index + 1];
    if (!value || value.startsWith("--")) throw new Error(`Option --${key} needs a value.`);
    if (Object.hasOwn(options, key)) throw new Error(`Option --${key} was supplied more than once.`);
    options[key] = value;
    index += 1;
  }
  return options;
}

async function loadRequiredJson(options, name) {
  return loadJson(requiredOption(options, name));
}

async function loadJson(path) {
  try {
    return JSON.parse(await readFile(path, "utf8"));
  } catch (error) {
    throw new Error(`Could not read JSON ${path}: ${error instanceof Error ? error.message : String(error)}`);
  }
}

async function writeJson(path, value) {
  await mkdir(dirname(resolve(path)), { recursive: true });
  await writeFile(path, `${JSON.stringify(value, null, 2)}\n`);
}

function requiredOption(options, name) {
  const value = options[name];
  if (!value) throw new Error(`Missing required option --${name}.`);
  return value;
}

function renderMethodology(report) {
  const lines = [
    "# Phase 0 STT Benchmark Methodology",
    "",
    "Generated artifacts are redacted: fixture audio references, transcript text, cue text, entity text/aliases, request IDs, paths, and raw provider payloads are excluded.",
    "",
  ];
  for (const [name, description] of Object.entries(report.methodology ?? {})) {
    lines.push(`- ${name}: ${description}`);
  }
  lines.push(
    "",
    "Candidate quality aggregates include only successful runs. Failure and timeout rates include all attempted logical runs. Economics include measured cost from failed attempts and retries.",
    "",
    "Synthetic examples and templates are not benchmark evidence.",
    "",
  );
  return lines.join("\n");
}

function usage() {
  return `Phase 0 STT benchmark harness (no provider calls)\n\nCommands:\n  preflight\n  validate --config FILE --manifest FILE --references FILE [--runs FILE]\n  plan --config FILE --manifest FILE --out FILE [--generated-at ISO]\n  score --config FILE --manifest FILE --references FILE --runs FILE --out-dir DIR [--generated-at ISO]\n  economics --report FILE --scenarios FILE --out-dir DIR\n  report --report FILE --economics FILE --signoff FILE --out-dir DIR\n\nExit codes:\n  0  structurally valid and acceptance-ready/approved\n  1  malformed input or execution error\n  2  valid artifact written, but evidence/economics/signoff remains incomplete\n`;
}
