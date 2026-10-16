"""Authored UNRUN bounded source controls; supervisor owns the inclusive10s limit."""
from pathlib import Path
import subprocess
import sys
HERE = Path(__file__).resolve().parent
for command in ([sys.executable, str(HERE / 'reaping.test.py')],
                ['node', '--test', str(HERE / 'worker-trace.test.cjs'), str(HERE / 'worker-lifecycle.test.cjs'), str(HERE / 'bridge.test.cjs')]):
    result = subprocess.run(command, check=False)
    if result.returncode:
        raise SystemExit(result.returncode)
