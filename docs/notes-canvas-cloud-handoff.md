# Walkthru Notes canvas: cloud handoff

Updated October 2, 2026. Start here. This is the current work, not a new redesign.

## Repository and starting point

- Canonical GitHub repo: `IsaiahCalvo/Walkthu` (private; the old `Walkthrough` remote redirects here).
- Branch: `codex/notes-canvas-cloud-handoff`. Check out this branch, not master.
- Current study: `scratchpad/notes-canvas-study/index.html`.
- Stable ChatGPT Site identity: `scratchpad/notes-canvas-study/.openai/hosting.json`. Reuse that project_id for every update. Do not create another Site or another here.now URL.
- The Site URL is recorded in `scratchpad/notes-canvas-study/cloud-transfer-status.json` after deployment. Site source has its own managed remote; GitHub remains the source of record. Sync edits from this branch to that same Site using its hosting skill.
- This branch includes all Notes/BlockSuite/Survey-picker source, audit reports, screenshots and new portable QA scripts. Dependencies, generated builds, local index caches, credentials and private Claude session logs are not source and are excluded. Nothing is merged into master.

## What Isaiah wants

Polish the actual interactions, not just screenshots. He has repeatedly found gaps after claims of completion. Use real press-drag-release paths and native text selection. Respect his design calls and keep changes narrow.

Main groups: **Select / Pan / Text / Table / Shapes / Draw**. Lists is inside Text. Lists choices are Bullet / Number / Checklist. No permanent Bold/Italic/Underline/Strikethrough in that row. On desktop, native selected text gets a floating Heading/Bold/Italic/Underline/Strikethrough bar above it. On phones these controls belong with the keyboard.

Every chosen tool colors its icon only. Labels remain neutral. No selected square boxes or tinted backgrounds. Keep spacing even. Labeled and compact subbars stay 47px tall. First show labels; selecting a tool fades labels, moves icons on a straight path to the left, and brings formatting in on the right with a divider. Avoid the old arc/jump during interrupted motion. Provide tooltips.

Survey is the reference, not an approximation. Its picker uses the actual copied CompactColorPicker components. Fill and Border are independent. Keep the rainbow picker trigger centered; compact presets and single selection ring; hue slider below the gradient without overlap. Draw has color and width presets; Shapes has compact picker/width/style controls. Eraser has Survey Partial/Whole and size, no colors. Shapes order is Rectangle / Circle / Polygon / Polyline / Line / Arrow. Support real vertex placement, solid/dashed/dotted/cloud outlines and Survey arrow endings. Snap uses the exact Takeoff SVG already in index.html. Pan reuses the Survey hand.

Select moves whole blocks and drawn strokes. Double click text to edit; first click selects. Remove the odd vertical top-left move notch. Corners resize; a plain floating More button opens item actions. No artificial left boundary: signed-world growth, drag/pan both ways. Pinch/ctrl-wheel zooms the canvas, not the web page. Space+drag and middle mouse pan. Tables need polished row/column/cell controls and editing, not generic sample-content insertions.

## Architecture and exact files

| File | Role |
| --- | --- |
| `scratchpad/notes-canvas-study/index.html` | Standalone HTML/CSS/JS: two responsive frames, main/tool bars, contenteditable notes/lists/tables, native-scroll infinite world, gestures, history, media, snap and zoom. Large file; serialize edits. Key functions: setGroup, renderPanelBar/renderDrawBar, renderChoiceBar, doAction, selectBlock, addPlacedBlock, convertList, editTable, beginMove/updateMove, beginResize, stopPointer, growCanvas, canvasSnapshot. |
| `canvas-polish.js` | Visible drawing/erase cursor, Select ink hit testing/drag/delete, full-object selection, double tap/edit, floating text range bar, More placement, visualViewport keyboard accessory support. `.annotation-cursor`, `.selection-format`, `.selected-object-menu` live on body, not inside a frame. |
| `ink-eraser.js` | Partial cuts via SVG masks and swept hit testing; whole-stroke erasing. Whole mode's data value is `entire`. Cuts do not split into new paths. Undo, erased-gap no-op and origin shifts matter. |
| `survey-vertex-tools.js` | Survey-style polygon/polyline vertex drafts, handles, Done/Cancel, Undo point. |
| `survey-shape-geometry.js`, `survey-cloud-fill.js` | Survey shape bounds, stroke/head/cloud geometry and fill rendering. |
| `survey-color-picker.js/css` | Built shared picker and styles. Do not replace with a similar custom picker. |
| `scratchpad/survey-picker-build/` | Actual copied Survey picker component sources and bridge; README explains rebuild. |
| `scratchpad/blocksuite-lab/` | Real BlockSuite/AFFiNE 0.22.4 + Yjs lab. Separate from the custom study and app. Document/edgeless, tables, negative coords, native draw/pinch/pan. Read README, dist/foundation.html, dependency-audit.json. Experimental localStorage/Yjs persistence and internal TestWorkspace, no cloud sync. |
| `apps/web`, `apps/mobile`, `packages/shared`, `supabase` | Actual Walkthru app. The canvas study is not integrated here. Read root AGENTS.md and framework docs before app changes. |

## Current fixes and evidence

- Visible pen/highlighter footprint + live path; Survey eraser ring scales with canvas zoom and hides on chrome.
- Live Rectangle/Circle/Line/Arrow preview uses the committed SVG geometry.
- Select picks ink, respects erased gaps, moves/deletes ink with history, and cancels active gestures on Escape/tool switch/lost capture/blur.
- Six equal main groups, no vertical move-notch; whole-object drag and plain More.
- Lists within Text; in-place conversion keeps rich HTML, depth and checked state. Tab/Shift+Tab/Backspace follow list semantics.
- Native desktop text Range saved for floating Bold/Heading; one Undo each; Meta+A supported.
- Fresh tables/lists blank. Table cell editing then Select reveals every corner. Trackpad deltas capped to prevent abrupt zoom.
- Source review: actual Claude Code `claude-opus-5-5`, medium, with three custom adversaries (gesturecritic/editorcritic/brushcritic). Independent live lead review and final live follow-up. Earlier full audits used four other adversaries. Read `full-audit.html`, current `tool-polish-*`, and `full-audit-ledger.json`; older reports describe older builds.
- Latest: 34 root checks passed across 320/375/390/740/1200 and erase pixels at 50/100/200; 2 public smoke checks passed. These are scoped checks, not perfect-device claims. The portable QA package passed all 34 checks during this transfer on macOS bundled headless Chromium; see cloud-transfer-checks.json. The harness now waits for ready Select state and settled zoom before eraser gestures. Re-run in the cloud; this is not fresh Linux proof.

## Remaining work and traps

1. Isaiah still wants continued polish and Opus 5.5 medium reviews with adversaries. Give Claude's design judgment weight; fix confirmed issues and re-review. Never substitute another model while calling it Opus.
2. Floating desktop text bar can overlap nearby text while open. Improve placement without hiding the selection or breaking saved Range/Heading/history.
3. Physical iPhone/Safari, native keyboard and Pencil are untested. The phone keyboard in the preview is a mock. visualViewport native accessory code exists but has not run on a real device.
4. Very narrow initial Shapes chooser can scroll; selected compact state fits one row. Draw presets hide only in very narrow content containers; all widths remain in dropdown.
5. No marquee/multi-select or ink resizing yet. Partial erase masks accumulate; long-session performance and WebKit memory at very low zoom remain risks.
6. Make the foundation decision explicit before app integration: keep approved Survey UI while using mature editor models/selection/history. Do not claim the separate BlockSuite lab is a production integration or add Stripe/Supabase to a static prototype unnecessarily.
7. QA traps: body-level helper selectors; use visible Table `.subbar` actions, not legacy hidden buttons; new cells need double click on the mock phone; initial placement for tables starts in empty canvas; real object coordinates can shift after focus/viewport reveal, so wait for settled bounds. macOS Home scrolls; caret start is Meta+ArrowLeft. Linux uses Home. Cursor overlay can change pixel colors: move pointer away before comparing erase pixels.

## Cloud environment

For this study: Linux, Node22 (the lab icons package declares Node <23), npm, Python3, Git, and bundled headless Chromium with browser system libs. No Supabase/Stripe/email secrets or runtime environment variables are needed for the static study. Allow npm registry, GitHub, Playwright browser downloads and Sites publishing endpoints. Connect GitHub for the private repo and Sites for updating the existing Site. Authenticated app connectors do not automatically configure shell env vars or grant this cloud task access; verify each available tool/read before claiming it works.

From repo root:

```sh
bash scripts/setup-notes-cloud.sh
python3 -m http.server 8765 --bind 127.0.0.1 --directory scratchpad/notes-canvas-study
# second terminal
npm test --prefix scratchpad/notes-canvas-study/qa
```

The setup installs only QA + BlockSuite lab dependencies, Chromium and builds the lab. `scripts/prepare-notes-site.py` copies the current demo/reports/assets and lab dist into the ignored `dist/` used by Sites. See `docs/notes-site-publishing.md`.

Full app, only when integration starts: `npm ci`, then `npm run verify` and `npm run verify:lint` as required. The transfer run of `npm run verify` also stopped at missing Vitest because root dependencies are absent. Minimum app variables from current source: NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY and NEXT_PUBLIC_APP_URL. Mobile uses EXPO_PUBLIC_SUPABASE_URL/EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY. Server admin work may need SUPABASE_SERVICE_ROLE_KEY. Billing only if that scope is requested: STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET, NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY and configured price IDs. Supply secrets through cloud settings, never GitHub, handoff or Site browser assets. Prefer a dev/test backend; do not run resets against production.

Claude Code must be present and its account/secret configured in the cloud for Opus reviews. Local sign-in does not transfer. Never copy local auth files. Invoke `--model claude-opus-5-5 --effort medium`; use fresh read-only adversaries, and keep browser runs serial. This handoff contains no Claude credential.

## Working rules

Read root AGENTS.md, docs/parallel-work-readiness.md and relevant installed Next docs before app work. For all QA use the cloud internal browser or Playwright's bundled headless `chromium.launch()` with no channel/executablePath. Never owner Chrome, Claude-in-Chrome, CDP attach, profiles/cookies, paid browser services, or remote control of Isaiah's laptop. No automatic external messages. Git commits/pushes require an email-alert check after at least one minute; if Gmail is unavailable, say so. Never merge master without explicit request.

First cloud turn: confirm repo/ref, current Site identity, actual executor/connector access; run portable QA; report fresh failures versus old findings; fix selected concrete UX issues; update the same Site and this GitHub branch.
