"""Six fixed child modes,32MiB/core0. Never includes a private path in argv."""
import os
from pathlib import Path
import resource
import sys

HERE=Path(__file__).resolve().parent
NODE='/opt/codex/runtimes/codex-primary-runtime/dependencies/node/bin/node'
PYTHON='/workspace/scratch/rgbd-odometry-venv/bin/python'
EXTERNAL=Path('/workspace/scratch/motion-private-cadence-external')
COMMANDS={
    'build':[NODE,str(HERE/'build.mjs')],
    'types':[NODE,'/workspace/scratch/indoor-runtime/node_modules/typescript/bin/tsc','-p',str(HERE/'tsconfig.audit.json')],
    'authored':[NODE,str(EXTERNAL/'private-audit.cjs'),'--authored',str(HERE/'results/private-authored.json')],
    'private':[NODE,str(EXTERNAL/'private-audit.cjs'),'--private','--output',str(HERE/'results/private-audit.json')],
    'prepare-prefix':[PYTHON,str(HERE/'public-prefix.py')],
    'compare-prefix':[NODE,str(EXTERNAL/'public-prefix.cjs'),'--output',str(HERE/'results/public-prefix-comparison.json')],
}
if len(sys.argv)!=2 or sys.argv[1]not in COMMANDS:raise ValueError('Exact child mode required')
resource.setrlimit(resource.RLIMIT_FSIZE,(32*1024*1024,32*1024*1024))
resource.setrlimit(resource.RLIMIT_CORE,(0,0))
os.execv(COMMANDS[sys.argv[1]][0],COMMANDS[sys.argv[1]])
