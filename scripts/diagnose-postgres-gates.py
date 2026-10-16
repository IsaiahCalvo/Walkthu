#!/usr/bin/env python3
"""Observe two in-memory PGlite cases without changing their source or release gate.

A temporary sibling test preserves import.meta fixture paths. Its 45 s observation
budget is explicitly NOT the real 5 s gate; the process group has a 100 s ceiling.
Only phase names, duration/count metadata, and Vitest diagnostics are retained.
"""
from pathlib import Path
import argparse
import hashlib
import json
import os
import signal
import subprocess
import tempfile
import time

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / 'apps/web/src/lib/walkthrough-authorization-postgres.test.ts'
EXPECTED = '8143c93c730872619942b861e73ed1fb5229be0efb0b15acf4752c18f6118c6f'
CASES = ['is one transaction and refuses to precede the KAL-321 contract',
         'requires and consumes a server-minted upload scaffold proof']

def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()

def instrument(source):
    marker = 'import { afterEach, describe, expect, it } from "vitest";'
    if source.count(marker) != 1 or source.count('const database = new PGlite();') != 1:
        raise ValueError('Unexpected test source; review instrumentation before running')
    source = source.replace(marker, 'import { afterEach, describe, expect, it as __realIt } from "vitest";')
    source = source.replace('const database = new PGlite();', 'const database = await __newDatabase();')
    helper = r'''
import { writeFileSync as __writePhases } from "node:fs";
let __case = "", __ops: any[] = [], __cases: any[] = [];
function __save() { __writePhases(process.env.WALKTHU_PG_PHASES!, JSON.stringify(__cases)); }
function it(name: string, callback: () => Promise<void>, timeout?: number) {
  return __realIt(name, async () => {
    __case = name; __ops = []; const start = performance.now(); const cpu = process.cpuUsage();
    let completed = false;
    try { await callback(); completed = true; }
    finally { __cases.push({ name, completed, wallMs: performance.now()-start,
      processCpuUs: process.cpuUsage(cpu), originalGateMs: timeout ?? 5000,
      observationBudgetMs: 45000, operations: __ops }); __save(); }
  }, 45000);
}
async function __timed(phase: string, operation: string, callback: () => any) {
  const start = performance.now(); const cpu = process.cpuUsage(); let fulfilled = false;
  try { const result = await callback(); fulfilled = true; return result; }
  finally { __ops.push({ phase, operation, wallMs: performance.now()-start,
    processCpuUs: process.cpuUsage(cpu), fulfilled }); }
}
async function __newDatabase() {
  const database = await __timed('bootstrap', 'constructor', () => new PGlite());
  await __timed('bootstrap', 'wasm-ready', () => database.waitReady);
  for (const method of ['exec', 'query'] as const) {
    const original = database[method].bind(database);
    (database as any)[method] = (...args: any[]) => {
      const stack = new Error().stack ?? '';
      const phase = /\b(createDatabase|authorizedDatabase|deployedDatabase)\b/.test(stack) ? 'bootstrap' : 'assertion';
      const input = args[0];
      let operation: string = method;
      for (const [name, sql] of Object.entries({ baselineSql, authorizationBaselineSql, expandSql, contractSql, authorizationSql, performanceSql })) {
        if (input === sql) { operation = name; break; }
      }
      if (phase === 'bootstrap' && operation === method) {
        operation = input === seedSql() ? 'seedSql' : 'other-fixture-sql';
      }
      return __timed(phase, operation, () => original(...args));
    };
  }
  return database;
}
afterEach(() => { __save(); });
'''
    return source + '\n' + helper

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    if digest(SOURCE) != EXPECTED:
        raise ValueError('Source SHA changed; instrumentation must be reviewed')
    config = ROOT / 'apps/web/vitest.config.ts'
    before = {str(p.relative_to(ROOT)): digest(p) for p in (SOURCE, config)}
    result = {'kind': 'diagnostic-only-not-release-gate', 'source_sha256': before,
        'script_sha256': digest(Path(__file__)), 'real_gate_ms': 5000, 'diagnostic_case_budget_ms': 45000,
        'process_ceiling_s': 100, 'cases_selected': CASES,
        'cpu_max': Path('/sys/fs/cgroup/cpu.max').read_text().strip(),
        'memory_max': Path('/sys/fs/cgroup/memory.max').read_text().strip(),
        'loadavg_before': Path('/proc/loadavg').read_text().strip(), 'cpu_count': os.cpu_count(),
        'started_utc': time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime())}
    # Unique names prevent parallel diagnostics from overwriting a copied test.
    with tempfile.TemporaryDirectory(prefix='walkthu-pg-phases-') as temp:
        phase_file = Path(temp) / 'phases.json'
        temporary = SOURCE.with_name('walkthrough-authorization-postgres.diagnostic-' + str(os.getpid()) + '.test.ts')
        command = [str(ROOT / 'node_modules/.bin/vitest'), 'run', str(temporary.relative_to(ROOT/'apps/web')),
                   '--maxWorkers=1', '--reporter=verbose', '-t', '|'.join(CASES)]
        result['command'] = command; result['cwd'] = str(ROOT/'apps/web')
        start = time.monotonic()
        try:
            temporary.write_text(instrument(SOURCE.read_text()))
            env = dict(os.environ, WALKTHU_PG_PHASES=str(phase_file))
            process = subprocess.Popen(command, cwd=ROOT/'apps/web', env=env,
                stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, start_new_session=True)
            try:
                stdout, stderr = process.communicate(timeout=100); result['timed_out'] = False
            except subprocess.TimeoutExpired:
                os.killpg(process.pid, signal.SIGKILL)
                stdout, stderr = process.communicate(); result['timed_out'] = True
            result.update(exit_code=process.returncode, stdout=stdout, stderr=stderr,
                          cases=json.loads(phase_file.read_text()) if phase_file.exists() else [])
        finally:
            temporary.unlink(missing_ok=True)
        result['duration_s'] = time.monotonic()-start
    result['source_sha256_after'] = {str(p.relative_to(ROOT)): digest(p) for p in (SOURCE, config)}
    result['source_unchanged'] = result['source_sha256_after'] == before
    result['loadavg_after'] = Path('/proc/loadavg').read_text().strip()
    for case in result['cases']:
        totals = {}
        for op in case['operations']:
            key = op['phase'] + ':' + op['operation']
            totals[key] = totals.get(key, 0) + op['wallMs']
        case['phase_totals_ms'] = totals
        case['original_deadline_exceeded'] = case['wallMs'] > case['originalGateMs']
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(result, indent=2)+'\n')
    print(json.dumps({'path':str(args.output), 'sha256':digest(args.output),
        'duration_s':result['duration_s'], 'exit_code':result['exit_code'],
        'cases':[{k:v for k,v in c.items() if k not in ['operations']} for c in result['cases']]}))
    return 0 if result['source_unchanged'] and not result['timed_out'] else 1

if __name__ == '__main__':
    raise SystemExit(main())
