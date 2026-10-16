"""Run bounded indoor-lab checks without a phone or paid service.

Optional real inputs stay outside Git. Logs and derived outputs are written to
an external directory; successful mechanics checks do not establish accuracy.
"""
import argparse
import json
import os
from pathlib import Path
import subprocess
import sys
import time

ROOT = Path(__file__).resolve().parents[1]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', type=Path, default=Path('/tmp/walkthu-indoor-checks'))
    parser.add_argument('--ipin', type=Path, help='Existing public IPIN ZIP; no download by this runner')
    parser.add_argument('--phone', type=Path, help='Optional private stopped recording, read locally only')
    parser.add_argument('--oss-cache', type=Path, help='Enable pinned upstream execution; first use downloads MIT source')
    parser.add_argument('--oss-python', default=sys.executable, help='Python with the OSS requirements installed')
    parser.add_argument('--web', action='store_true', help='Also run page-link Vitest suites; requires monorepo dependencies')
    args = parser.parse_args()
    out = args.output.resolve()
    if out == ROOT or ROOT in out.parents:
        parser.error('Keep generated outputs outside the repository')
    for source in (args.ipin, args.phone):
        if source is not None and not source.is_file():
            parser.error('A requested local input file does not exist')
    out.mkdir(parents=True, exist_ok=True)
    py = sys.executable
    suites = [
        ('device-contract', ['node', '--test', 'experiments/device-api-contract/contract.test.cjs'], ROOT),
        ('replay-invariants', [py, '-m', 'unittest', 'discover', '-s', 'experiments/indoor-replay', '-v'], ROOT),
        ('fusion-invariants', [py, '-m', 'unittest', 'discover', '-s', 'experiments/fusion-evaluation', '-v'], ROOT),
        ('causal-orientation-join', [py, '-m', 'unittest', 'discover', '-s', 'experiments/oss-indoor-evaluation', '-p', 'test_*.py', '-v'], ROOT),
        ('magnetic-revisit-invariants', [py, '-m', 'unittest', 'discover', '-s', 'experiments/magnetic-revisit', '-v'], ROOT),
        ('carry-heading-invariants', [py, '-m', 'unittest', 'discover', '-s', 'experiments/carry-heading', '-v'], ROOT),
        ('activity-eligibility-invariants', [py, '-m', 'unittest', 'discover', '-s', 'experiments/activity-eligibility', '-v'], ROOT),
        ('axis-control-invariants', [py, '-m', 'unittest', 'discover', '-s', 'experiments/axis-controls', '-v'], ROOT),
        ('ipin-axis-adapter-invariants', [py, '-m', 'unittest', 'discover', '-s', 'experiments/ipin-axis-replay', '-v'], ROOT),
        ('carry-heading-fixtures', [py, 'experiments/carry-heading/run.py', '--output', str(out / 'carry-heading.json')], ROOT),
        ('axis-false-activity-controls', [py, 'experiments/axis-controls/runner.py', '--output', str(out / 'axis-controls.json')], ROOT),
        ('synthetic-replay', [py, 'experiments/indoor-replay/replay.py', '--synthetic-only', '--output', str(out / 'synthetic')], ROOT),
        ('fusion-ablations', [py, 'experiments/fusion-evaluation/run_experiments.py', '--output', str(out / 'fusion.json')], ROOT),
    ]
    if args.ipin:
        command = [py, 'experiments/indoor-replay/replay.py', '--ipin', str(args.ipin.resolve()), '--scoring-trial', '03', '--output', str(out / 'public-replay')]
        if args.phone:
            command += ['--iphone', str(args.phone.resolve())]
        suites.append(('real-public-replay', command, ROOT))
        suites.append(('magnetic-public-revisit', [py, 'experiments/magnetic-revisit/run_public.py', '--ipin', str(args.ipin.resolve()), '--output', str(out / 'magnetic-revisit.json')], ROOT))
        suites.append(('magnetic-native-clock-revisit', [py, 'experiments/magnetic-revisit/run_public.py', '--ipin', str(args.ipin.resolve()), '--feature-clock', 'native', '--output', str(out / 'magnetic-native-revisit.json')], ROOT))
        suites.append(('ipin-axis-public-replay', [py, 'experiments/ipin-axis-replay/run_public.py', '--ipin', str(args.ipin.resolve()), '--output', str(out / 'ipin-axis.json')], ROOT))
        suites.append(('fixed-frequency-axis-comparison', [py, 'experiments/ipin-axis-replay/compare_frequency.py', '--ipin', str(args.ipin.resolve()), '--output', str(out / 'frequency-axis.json')], ROOT))
        suites.append(('entrance-start-ablation', [py, 'experiments/magnetic-revisit/start_at_fix.py', '--ipin', str(args.ipin.resolve()), '--output', str(out / 'entrance-native.json')], ROOT))
    elif args.phone:
        # The CLI supports owner-only input without downloading the public log.
        suites.append(('private-capture-quality', [py, 'experiments/indoor-replay/replay.py', '--synthetic-only', '--iphone', str(args.phone.resolve()), '--output', str(out / 'phone')], ROOT))
    if args.oss_cache:
        cache = str(args.oss_cache.resolve())
        suites.append(('pinned-oss-probes', [args.oss_python, 'experiments/oss-indoor-evaluation/run.py', '--cache', cache, '--output', str(out / 'oss.json')], ROOT))
        if args.phone:
            suites.append(('real-phone-orientation', [args.oss_python, 'experiments/oss-indoor-evaluation/replay_orientation.py', str(args.phone.resolve()), '--cache', cache, '--output', str(out / 'orientation.json')], ROOT))
    if args.web:
        suites.append(('page-link-model-ui', ['npm', 'exec', '--', 'vitest', 'run', 'src/components/viewer/page-links', 'src/components/viewer/indoor-tracking', 'src/components/viewer/walkthrough-viewer.smoke.test.tsx', 'src/lib/indoor-page-links.test.ts', 'src/components/dev/indoor-page-links', 'src/components/viewer/viewer-toolbar-layout.test.tsx', 'src/components/viewer/viewer-toolbar-readonly.test.tsx'], ROOT / 'apps/web'))
    results = []
    for name, command, cwd in suites:
        started = time.monotonic()
        log = out / f'{name}.log'
        status, code = 'failed', None
        with log.open('w') as stream:
            try:
                process = subprocess.run(command, cwd=cwd, stdout=stream, stderr=subprocess.STDOUT,
                                         timeout=300, env={**os.environ, 'MPLBACKEND': 'Agg'})
                code = process.returncode
                status = 'passed' if code == 0 else 'failed'
            except (OSError, subprocess.TimeoutExpired) as error:
                stream.write(f'\n{type(error).__name__}: {error}\n')
        results.append({'suite': name, 'status': status, 'exit_code': code,
                        'elapsed_s': round(time.monotonic() - started, 3), 'log': str(log)})
        print(f'{name}: {status}', flush=True)
    summary = {'evidence_boundary': 'mechanics and disclosed replay diagnostics; no qualified indoor tracking accuracy',
               'real_public_input_requested': args.ipin is not None,
               'private_input_requested': args.phone is not None,
               'upstream_execution_requested': args.oss_cache is not None,
               'web_checks_requested': args.web, 'suites': results}
    (out / 'summary.json').write_text(json.dumps(summary, indent=2) + '\n')
    print(f'Results: {out / "summary.json"}')
    return int(any(result['status'] != 'passed' for result in results))


if __name__ == '__main__':
    raise SystemExit(main())
