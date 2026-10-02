# Cloud verification and text-bar audit — October 2, 2026

## Scope and source

This is a Codex cloud audit, not a fresh Claude Opus review or a UI patch.
Initial GitHub branch HEAD was b934a88b103e3e03b00fa8886f7a20ccf60c88f5.
HEAD was fetched again before this report: 00570ed85ea510fb9bc33dd9074b9bef2467f0f7.
That intervening commit changes only cloud-transfer-status.json. No product source changed.
Root AGENTS.md, parallel-work-readiness.md, both cloud handoff/publishing docs,
full-audit-ledger.json and the latest Opus follow-up were read.

The existing public Site was opened using the Sites hosting workflow in a separate
managed checkout. Its index.html Git blob hash matches the private branch:
f01325b937091ead01208b41138082b88fd22e01.
GitHub remains the source of record; the Site repository is separate.

## Verified access and gaps

- Real cloud Linux executor: Node 24.19.0, npm 11.9.0, Python 3.12.14, Git 2.51.1.
  Node22 requested by the handoff is not established. The BlockSuite lab is not rebuilt.
- GitHub connector reads this private branch; repository permission query returns admin
  for IsaiahCalvo. Shell git ls-remote fails with no HTTPS username/credential.
  No local GitHub credentials or authentication files were copied.
- Existing Sites project appgprj_6ac02a39e5908191aa57bea71b2bb707 is active, public,
  and owned by the connected user. Its managed source checkout opens successfully.
- Supabase read-only project listing works and returns Survey (ACTIVE_HEALTHY).
  No Walkthru backend, keys or database writes are established.
- Gmail main profile and Outlook work profile reads succeed. These are connector
  reads, not app runtime email credentials.
- No Stripe connector is exposed in this session.
- Claude Code is absent from PATH; neither ANTHROPIC_API_KEY nor
  CLAUDE_CODE_OAUTH_TOKEN is present. Actual claude-opus-5-5 --effort medium
  and its fresh adversarial reviewers cannot run. No model substitution occurred.

## Portable QA result

QA source is recovered at the pinned GitHub commit; demo source is recovered from
the existing Site. npm ci for the portable QA package succeeds.
The local Python HTTP server starts on 127.0.0.1:8765.

Playwright 1.62.1 install --with-deps chromium fails at apt because setgroups,
setegid and seteuid are denied in this cloud container. A browser-only installation
also fails: the Chromium download is an invalid/truncated ZIP (End of central
directory record signature not found).

npm test stops before its first check: bundled chromium_headless_shell-1234
executable is missing. No fresh Linux pass count is claimed. The prior 34 passes
remain macOS transfer evidence. The cloud internal browser works independently;
it is not represented as a completed portable QA run.

## Fresh isolated cloud-browser checks

The existing public demo opens in the dedicated cloud internal browser.
No owner Chrome, CDP attachment, profiles, cookies or paid browser service are used.

1. Double-click desktop body text enters editing.
2. Native keyboard Control+Home, Shift+End selects the first body line.
3. Exactly one floating desktop formatting bar is visible for that selection.
4. Clicking Bold preserves the selected text and inserts a bold element.
5. Clicking Undo restores the original plain body text.
6. First-line placement still overlaps the preceding title glyphs:
   - selected text: "Check the entry door and record what needs work "
   - bar: x=326.859375, y=418.5625, width=228, height=42
   - title glyph range: x=286, y=401.671875, width=170.515625, height=25
   - intersection: 129.65625 px wide and 8.109375 px high
   - selection top=468.5625, so the bar still clears the selection by 8 px
7. A selection on the second body line has no title overlap in the sampled state.

These are scoped interaction/DOM measurements, not an all-tools review.
A coordinate drag attempt did not produce a stable text selection and is not
counted as a successful drag test.

## Next work

Keep canvas-polish.js placement as the first product fix once actual Opus access is
configured. Current placement only clamps to viewport bounds and usableTop;
it does not check nearby rendered text. Have Opus choose collision-free placement
above the selection, considering adjacent text and horizontal free space, then
review native Range restoration, Heading, history, viewport scroll and zoom.

Restore Node22 plus the bundled Chromium download and browser system dependencies,
then run the full setup and all 34 portable checks. Continue real drag/resize,
signed-world pan/zoom, each tool, eraser footprints and table actions.

No product code, app integration, backend persistence or Site audience change is made
by this audit. BlockSuite remains the separate existing lab.
