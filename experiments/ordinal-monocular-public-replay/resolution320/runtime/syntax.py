"""MIT. Entry syntax guard only; no imports of numerical/image modules."""
import ast
import hashlib
import json
import pathlib
import subprocess
import sys

H = pathlib.Path(__file__).resolve().parents[1]
NODE = '/workspace/scratch/walkthu-node22-tools/node-v22.23.3-linux-x64/bin/node'
checked = []
for path in [H / 'producer.py', H / 'runtime/owner.py', H / 'runtime/commands.py']:
    body = path.read_bytes()
    ast.parse(body, filename=str(path))
    checked.append({'path': str(path), 'sha256': hashlib.sha256(body).hexdigest()})
try:
    ast.parse('x = 1\n if x:\n  pass\n')
except IndentationError:
    negative = True
else:
    raise AssertionError('extra-indent-not-rejected')
for path in [H / 'frontend-driver.mjs', H / 'packet.mjs']:
    result = subprocess.run([NODE, '--check', str(path)], timeout=5, check=True,
                            stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
body = {'schema': 'ordinal-public320-entry-syntax6/v1', 'assertions': 6,
        'python_AST': checked, 'node_checks': 2, 'negative_indent_rejected': negative,
        'provided_images_or_numerical_modules_executed': False}
path = pathlib.Path(sys.argv[1]) / 'syntax-proof.json'
path.write_text(json.dumps(body, indent=2, sort_keys=True) + '\n')
print(json.dumps({'actual_syntax_checks': 6, 'numerical_modules_executed': False}), flush=True)
