# Notes canvas cloud continuation audit — October 4, 2026

## Scope and pinned source

This is a Codex source audit and runtime-access verification, not a fresh Claude
review, a browser pass, or a product patch. The private branch
`codex/notes-canvas-cloud-handoff` was read at
`c4f4229629cf59399a3a3635a490afdefbd4b6e4`, and its HEAD was checked again before
saving this report. Root AGENTS.md, parallel-work-readiness.md, the cloud handoff,
Site publishing instructions, October 2 cloud audit, full-audit ledger, latest
Opus follow-up/response, and BlockSuite README/dependency audit were read.

No edits to index.html, canvas-polish.js, Survey components, the app, or the lab
were made. There were no parallel writers. The requested Opus/browser review is
blocked by the capabilities below.

## Verified cloud and connector access

- The actual cloud executor is Linux at /workspace. Observed versions:
  Node 24.19.0, npm 11.9.0, Python 3.12.14, Git 2.52.0.
  Requested Node22 is not established.
- The cloud runtime reports running/connected with current observations, but HTTP
  network-policy state and app runtime-variable readiness are unknown.
  The nonsecret executor policy snapshot is version 1, HTTP unrestricted,
  vpn_configured=true, and has no TCP grants. That flag does not prove VPN health.
- The GitHub connector reads the private repository and exact branch. Repository
  permissions report pull/push/admin=true. Saving this audit uses that connector.
- The preexisting /workspace/Walkthu checkout is on branch work at e9ef89e, not the
  requested branch. It was not edited or represented as the handoff checkout.
  git fetch origin codex/notes-canvas-cloud-handoff fails:
  CONNECT tunnel failed, response 503. Bounded GitHub and npm HTTPS probes also
  return proxy 503. No proxy bypass or credential copying was attempted.
- Sites get_site succeeds for appgprj_6ac02a39e5908191aa57bea71b2bb707. It is active,
  public, owner-accessible, and reports the same stable live URL:
  https://walkthru-notes-canvas.isaiahcalvo123.chatgpt.site .
  The GitHub hosting manifest confirms that ID and static directory dist.
  Sites read/write publishing tools are exposed; publication was not attempted.
- Supabase list_projects succeeds and returns Survey, ACTIVE_HEALTHY.
  This establishes connector access only, not a Walkthru backend, app sign-in,
  shell credentials, or transferred local authentication. No keys were fetched.
- Gmail main profile read and AgentMail inbox listing succeed.
  No external messages or email writes were made.
- No Stripe connector tools are exposed.
- Claude Code is absent from PATH. Actual
  claude-opus-5-5 --effort medium and its fresh adversarial reviewers cannot run.
  No alternate model was substituted and no local Claude authentication was read.

## Setup and execution evidence

Study HTML/JS/CSS and portable QA text source were recovered through the GitHub
connector at the pinned commit into /workspace/notes-cloud-audit. This is an
isolated audit snapshot, not a Git clone or complete repository; published
screenshots/assets and lab dependencies are not restored there.

- bash scripts/setup-notes-cloud.sh fails at its first npm ci:
  E503 Service Unavailable for
  https://registry.npmjs.org/pngjs/-/pngjs-7.0.0.tgz .
  Browser installation and BlockSuite build were therefore not reached.
- python3 -m http.server 8765 --bind 127.0.0.1 --directory
  scratchpad/notes-canvas-study starts; a loopback request to / returns HTTP 200.
- npm test --prefix scratchpad/notes-canvas-study/qa stops before any check:
  Cannot find module .../qa/node_modules/playwright.
- The runtime-provided Playwright can be imported separately, but the required
  unmodified chromium.launch() fails because its bundled headless executable is
  missing at /home/agent/.cache/ms-playwright/chromium_headless_shell-1234/
  chrome-headless-shell-linux64/chrome-headless-shell.
- No callable cloud internal browser is exposed in this session. No owner Chrome,
  CDP attach, profiles/cookies, visible helper, or paid browser service was used.
- node --check succeeds for canvas-polish.js, ink-eraser.js, and
  survey-vertex-tools.js. These are syntax checks only.
- Zero fresh Linux portable/browser checks completed. The 34 macOS transfer passes
  and October 2 isolated cloud-browser measurements remain historical evidence.
  The earlier audit's working internal browser is not available proof here.

## Text-formatting-bar source audit

The known first-body-line/title overlap is still present in the placement logic.
canvas-polish.js showTextFormat (lines 76–83 in the pinned source) uses the selected
Range bounding box, toolbar dimensions, horizontal viewport clamp, usableTop,
and canvas bottom. It has no test against adjacent rendered text rectangles.
The October 2 audit recorded an 8.109375px vertical intersection with title glyphs;
that is historical measurement, not a new live observation.

Two additional placement paths need focused live reproduction before patching:

1. Repositioning after zoom: setZoom updates data-zoom-level and world CSS zoom.
   The polish mutation observer updates cursor/outline, but does not call
   showTextFormat. Scroll/resize/selectionchange may incidentally reposition it;
   zoom with unchanged scroll positions may leave the fixed bar stale.
2. Bottom fallback: if there is no above-selection space, the below-selection
   candidate is clamped to view.bottom - bar.height - 4 without checking whether
   it still clears the selected range. A viewport-tall selection needs an
   explicit non-overlap strategy. This is source reasoning, not a confirmed
   browser regression.

For the first fix, use rendered text Range/client rectangles to evaluate nearby
content, preserve the selection, and prefer a free above-selection position with
horizontal adjustment when space permits. Moving upward by a fixed number of
pixels alone does not establish collision-free placement across layouts.

Required live validation: first and later body lines; wrapped/multiline text;
headings and lists; table text; 50/100/200% canvas zoom; both scroll directions;
viewport edges; native pointer text selection; exactly one visible body-level
bar; Bold/Italic/Underline/Strikethrough and Heading preserve the saved Range and
one-step Undo. Keep mobile formatting in the keyboard accessory. Preserve the
approved icon-only selection, 47px bars, and straight collapse motion.

## Tool audit coverage and foundation boundary

The checked-in portable suite covers real object drag/Undo/cancel, ink
drag/delete, selected text formatting, table row/column add/Undo, four shape
previews, cursor/eraser pixels, and pan/zoom. It does not provide complete coverage
for every polygon/polyline vertex workflow, table row/column/cell action, or
long-session erase-mask behavior. Do not promote its prior 34 passes to an
all-tools or physical-device claim.

Continue with serial bundled-browser runs and fresh requested Opus adversaries
once cloud setup works: every main group, all resize corners, signed-world drag
and pan both ways, text editing/native selection, Draw/erase footprints, table
scope actions, Survey picker geometry, and interrupted toolbar collapse.

BlockSuite remains the separate 0.22.4/Yjs lab with internal TestWorkspace and
browser-local persistence. It has no app integration or cloud sync. Node22,
supported model/document/blob adapters, persistence decisions, and app verification
remain prerequisites for that next phase. No Supabase/Stripe/email integration is
needed to unblock this static study.

## Required runtime repairs

Restore proxy access to GitHub/npm and required browser downloads; supply Node22;
install bundled Chromium with its Linux libraries; configure authenticated
Claude Code in this cloud environment without copying local auth. Then fetch the
current branch, run the full setup and portable checks, implement the placement
fix with actual Opus 5.5 medium review, and publish the same Site through the
documented separate managed checkout workflow.

This report changes documentation only. The existing Site is not redeployed and
master is not merged. Check Gmail alerts at least one minute after the audit
commit is saved; record the result in the chat.
