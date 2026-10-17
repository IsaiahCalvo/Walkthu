"""Execute the SAME frozen v3 inner bytes using the v4 plan/entry pathname.

This is inside the independently watched job, never the outer deadline owner.
"""
import hashlib
import json
from pathlib import Path
import sys

here = Path(__file__).resolve().parent
if sys.argv.count('--expected-plan-sha256') != 1:
    raise SystemExit('one externally expected plan hash required')
expected = sys.argv[sys.argv.index('--expected-plan-sha256')+1]
body = (here/'actual-plan.json').read_bytes()
if hashlib.sha256(body).hexdigest() != expected:
    raise SystemExit('v4 inner plan differs')
plan = json.loads(body)
repo = here.parents[2]
relative = 'experiments/learned-revisit-ambiguity-support/execution-watchdog-v3/inner.py'
source = (repo/relative).read_bytes()
if hashlib.sha256(source).hexdigest() != plan['source_sha256'][relative]:
    raise SystemExit('frozen v3 inner source differs')
namespace = {'__name__': '__main__', '__file__': str(here/'inner.py')}
exec(compile(source, namespace['__file__'], 'exec'), namespace)
