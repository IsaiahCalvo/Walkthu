"""MIT. No importing numeric code or reading image payloads."""
import ast
import hashlib
import json
from pathlib import Path
import subprocess
import sys
H=Path(__file__).resolve().parents[1]
plan=json.loads((H/'plan.json').read_text())
for p in [H/'producer.py',H/'runtime/commands.py',H/'runtime/owner.py',H/'runtime/observe.py']:
 ast.parse(p.read_bytes(),filename=str(p))
for p in [H/'adapter.mjs',H/'driver.mjs',H/'comparison.mjs',H/'compare-saved.mjs']:
 subprocess.run([plan['tools']['node']['path'],'--max-old-space-size=64','--check',str(p)],check=True)
print(json.dumps({'Python_AST':4,'Node_syntax_checks':4,'provided_data_or_numeric_module_executed':False}))
