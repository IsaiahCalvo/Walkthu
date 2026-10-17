# SPDX-License-Identifier: MIT
"""Entry syntax only. Does not import numerical/image source modules."""
import ast
import hashlib
import json
from pathlib import Path
import subprocess
import sys

H = Path(__file__).resolve().parents[1]
base = json.loads((H / 'plan.json').read_text())
checked = []
for path in [Path(base['producer_path']), H / 'runtime/owner.py', H / 'runtime/commands.py']:
    body = path.read_bytes()
    ast.parse(body, filename=str(path))
    checked.append({'path': str(path), 'sha256': hashlib.sha256(body).hexdigest()})
try:
    ast.parse('x = 1\n if x:\n  pass\n')
except IndentationError:
    pass
else:
    raise AssertionError('negative-indent-fixture')
for path in [H / 'driver.mjs', H / 'adapter.mjs', H / 'normalize.mjs']:
    subprocess.run([base['tools']['node']['path'], '--max-old-space-size=192', '--check', str(path)],
                   check=True, timeout=5, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
proof = {'schema': 'provided-streaming320-entry-syntax7/v1', 'assertions': 7, 'Python_AST': checked,
         'Node_syntax_checks': 3, 'negative_indent_rejected': True, 'numerical_modules_or_images_executed': False}
(Path(sys.argv[1]) / 'syntax-proof.json').write_text(json.dumps(proof, indent=2, sort_keys=True) + '\n')
print(json.dumps({'syntax_assertions': 7, 'numerical_modules_or_images_executed': False}), flush=True)
