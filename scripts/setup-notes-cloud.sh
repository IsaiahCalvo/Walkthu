#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
npm ci --prefix scratchpad/notes-canvas-study/qa
npm exec --prefix scratchpad/notes-canvas-study/qa -- playwright install --with-deps chromium
# BlockSuite remains a separate lab. Build it for the demo's /blocksuite/ link.
npm ci --prefix scratchpad/blocksuite-lab
npm run build --prefix scratchpad/blocksuite-lab
python3 scripts/prepare-notes-site.py
