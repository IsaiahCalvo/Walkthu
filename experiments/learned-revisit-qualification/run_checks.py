"""Small ordinary check runner. No raw public signal/position replay or network."""
import hashlib
import json
import os
from pathlib import Path
import signal
import subprocess
import sys
import time


def main():
    started = time.monotonic()
    here = Path(__file__).resolve().parent
    output = here / 'results'
    output.mkdir(exist_ok=True)
    result = {'passed': False, 'cap_s': 20, 'commands': []}
    sources = list(here.glob('*.py')) + [here.parent/'magnetic-revisit/detector.py']
    sha = lambda p: hashlib.sha256(p.read_bytes()).hexdigest()
    result['source_before'] = {str(p.relative_to(here.parents[1])): sha(p) for p in sources}
    groups = []
    commands = [('controls', [sys.executable, '-B', '-m', 'unittest', 'discover', '-s', str(here), '-p', 'test_*.py', '-v']),
                ('cached-evidence', [sys.executable, '-B', str(here/'check_cached_evidence.py'), '--output', str(output/'cached-evidence.json')])]
    try:
        for name, argv in commands:
            wall = time.monotonic()
            with (output/(name+'.log')).open('wb') as stream:
                child = subprocess.Popen(argv, stdout=stream, stderr=subprocess.STDOUT, start_new_session=True,
                                         env={**os.environ, 'PYTHONDONTWRITEBYTECODE': '1'})
                groups.append(child.pid)
                timed_out = False
                try:
                    child.wait(timeout=max(.01, 19-(time.monotonic()-started)))
                except subprocess.TimeoutExpired:
                    timed_out = True
                finally:
                    try: os.killpg(child.pid, signal.SIGKILL)
                    except ProcessLookupError: pass
                    child.wait(timeout=1)
            result['commands'].append({'name': name, 'argv': argv, 'exit_code': child.returncode,
                'timed_out': timed_out, 'wall_s': time.monotonic()-wall, 'log_sha256': sha(output/(name+'.log'))})
            if child.returncode != 0 or timed_out:
                raise RuntimeError(name+' failed')
        # Persist only counts for the authored alias counterexample, never feature rows.
        sys.path.insert(0, str(here))
        from test_qualification import stream, replay, labels
        from qualification import score_closed_holdout
        _, provenance, samples = stream()
        run = replay(samples)
        authored = {'fixture': 'authored-identical-signatures-different-place-counterexample',
                    'generator': run.summary(), 'qualification': score_closed_holdout(run, labels(provenance))}
        (output/'authored-counterexample.json').write_text(json.dumps(authored, indent=2, allow_nan=False)+'\n')
        result['source_after'] = {str(p.relative_to(here.parents[1])): sha(p) for p in sources}
        result['source_unchanged'] = result['source_before'] == result['source_after']
        result['remaining_group_members'] = []
        for path in Path('/proc').glob('[0-9]*/stat'):
            try:
                text = path.read_text(); fields = text[text.rindex(')')+2:].split()
                if int(fields[2]) in groups: result['remaining_group_members'].append({'pid': int(path.parent.name), 'state': fields[0]})
            except (OSError, ValueError, IndexError): pass
        result['passed'] = result['source_unchanged'] and not result['remaining_group_members']
    except BaseException as error:
        result['error'] = str(error)
    result['wall_before_receipt_s'] = time.monotonic()-started
    result['passed'] = result['passed'] and result['wall_before_receipt_s'] < 20
    (output/'execution.json').write_text(json.dumps(result, indent=2, allow_nan=False)+'\n')
    print(json.dumps({'passed': result['passed'], 'post_receipt_wall_s': time.monotonic()-started,
                      'receipt_sha256': sha(output/'execution.json')}))
    return 0 if result['passed'] and time.monotonic()-started < 20 else 1


if __name__ == '__main__':
    raise SystemExit(main())
