// SPDX-License-Identifier: MIT
// Local aggregate-only replay of actual-viewer journals. No downloads or uploads.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { isDeepStrictEqual } = require('node:util');
const ts = require('typescript');
const root = path.resolve(__dirname, '../..');
const [input, output] = process.argv.slice(2);
if (!input || !output) throw new Error('Usage: node experiments/indoor-runtime/replay-session.cjs /local/session.json /external/result.json');
const target = path.resolve(output);
if (target === root || target.startsWith(root + path.sep)) throw new Error('Keep replay output outside Git');
const raw = fs.readFileSync(input);
if (raw.length > 16 * 1024 * 1024) throw new Error('Session exceeds bounded replay size');
const recorded = JSON.parse(raw);
if (recorded.format !== 'walkthu-indoor-session/v1' || !Array.isArray(recorded.events) || recorded.events.length > 30000 ||
    !recorded.snapshot || typeof recorded.sessionId !== 'string' || !recorded.counts) throw new Error('Invalid session journal');
const cache = new Map();
const sources = {};
function load(name) {
  const filename = path.join(root, 'packages/shared/src/indoor', name + '.ts');
  if (cache.has(filename)) return cache.get(filename).exports;
  const source = fs.readFileSync(filename, 'utf8');
  sources[name] = crypto.createHash('sha256').update(source).digest('hex');
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const loaded = { exports: {} }; cache.set(filename, loaded);
  new Function('module', 'exports', 'require', compiled)(loaded, loaded.exports, dependency => {
    if (!/^\.\/[a-z-]+$/.test(dependency)) throw new Error('Unexpected core dependency');
    return load(dependency.slice(2));
  });
  return loaded.exports;
}
const { IndoorTrackingEngine } = load('engine');
const experimental = new IndoorTrackingEngine(recorded.sessionId, { allowConditionalProviders: true,
  allowPredictedProviderPoses: true, allowReceiptTimedProviderPoses: true });
const strict = new IndoorTrackingEngine(recorded.sessionId);
let matchingDecisions = 0;
const reasons = {};
for (const record of recorded.events) {
  if (!record || typeof record !== 'object' || !record.event || !record.decision) throw new Error('Invalid retained event');
  const decision = experimental.accept(record.event);
  strict.accept(record.event);
  if (isDeepStrictEqual(decision, record.decision)) matchingDecisions++;
  reasons[decision.reason] = (reasons[decision.reason] ?? 0) + 1;
}
const actual = experimental.snapshot(recorded.snapshot.atSessionMs);
const strictSnapshot = strict.snapshot(recorded.snapshot.atSessionMs);
const complete = recorded.counts.droppedEvents === 0;
const equal = isDeepStrictEqual(actual, recorded.snapshot);
const result = { evidence: 'causal software replay; hardware/source acquisition and physical accuracy remain unqualified',
  input_sha256: crypto.createHash('sha256').update(raw).digest('hex'), source_sha256: sources,
  retained_events: recorded.events.length, original_dropped_events: recorded.counts.droppedEvents,
  complete_retained_history: complete, matching_decisions: matchingDecisions, decision_reasons: reasons,
  final_snapshot_equal: equal, differing_snapshot_fields: Object.keys(actual).filter(key => !isDeepStrictEqual(actual[key], recorded.snapshot[key])),
  strict_default_page_estimate_available: strictSnapshot.pageEstimate !== null,
  experimental_final_state: actual.state, strict_final_state: strictSnapshot.state,
  claim: complete ? 'exact replay comparable' : 'incomplete history cannot establish exact replay' };
fs.mkdirSync(path.dirname(target), { recursive: true });
fs.writeFileSync(target, JSON.stringify(result, null, 2) + '\n');
console.log(JSON.stringify({ retained_events: result.retained_events, complete, matching_decisions: matchingDecisions, final_snapshot_equal: equal }));
process.exitCode = Number(!complete || !equal || matchingDecisions !== recorded.events.length);
