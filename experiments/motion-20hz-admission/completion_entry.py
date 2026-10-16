"""Fixed completion argv and stricter32MiB/core0 limits before either child."""
import os
from pathlib import Path
import resource
import sys

HERE = Path(__file__).resolve().parent
PYTHON = '/workspace/scratch/rgbd-odometry-venv/bin/python'
COMMANDS = {
    'checks': [PYTHON, str(HERE/'completion_checks.py'), '-v'],
    'complete': [PYTHON, str(HERE/'completion.py')],
}
if len(sys.argv) != 2 or sys.argv[1] not in COMMANDS:
    raise ValueError('Exact fixed completion child mode required')
resource.setrlimit(resource.RLIMIT_FSIZE, (32*1024*1024, 32*1024*1024))
resource.setrlimit(resource.RLIMIT_CORE, (0, 0))
os.execv(PYTHON, COMMANDS[sys.argv[1]])
