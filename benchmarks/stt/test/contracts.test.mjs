import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

import { validateBenchmarkInputs } from "../lib/validation.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

test("committed JSON schemas parse as draft 2020-12 contracts", async () => {
  const names = (await readdir(join(root, "schemas"))).filter((name) => name.endsWith(".json"));
  assert.equal(names.length, 7);
  for (const name of names) {
    const schema = await loadJson(join(root, "schemas", name));
    assert.equal(schema.$schema, "https://json-schema.org/draft/2020-12/schema");
    assert.match(schema.$id, /^https:\/\/walkthru\.tools\/schemas\//);
  }
});

test("Phase 0 config and empty private templates are structurally valid but blocked", async () => {
  const [config, manifest, references, runs] = await Promise.all([
    loadJson(join(root, "config", "phase0.json")),
    loadJson(join(root, "templates", "fixture-manifest.template.json")),
    loadJson(join(root, "templates", "reference-set.template.json")),
    loadJson(join(root, "templates", "run-bundle.template.json")),
  ]);

  const result = validateBenchmarkInputs({ config, manifest, references, runs });

  assert.equal(result.structurallyValid, true);
  assert.equal(result.acceptanceReady, false);
  assert.equal(result.coverage.fixtureCount, 0);
  assert.equal(result.blockers.some((blocker) => blocker.code === "insufficient_fixture_count"), true);
});

async function loadJson(path) {
  return JSON.parse(await readFile(path, "utf8"));
}
