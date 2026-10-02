from pathlib import Path
import shutil
import html
root = Path(__file__).resolve().parents[1]
source = root / 'scratchpad/notes-canvas-study'
public = source / 'dist'
if public.exists():
    shutil.rmtree(public)
public.mkdir(exist_ok=True)
for item in source.iterdir():
    if item.name in {'public', 'dist', 'qa', '.openai', '.git', 'node_modules'}:
        continue
    target = public / item.name
    if item.is_dir():
        shutil.copytree(item, target, dirs_exist_ok=True)
    elif item.suffix in {'.html', '.js', '.css', '.json', '.md', '.txt'}:
        shutil.copy2(item, target)
lab = root / 'scratchpad/blocksuite-lab/dist'
if lab.is_dir():
    shutil.copytree(lab, public / 'blocksuite', dirs_exist_ok=True)
handoff = root / 'docs/notes-canvas-cloud-handoff.md'
shutil.copy2(handoff, public / 'cloud-handoff.md')
(public / 'cloud-handoff.html').write_text(
    '<!doctype html><html lang="en"><meta charset="utf-8">'
    '<meta name="viewport" content="width=device-width,initial-scale=1">'
    '<title>Walkthru cloud handoff</title><style>body{background:#16181c;color:#e6e8ed;'
    'font:16px/1.6 system-ui;margin:auto;padding:24px;max-width:900px}a{color:#ffad91}'
    'pre{font:inherit;white-space:pre-wrap;overflow-wrap:anywhere}</style>'
    '<a href="/">Open demo</a> · <a href="cloud-handoff.md">Plain Markdown</a>'
    '<pre>' + html.escape(handoff.read_text()) + '</pre></html>')
print('Prepared Notes Site assets.')
