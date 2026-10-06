# Notes canvas runtime check — October 6, 2026

## Source and result

Read the requested six files in order through the GitHub connector. The latest
branch head before this report is cb1c93a37ad2278f71d4d5f21030f0022547c95c.
No branch reset, master merge, Site replacement, or product edits occurred.

The preloaded /workspace/Walkthu checkout remains branch work at e9ef89e; it is
not the requested branch. Shell git fetch origin codex/notes-canvas-cloud-handoff
fails with CONNECT tunnel 503. Selected current source and portable QA files were
recovered at the exact branch commit into /workspace/notes-cloud-check-2026-10-06.
That directory is an audit snapshot, not a complete checkout or Git clone.

## Fresh environment evidence

- Runtime reports connected/running, observations current, configuration revision 2.
  Its unrestricted HTTP policy state is unknown; this does not establish enforcement.
- The non-secret startup policy reports vpn_configured=true despite Isaiah's
  intentionally unset Tailscale setting. No executor configuration was changed.
- Inherited-proxy requests to github.com:443, registry.npmjs.org:443,
  cdn.playwright.dev:443 and git.chatgpt-team.site:443 return HTTP 503.
  Reading the bounded GitHub CONNECT response confirms the exact body:
  VPN is not configured.
- Node is 24.19.0, npm 11.9.0, Python 3.12.14. Requested Node22 is unavailable.
- bash scripts/setup-notes-cloud.sh fails at the first npm ci, with E503 fetching
  pngjs-7.0.0.tgz. A bounded rerun with fetch retries disabled gives the same failure.
  Browser installation, lab build and Site preparation are not reached.
- npm test --prefix scratchpad/notes-canvas-study/qa initially stops at missing
  Playwright. The runtime already contains the exact Playwright 1.62.1 and pngjs 7.0.0
  packages; linking those non-secret installed packages in the isolated snapshot
  allows the unmodified QA launcher to reach chromium.launch().
- chromium.launch() then fails because its bundled executable is absent:
  /home/agent/.cache/ms-playwright/chromium_headless_shell-1234/chrome-headless-shell-linux64/chrome-headless-shell.
  Zero portable browser checks execute.
- /usr/bin/chromium reports version 151, but is not the required bundled browser.
  A bounded standalone about:blank launch times out. It was not substituted into QA.
- No cloud internal browser tool is exposed. No owner browser, CDP, profiles,
  cookies, paid browser service or local authentication files were used.
- Claude Code is absent from PATH. Actual claude-opus-5-5 --effort medium and its
  own adversarial reviewers cannot run. No alternate model was represented as Opus.

## Checks and work still pending

HTML inline JavaScript, canvas-polish.js, ink-eraser.js and survey-vertex-tools.js
pass node --check. These are syntax checks, not visual or behavioral passes.

The saved mobile Snap move and toolbar layout are present in current source.
They remain browser-unverified. The first-line text toolbar overlap remains:
showTextFormat positions using selection and viewport bounds without measuring
adjacent text. Its zoom mutation path does not reposition the bar, and its bottom
fallback can overlap a tall selection. These source findings match the earlier
audit; they are not fresh live reproductions. Follow the requested order:
browser-test the saved toolbar/Snap changes, then implement and browser-test the
placement fix while preserving native Range, Heading and one-step Undo.

Select, Pan, Text/lists, Table, Shapes and Draw still need the requested actual
gesture checks and meaningful Opus review/fix/retest rounds. Historical 34 checks
are not fresh Linux results. Tiptap/ProseMirror reuse remains the app recommendation;
the BlockSuite lab remains separate and no app model integration was performed.

## Same Site

The branch hosting manifest retains appgprj_6ac02a39e5908191aa57bea71b2bb707
and static.directory=dist. Sites get_site confirms the same active, public,
owner-accessible Site and latest saved version 2:
https://walkthru-notes-canvas.isaiahcalvo123.chatgpt.site

Sites metadata access works independently of shell networking. Its managed Git
host still returns 503, and no executor hosting skill/scripts are installed.
Reading the referenced workflow script through the cloud skill resource fails.
No new version was saved or deployed, and the public page was not verified.
The saved toolbar/Snap source is still not live.

This report is saved through the authorized GitHub connector; shell fetch/push
and Site publishing remain blocked. The real prerequisite is repair of the
environment's proxy/runtime path, bundled browser availability and authenticated
Claude Code, not saving unchanged settings or enabling Tailscale for this static demo.
No Supabase/Stripe credentials are needed. No external messages were sent.
