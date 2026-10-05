# Resume Notes canvas in a fresh cloud session

Updated October 5, 2026. This supplements `docs/notes-canvas-cloud-handoff.md`; read both.

## Start here

Use private GitHub repository `IsaiahCalvo/Walkthu`, branch `codex/notes-canvas-cloud-handoff`. Fetch the current branch HEAD before editing. The latest UI/research commit before this handoff is `8402dbf47a3aea01f777c71d54fe8851520de8bf`. This handoff itself adds a later documentation commit; do not reset the branch to the UI commit.

Keep the same public Site:
- Project ID: `appgprj_6ac02a39e5908191aa57bea71b2bb707`
- URL: https://walkthru-notes-canvas.isaiahcalvo123.chatgpt.site
- Source hosting config: `scratchpad/notes-canvas-study/.openai/hosting.json`
- Publishing instructions: `docs/notes-site-publishing.md`
- Public older handoff: https://walkthru-notes-canvas.isaiahcalvo123.chatgpt.site/cloud-handoff.html

Never create a replacement Site or here.now URL. Never merge master or send external messages without authorization.

Isaiah wants short, plain answers: state what you can do, what you actually verify, and the next action. Avoid repeated requests to change settings that he already saves. He intentionally leaves Tailscale unset; this static work does not require it.

## What is saved, and what is live

Commit 8402dbf saves these changes to the branch:
1. Removes the trailing Shapes overflow arrow and distributes toolbar choices across the available width.
2. Moves mobile Snap to the bottom right, opposite attachment at bottom left.
3. Centers the mobile zoom control and dropdown.
4. Adds `docs/notes-editor-reuse-research-2026-10-05.md`.

These changes have a passing JavaScript syntax check only. No browser checks complete in this cloud session. They are NOT published to the Site.

Sites reports the existing public version 2 deployment succeeded on October 2, 2026. The managed Site source commit for that version is `d383a9ae088ac34cc6cc3d78435a96adf62ed723`; it is a different repository from GitHub. No newer Site version is saved here. The latest code remains only on GitHub until a successful publish.

The earlier audit is `docs/notes-canvas-cloud-audit-2026-10-04.md`, saved by commit `8b60aeb26ec86900f1d9526a4f7b087974891ad7`.

## Why this session stops

There is a real Linux cloud executor. Its shell has Node 24.19.0, npm, Python 3.12 and Git. It cannot download packages, fetch GitHub through Git, or reach the managed Site Git remote.

Bounded HTTPS requests through the inherited proxy to registry.npmjs.org:443, github.com:443 and git.chatgpt-team.site:443 all return HTTP 503 with the exact body:

> VPN is not configured

The runtime status reports unrestricted networking enforced, running/connected, and current observations, through revision 105. The startup policy snapshot says `vpn_configured: true`. That flag does not prove VPN readiness. Isaiah's screenshot shows the settings page says “Your settings are saved. Try publishing again” and “Couldn't publish environment.” Saving the settings draft is not proof that a working replacement machine is available.

Do not claim that Tailscale is necessary or that Isaiah fails to save his settings. The running network path fails despite unrestricted access. Do not unset proxy variables, bypass the proxy, alter route/policy files, copy authentication files, or install Tailscale in the executor. This session has only a cloud-status tool, with no restart/configuration/publish control.

GitHub connector read/write works independently of the shell. That is how these source commits are saved. Sites metadata and credential tools also work, but the shell cannot push Site source. A connector sign-in does not automatically supply shell Git authentication.

## Verify the fresh machine first

Read the cloud runtime skill, current environment status and non-secret network policy. Make bounded requests through the inherited proxy to the actual GitHub, npm, browser download and Site publishing destinations. Confirm private branch read/write and shell clone/fetch independently. Stop claiming the machine works if those requests still fail; retain read-only audit work and report the exact failure.

Use Linux Node 22/npm/Python3/Git and bundled headless Chromium with its system libraries. Node 24 is outside the lab icon package's declared Node range.

From a complete checkout:
```sh
bash scripts/setup-notes-cloud.sh
python3 -m http.server 8765 --bind 127.0.0.1 --directory scratchpad/notes-canvas-study
# In a second terminal:
npm test --prefix scratchpad/notes-canvas-study/qa
```

The QA dependencies require Playwright 1.62.1 and pngjs 7.0.0. This session recovers those exact packages from cloud runtime installations, but bundled Chromium revision 1234 is missing. `chromium.launch()` fails before any test executes. The 34 passing portable checks are historical macOS evidence, not Linux evidence. Reinstall through the setup script on the fresh machine.

For browser work use the cloud internal browser or bundled Playwright headless `chromium.launch()` without channel/executablePath. Never use the owner's Google Chrome, Claude-in-Chrome, CDP attach, profiles, cookies, a visible helper browser or paid browser service.

## Claude and connectors

Actual Claude Code is absent in this session. Cloud authentication is not established. Use `--model claude-opus-5-5 --effort medium` and fresh adversarial reviewers only if actual Claude Code is available and authenticated in the new cloud environment. Never silently substitute another model or copy local auth files. If unavailable, state that gap.

Recheck available Supabase, Stripe and email connectors using read-only operations and report the actual results without exposing secrets. Three NEXT_PUBLIC app variables are marked ready here; that does not prove app backend access. Static demo work needs no Supabase, Stripe or email secrets.

Gmail Main is available here and earlier post-commit alert checks find no new alerts. Check again at least a minute after each new commit/push; report if email is unavailable in the new session. Never send email automatically.

## Continue the work

Read root `AGENTS.md`, `docs/parallel-work-readiness.md`, current audit reports and the original handoff traps. One owner edits the large `index.html`; parallel changes must use disjoint files.

First verify the saved toolbar/Snap changes with real browser interactions at narrow and wide widths. Then fix the known floating desktop text-formatting bar placement gap in `canvas-polish.js`. The bar can overlap surrounding text and must keep the saved native Range, heading actions and undo behavior.

Audit Select, Pan, Text, Table, Shapes and Draw using real press-drag-release, resizing, native text selection/editing, erase footprints, row/column/cell actions, and signed-world pan/zoom. Preserve Survey picker/eraser/shape geometry, icon-only selected states, compact 47px secondary bars and straight smooth collapse.

The research finds that the app already uses Tiptap 3/TableKit with resizing, lists, task lists, headings, merge/split and row/column commands. Reuse that existing Tiptap/ProseMirror model for app text and tables; improve the controls. Notesnook and other editors are interaction references, not licenses to copy arbitrary source. BlockNote core is MPL 2; XL is GPL 3/commercial. Read the saved research for sources and license limits.

The BlockSuite lab remains a separate real foundation experiment, not app integration or cloud persistence. Do not let two editor engines own the same document/history without an explicit adapter. Before app work, install root dependencies and run `npm run verify` and `npm run verify:lint` as required.

Save source on this GitHub branch. Publish the same existing Site through the installed Sites skill and the separate managed Site source checkout. The earlier session cannot locate the bundled `site-workflow.mjs`; resolve its actual skill resource/path on the new machine rather than inventing it. Never push the full private app into the public Site checkout. Verify the successful deployment and the public page before calling changes live.
