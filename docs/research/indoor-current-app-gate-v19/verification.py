#!/usr/bin/env python3
"""Verify every input, checking time per input and expensive resources at <=0.5s checkpoints.
A single blocking read is observed immediately afterward; sampling is not a hard OS quota.
"""
import time

def verify_inputs(items, check_input, budget, observe, now=time.monotonic):
 budget();observe();last=now()
 for item in items:
  budget();check_input(item);budget()
  current=now()
  if current<last:raise RuntimeError('verification-clock-rollback')
  if current-last>=.5:
   observe();last=now()
 budget();observe()
