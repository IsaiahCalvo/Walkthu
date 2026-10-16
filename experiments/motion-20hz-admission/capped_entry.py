"""Fixed child argv and OS file cap; no user-supplied executable paths."""
import os
from pathlib import Path
import resource
import sys

HERE=Path(__file__).resolve().parent
PYTHON='/workspace/scratch/rgbd-odometry-venv/bin/python'
COMMANDS={
 'tests':[PYTHON,'-m','unittest','discover','-s',str(HERE),'-p','test_*.py','-v'],
 'controls':[PYTHON,str(HERE/'controls.py'),'--output',str(HERE/'results/controls.json')],
 'replay':[PYTHON,str(HERE/'public_replay.py'),'--cache','/workspace/scratch/harth-activity-data',
           '--external','/workspace/scratch/motion-20hz-admission-external']}
if len(sys.argv)!=2 or sys.argv[1]not in COMMANDS:
    raise ValueError('Exact frozen child mode required')
resource.setrlimit(resource.RLIMIT_FSIZE,(32*1024*1024,32*1024*1024))
resource.setrlimit(resource.RLIMIT_CORE,(0,0))
os.execv(PYTHON,COMMANDS[sys.argv[1]])
