---
phase: 01-foundations-spikes
plan: 04
type: execute
wave: 1
depends_on: []
files_modified:
  - .planning/phases/01-foundations-spikes/spike-results/conc-01-legacy-preview.png
  - .planning/phases/01-foundations-spikes/spike-results/conc-01-RESULTS.md
autonomous: false
requirements: [CONC-01]
must_haves:
  truths:
    - "The user has visually confirmed in Chrome that the existing /walkthroughs/[id] page renders the PDF preview correctly (or documented it as broken if it isn't)."
    - "A screenshot of the rendered preview exists at the documented path."
    - "No code under apps/web/ has been modified — CONC-01 is a visual-confirm-only task."
  artifacts:
    - path: ".planning/phases/01-foundations-spikes/spike-results/conc-01-legacy-preview.png"
      provides: "Visual proof that the legacy PDF preview rendered (or, if broken, evidence of the failure mode)"
      min_lines: 0
    - path: ".planning/phases/01-foundations-spikes/spike-results/conc-01-RESULTS.md"
      provides: "Pass/fail verdict + URL screenshotted + browser/version + any failure mode notes for Phase 2"
      contains: "Verdict:"
      min_lines: 10
  key_links:
    - from: ".planning/phases/01-foundations-spikes/spike-results/conc-01-RESULTS.md"
      to: ".planning/phases/01-foundations-spikes/spike-results/conc-01-legacy-preview.png"
      via: "RESULTS.md references the screenshot file"
      pattern: "conc-01-legacy-preview.png"
---

<objective>
CONC-01: Visually confirm in a real browser (Chrome) that the existing legacy `/walkthroughs/[id]` page still renders its PDF preview, then save a screenshot to the phase folder. Phase 2 deletes this page wholesale and replaces it with the new viewer — once that lands, the verification target is gone, so the screenshot must happen NOW.

Per D-15: this is a **two-minute task** — start dev server, sign in, click a walkthrough with a PDF asset, screenshot, save. No code changes. Per the CONTEXT.md DO NOT CHANGE list, `apps/web/src/app/walkthroughs/[id]/page.tsx` is OFF-LIMITS — Phase 1 verifies behavior; it does not fix bugs.

Purpose: success criterion #4 of Phase 1 ("user opens the existing legacy walkthrough detail page in a real browser and visually confirms the PDF preview renders").

Output:
- `.planning/phases/01-foundations-spikes/spike-results/conc-01-legacy-preview.png` (the screenshot)
- `.planning/phases/01-foundations-spikes/spike-results/conc-01-RESULTS.md` (pass/fail + notes)

This plan is **`autonomous: false`** because it requires a human in front of Chrome with the user's Supabase account to (a) sign in, (b) navigate to a walkthrough with a PDF, (c) take a screenshot. None of that has a CLI substitute.
</objective>

<execution_context>
@$HOME/.claude/get-shit-done/workflows/execute-plan.md
@$HOME/.claude/get-shit-done/templates/summary.md
</execution_context>

<context>
@.planning/PROJECT.md
@.planning/ROADMAP.md
@.planning/STATE.md
@.planning/phases/01-foundations-spikes/01-CONTEXT.md
@.planning/phases/01-foundations-spikes/01-RESEARCH.md
@.planning/phases/01-foundations-spikes/01-PATTERNS.md
@.planning/codebase/CONCERNS.md

<interfaces>
<!-- The legacy page that gets screenshotted. DO NOT MODIFY. -->

apps/web/src/app/walkthroughs/[id]/page.tsx (lines 264-281, AssetPreview component):
- Renders PDF via `<iframe src={`${signedUrl}#toolbar=1&navpanes=0&view=FitH`} />`
- Signed URL TTL was bumped to 24h in this session (per CONTEXT.md `<context>` line 124-125)
- Browser-native PDF viewer (Chrome's PDF.js fork) handles the iframe automatically — no react-pdf in this legacy path

This page is on the CONTEXT.md `## DO NOT CHANGE` list — Plan 04 is read-only.
</interfaces>
</context>

<tasks>

<task type="auto">
  <name>Task 1: Create the spike-results directory + start the web dev server</name>
  <files>.planning/phases/01-foundations-spikes/spike-results/</files>
  <read_first>
    - apps/web/package.json (to confirm `dev` script exists; npm run dev:web is exposed at root)
    - .planning/phases/01-foundations-spikes/01-RESEARCH.md §"CONC-01 legacy screenshot" (lines ~1156-1209 — exact steps including default port and DevTools full-page screenshot tip)
    - .planning/phases/01-foundations-spikes/01-CONTEXT.md `## DO NOT CHANGE` (apps/web/src/app/walkthroughs/[id]/page.tsx is off-limits)
  </read_first>
  <action>
**Step 1 — create the results directory** (it does not exist yet):
```bash
mkdir -p .planning/phases/01-foundations-spikes/spike-results
```

**Step 2 — start the web dev server in the background.** Per repo root `package.json`:
```bash
npm run dev:web
```

Note that AGENTS.md / project CLAUDE.md mandates reading `node_modules/next/dist/docs/` before any Next.js code work. **Plan 04 does NOT modify Next.js code** — it only opens an existing route in a browser. The reading mandate is therefore not triggered here, but the executor MUST NOT make any code edits in `apps/web/` during this plan (every file under `apps/web/src/app/walkthroughs/[id]/page.tsx` and adjacent code is on the DO NOT CHANGE list per CONTEXT.md).

The server boots at `http://localhost:3001` per the README (or `http://localhost:3000` if the README is stale and Next 16 defaults are in effect — note the URL once the server prints it). Capture the URL so the human-verify task in Task 2 uses it.

If `npm run dev:web` fails to start (TypeScript build error, missing env var, port conflict), halt and escalate — do NOT silently work around it.

**Step 3 — verify reachability via curl** (WARNING #4 readiness probe). After starting the server, before handing off to Task 2's human-verify step, confirm the server actually responds:

```bash
curl -fsS --max-time 30 --retry 10 --retry-delay 3 http://localhost:3001 > /dev/null && echo "server reachable"
```

If curl reports failure after 10 retries, the server is bound but not serving — halt and inspect the dev-server logs before declaring Task 1 complete. If your dev server picked a different port, substitute that port and update Task 3's RESULTS.md to record the actual URL.
  </action>
  <verify>
    <automated>test -d .planning/phases/01-foundations-spikes/spike-results && curl -fsS --max-time 30 --retry 10 --retry-delay 3 http://localhost:3001 > /dev/null && echo "OK"</automated>
  </verify>
  <acceptance_criteria>
    - Directory `.planning/phases/01-foundations-spikes/spike-results/` exists.
    - The web dev server is running and reachable at the printed local URL — verified by `curl -fsS --max-time 30 --retry 10 --retry-delay 3 http://localhost:3001` returning 0 (WARNING #4 fix; if the printed URL uses a different port, update the curl target accordingly and document the actual URL in Task 3's RESULTS.md).
    - Zero files under `apps/web/` have been modified (verify with `git status apps/web/`).
  </acceptance_criteria>
  <done>
    spike-results/ directory created; web dev server running at the captured URL AND reachable via curl probe; no apps/web/ modifications.
  </done>
</task>

<task type="checkpoint:human-verify" gate="blocking">
  <name>Task 2: Open Chrome, sign in, navigate to a walkthrough with a PDF, screenshot the preview</name>
  <what-built>
The web dev server is running at the URL printed by `npm run dev:web` (typically `http://localhost:3001`). The legacy detail page `/walkthroughs/[id]` renders the PDF via an iframe with Chrome's native PDF.js viewer. CONC-01 needs visual proof that this works (or a documented failure mode for Phase 2 to anticipate).
  </what-built>
  <how-to-verify>
1. **Open Chrome** (latest stable channel).
2. **Navigate to the dev server URL** printed in Task 1 (e.g. `http://localhost:3001`).
3. **Sign in** with the Supabase account that owns the seeded walkthroughs (env vars in `apps/web/.env.local` should already be set).
4. **Find or create a walkthrough that has a PDF asset.** If none exists yet, use the upload-first home flow to upload a PDF (any small multi-page PDF — even a downloaded sample is fine for the screenshot).
5. **Click into the walkthrough's detail page** — URL becomes `http://localhost:3001/walkthroughs/<id>`.
6. **Verify the PDF preview renders.** Acceptable: the actual floor plan PDF is visible in the iframe with Chrome's PDF UI chrome (top toolbar with download/print buttons). NOT acceptable: blank iframe, "preview link could not be generated" placeholder text, 403/CORS errors visible in DevTools Network tab.
7. **Take a full-window screenshot** showing the PDF rendering inside the page chrome:
   - **Windows:** `Win+Shift+S`, region the browser window, save.
   - **Better:** Open Chrome DevTools (`F12`) → triple-dot menu → "Run command" → "Capture full size screenshot" → save the resulting PNG.
8. **Save the screenshot to:**
   `.planning/phases/01-foundations-spikes/spike-results/conc-01-legacy-preview.png`

**If the PDF does NOT render** (escalation path per RESEARCH.md §"What to do if the PDF does NOT render"):
   - Open DevTools → Network tab → confirm the signed URL request returns 200.
   - Open the signed URL directly in a new tab — does Chrome render the PDF outside the iframe?
   - Document whatever you observe in the screenshot anyway (a screenshot of the failure mode is valuable evidence for Phase 2).
   - Save the screenshot of the broken state and proceed to Task 3 with a FAIL verdict — Phase 2 will fix this via the new viewer.

Reply with:
   - `pass` — preview rendered correctly, screenshot saved
   - `fail: <one-line description of failure mode>` — preview did not render; screenshot of failure mode saved

Do NOT modify any file under `apps/web/` to "fix" a broken preview during this plan. Phase 1 is verification, not remediation.
  </how-to-verify>
  <resume-signal>
Reply `pass` or `fail: <description>`. The executor will write `conc-01-RESULTS.md` accordingly.
  </resume-signal>
  <read_first>
    - .planning/phases/01-foundations-spikes/01-RESEARCH.md §"CONC-01 legacy screenshot" (the canonical step-by-step)
    - .planning/phases/01-foundations-spikes/01-CONTEXT.md `## DO NOT CHANGE` (no code edits allowed in apps/web/)
    - .planning/codebase/CONCERNS.md (the iframe-based PDF preview was a recent fix that hasn't been browser-validated — that's the whole reason CONC-01 exists)
  </read_first>
  <acceptance_criteria>
    - The user has reported either `pass` or `fail: <reason>`.
    - File `.planning/phases/01-foundations-spikes/spike-results/conc-01-legacy-preview.png` exists with size > 0 bytes.
    - `git status apps/web/` shows no modifications.
  </acceptance_criteria>
</task>

<task type="auto">
  <name>Task 3: Write conc-01-RESULTS.md capturing the verdict + URL + browser + any failure notes</name>
  <files>.planning/phases/01-foundations-spikes/spike-results/conc-01-RESULTS.md</files>
  <read_first>
    - .planning/phases/01-foundations-spikes/spike-results/conc-01-legacy-preview.png (must exist before this task — confirm before writing)
    - The user's resume-signal from Task 2 (`pass` or `fail: <reason>`)
  </read_first>
  <action>
Create `.planning/phases/01-foundations-spikes/spike-results/conc-01-RESULTS.md` capturing the result. Use this exact template, filling in the bracketed values from the human-verify signal in Task 2:

```markdown
# CONC-01: Legacy PDF Preview — Visual Confirmation

**Date:** [today's date, YYYY-MM-DD]
**Browser:** Chrome [version — get from chrome://version]
**Verdict:** [PASS | FAIL]
**Screenshot:** `conc-01-legacy-preview.png`

## What was tested

The existing `/walkthroughs/[id]` legacy detail page (`apps/web/src/app/walkthroughs/[id]/page.tsx`)
rendering a PDF asset via the AssetPreview component's iframe + signed URL pattern
(`#toolbar=1&navpanes=0&view=FitH`).

## URL screenshotted

`http://localhost:[port]/walkthroughs/[id-or-slug]`

## Result

[If PASS:]
The PDF preview rendered correctly. Chrome's native PDF.js viewer displays the floor
plan inside the iframe with its standard toolbar (download, print, zoom). The
signed-URL request returned 200. No CORS or CSP errors in DevTools.

Phase 2's new react-pdf-based viewer is replacing a working baseline. The swap is a
clear UX upgrade, not a fix for broken behavior.

[If FAIL:]
The PDF preview did NOT render. Failure mode: [one-line description from the user].

DevTools observations:
- Network tab: [signed URL status, e.g. "200 returned but iframe blocked by ..."]
- Console: [any errors]

This is a latent bug in the legacy page. Per the DO NOT CHANGE list, Plan 04 does NOT
fix it. Phase 2's new viewer will replace this page wholesale, which incidentally
resolves the bug. Documented here so the Phase 2 planner is aware that the old preview
is broken (not "we're upgrading something that worked").

## DO NOT CHANGE compliance

`apps/web/src/app/walkthroughs/[id]/page.tsx` was NOT modified by this plan. Verified
via `git status apps/web/` showing no changes.
```

After writing, kill the dev server started in Task 1.
  </action>
  <verify>
    <automated>test -f .planning/phases/01-foundations-spikes/spike-results/conc-01-RESULTS.md && grep -E "Verdict: (PASS|FAIL)" .planning/phases/01-foundations-spikes/spike-results/conc-01-RESULTS.md && test -s .planning/phases/01-foundations-spikes/spike-results/conc-01-legacy-preview.png && git status apps/web/ | grep -q "nothing to commit\|untracked\|^$" && echo "OK" || (echo "Either RESULTS.md missing/malformed, screenshot empty, OR apps/web/ was modified" && exit 1)</automated>
  </verify>
  <acceptance_criteria>
    - File `.planning/phases/01-foundations-spikes/spike-results/conc-01-RESULTS.md` exists.
    - File contains `**Verdict:** PASS` OR `**Verdict:** FAIL`.
    - File names the URL that was screenshotted.
    - File names the Chrome version used.
    - File `.planning/phases/01-foundations-spikes/spike-results/conc-01-legacy-preview.png` exists with size > 0 bytes.
    - `git status apps/web/` shows zero modified files (no behavior changes anywhere in apps/web/).
  </acceptance_criteria>
  <done>
    RESULTS.md exists with verdict + URL + browser + appropriate prose; screenshot is non-empty; apps/web/ is untouched per DO NOT CHANGE.
  </done>
</task>

</tasks>

<threat_model>
## Trust Boundaries

| Boundary | Description |
|----------|-------------|
| Browser ↔ Supabase Storage | Signed URL travels over network; PDF bytes flow back |

## STRIDE Threat Register

| Threat ID | Category | Component | Disposition | Mitigation Plan |
|-----------|----------|-----------|-------------|-----------------|
| T-04-01 | n/a | n/a | accept | CONC-01 is a manual visual-confirmation task with no code changes — it has no production threat surface. The signed URL is already issued by existing apps/web/ code (which Plan 04 cannot modify per DO NOT CHANGE). The screenshot artifact contains no secrets (signed URLs may briefly appear in the address bar but expire in 24h per the recent TTL bump documented in CONTEXT.md `<context>`). |
| T-04-02 | Information Disclosure | Screenshot may leak walkthrough content / signed URL fragment | mitigate | The screenshot is committed to a private project repo (`.planning/`), not published. If the user's PDF contains client-confidential floor plans, they may choose to use a synthetic / demo PDF for the screenshot instead. Documented as a user choice, not enforced. |
| T-04-03 | Tampering | Editing apps/web/ to "fix" a broken preview | mitigate | Verify command `git status apps/web/` MUST show no changes — fails the task if any modification slipped in. CONTEXT.md DO NOT CHANGE list is enforced. |
</threat_model>

<verification>
- `.planning/phases/01-foundations-spikes/spike-results/conc-01-legacy-preview.png` exists with size > 0.
- `.planning/phases/01-foundations-spikes/spike-results/conc-01-RESULTS.md` exists with PASS or FAIL verdict.
- `git status apps/web/` shows no modifications (DO NOT CHANGE compliance).
</verification>

<success_criteria>
- Screenshot saved at the documented path.
- RESULTS.md captures verdict + URL + browser version + any failure-mode notes.
- Zero apps/web/ files modified.
</success_criteria>

<output>
After completion, create `.planning/phases/01-foundations-spikes/01-04-SUMMARY.md` documenting:
- The final verdict (PASS or FAIL)
- The screenshot file path
- If FAIL: the failure mode and the implication for Phase 2 (Phase 2 cannot assume the legacy preview was working — must validate the new react-pdf path against an empty baseline)
- Confirmation that no apps/web/ files were modified
</output>
