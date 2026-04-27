---
id: 02-05
title: Acceptance verification — 12 CONTEXT.md ACs + HEIC bundle-split check + manual visual smoke
phase: 02
plan: 05
type: execute
wave: 4
depends_on: [02-01, 02-02, 02-03, 02-04]
files_modified:
  - .planning/phases/02-web-viewer-shell-format-support/02-VERIFICATION.md
autonomous: false
requirements:
  - VIEW-01
  - VIEW-02
  - VIEW-03
  - VIEW-04
  - VIEW-05
  - VIEW-06
  - VIEW-07
  - VIEW-08
  - VIEW-09
  - FMT-01
  - FMT-02
  - FMT-03
  - FMT-04
  - FMT-05
  - SAVE-01
  - SAVE-02
must_haves:
  truths:
    - "Each of the 12 acceptance criteria from CONTEXT.md ## Acceptance Criteria is verified — automated where possible (build artifacts, grep), manual visual where unavoidable (HEIC render perception, drag-drop interaction)."
    - "HEIC decoder code is verified to land in a separate chunk, not the main bundle (build-output grep)."
    - "All 16 phase requirement IDs are confirmed implemented and traceable to the plan that delivered them."
    - "VERIFICATION.md is committed at .planning/phases/02-web-viewer-shell-format-support/02-VERIFICATION.md with PASS/FAIL/CONCERN per criterion."
  artifacts:
    - path: ".planning/phases/02-web-viewer-shell-format-support/02-VERIFICATION.md"
      provides: "Per-criterion verdict + evidence (command output, grep line, screenshot path) — input to phase RECONCILIATION.md"
      contains: "## Acceptance Criteria"
  key_links:
    - from: ".planning/phases/02-web-viewer-shell-format-support/02-VERIFICATION.md"
      to: ".planning/phases/02-web-viewer-shell-format-support/02-CONTEXT.md ## Acceptance Criteria"
      via: "1:1 mapping per criterion ID"
      pattern: "Acceptance Criteria"
user_setup: []
---

<objective>
Run the cross-cutting acceptance verification that no individual plan owns. The 12 acceptance criteria in CONTEXT.md `## Acceptance Criteria` span multiple plans (e.g. AC #2 "Drop a PDF / PNG / JPG / HEIC" exercises Plan 02's upload pipeline AND Plan 04's renderers AND Plan 03's tab-shell open-as-tab event). This plan does the integration-level verification, captures evidence, and writes `02-VERIFICATION.md` for the eventual phase RECONCILIATION.

Specifically:
1. Run automated checks for every criterion that has a grep / build-output / type-check signal.
2. Drive a manual smoke pass through `npm run dev` for criteria that need real visual perception (HEIC render quality, drag-drop animation, restore prompt blocking-ness, native `<dialog>` opening).
3. Run `npm run build` and grep `apps/web/.next/static/chunks` to verify HEIC code-splitting (Pitfall 5 acceptance criterion from RESEARCH.md §Q4).
4. Write `02-VERIFICATION.md` recording PASS / CONCERN / FAIL per criterion + the evidence trail.

This is the gating step for phase close. If any criterion is FAIL, the user decides whether to (a) push a fix plan into the phase, (b) accept and document the deferred item, or (c) hold the phase open.

Output: `.planning/phases/02-web-viewer-shell-format-support/02-VERIFICATION.md` with line-by-line verdicts.
</objective>

<execution_context>
@$HOME/.claude/get-shit-done/workflows/execute-plan.md
@$HOME/.claude/get-shit-done/templates/summary.md
</execution_context>

<context>
@.planning/REQUIREMENTS.md
@.planning/phases/02-web-viewer-shell-format-support/02-CONTEXT.md
@.planning/phases/02-web-viewer-shell-format-support/02-RESEARCH.md
@.planning/phases/02-web-viewer-shell-format-support/02-UI-SPEC.md
@.planning/phases/02-web-viewer-shell-format-support/02-01-SUMMARY.md
@.planning/phases/02-web-viewer-shell-format-support/02-02-SUMMARY.md
@.planning/phases/02-web-viewer-shell-format-support/02-03-SUMMARY.md
@.planning/phases/02-web-viewer-shell-format-support/02-04-SUMMARY.md
</context>

<tasks>

<task type="auto">
  <name>Task 1: Build + automated grep checks + HEIC chunk-split verification</name>
  <files>.planning/phases/02-web-viewer-shell-format-support/02-VERIFICATION.md</files>
  <read_first>
    - .planning/phases/02-web-viewer-shell-format-support/02-CONTEXT.md `## Acceptance Criteria` (the 12 verbatim ACs that drive verification)
    - .planning/phases/02-web-viewer-shell-format-support/02-RESEARCH.md §"Q4. HEIC decoder strategy" lines 1027-1033 (the chunk-split grep command)
    - .planning/phases/02-web-viewer-shell-format-support/02-RESEARCH.md §"Pitfall 5: HEIC decoder NOT actually code-split" lines 591-599 (the warning sign)
    - .planning/REQUIREMENTS.md (the 16 Phase 2 requirement IDs to enumerate in the verification file)
    - All four plan SUMMARY files written by Plans 01-04 (read in order to confirm what each plan claims to have shipped)
  </read_first>
  <action>
    Run the automated portion of acceptance verification. Capture the actual command output verbatim — `02-VERIFICATION.md` records the literal output, not summaries.

    **Step 1 — Confirm clean build.**

    ```bash
    npm --workspace=@walkthrough/web run typecheck
    npm --workspace=@walkthrough/web run lint
    npm --workspace=@walkthrough/web run build
    ```

    All three must exit 0. The `build` is required for the chunk-split check below.

    **Step 2 — HEIC chunk-split check (Pitfall 5).**

    ```bash
    # Find any chunk file that mentions heic-decode or libheif symbols
    find apps/web/.next/static/chunks -name '*.js' -exec sh -c '
      if grep -l "libheif\|heic_decode\|heic-decode\|HEIC" "$1" >/dev/null 2>&1; then
        echo "MATCH: $1 ($(wc -c < "$1") bytes)"
      fi
    ' _ {} \;

    # Confirm the entry app chunk does NOT contain heic symbols
    APP_CHUNK=$(find apps/web/.next/static/chunks -name 'app-*.js' -o -name 'main-*.js' | head -1)
    if [[ -n "$APP_CHUNK" ]] && grep -l "libheif\|heic_decode" "$APP_CHUNK" >/dev/null 2>&1; then
      echo "FAIL: HEIC code is in the entry chunk: $APP_CHUNK"
      exit 1
    else
      echo "PASS: HEIC code is NOT in the entry chunk"
    fi
    ```

    Expected: at least 1 MATCH line for a chunk file with a numeric-hash name (e.g. `chunks/2589-abcd.js`), AND the PASS line confirming the entry chunk is clean.

    **Step 3 — Static-import scan (defense in depth on the chunk-split).**

    ```bash
    # No static `import { decode } from 'heic-decode'` should exist anywhere
    grep -rn "import.*heic-decode" apps/web/src --include='*.ts' --include='*.tsx' || echo "PASS: no static heic-decode imports found"
    grep -rn "await import.*heic-decode" apps/web/src --include='*.ts' --include='*.tsx'
    ```

    Expected: the first command finds NO results (or only the `await import(...)` form which the second command counts). The second command finds exactly 1 result, in `apps/web/src/components/viewer/heic-renderer.tsx`.

    **Step 4 — Required testid + data-attribute marker scan.**

    Build the master list of required testid + data-attribute markers from the four plan summaries and verify each appears in the codebase. Each marker maps to a UI-SPEC component section — cross-reference 02-UI-SPEC.md for the abstract→concrete mapping during execution (e.g. `tab-strip` ↔ §"Tab strip"; `floor-rail` ↔ §"Left rail"; `share-modal` ↔ §"Share modal"; `viewer-toolbar` ↔ §"Floating toolbar"; `zoom-controls` ↔ §"Zoom widget"; `dropzone`/`upload-progress-overlay`/`upload-error-banner` ↔ §"Upload" subsections).

    ```bash
    # Each REQUIRED_MARKERS entry corresponds to a UI-SPEC.md component section.
    # See cross-reference paragraph above for the abstract↔concrete mapping.
    REQUIRED_MARKERS=(
      'data-testid="dropzone"'
      'data-testid="upload-progress-bar"'
      'data-testid="upload-error-banner"'
      'data-testid="upload-progress-overlay"'
      'data-testid="home-tab-content"'
      'data-testid="tab-shell"'
      'data-testid="tab-strip"'
      'data-testid="tab-pill-home"'
      'data-testid="tab-pill-walkthrough"'
      'data-testid="restore-prompt"'
      'data-testid="avatar-menu"'
      'data-testid="walkthrough-viewer"'
      'data-testid="viewer-top-bar"'
      'data-testid="inline-title"'
      'data-testid="saved-indicator"'
      'data-testid="floor-rail"'
      'data-testid="floor-thumb"'
      'data-testid="viewer-toolbar"'
      'data-testid="zoom-controls"'
      'data-testid="pdf-renderer"'
      'data-testid="image-renderer"'
      'data-testid="heic-renderer"'
      'data-testid="share-modal"'
      'data-testid="asset-canvas"'
    )

    MISSING=()
    for m in "${REQUIRED_MARKERS[@]}"; do
      if ! grep -rq "$m" apps/web/src --include='*.tsx'; then
        MISSING+=("$m")
      fi
    done

    if [ ${#MISSING[@]} -gt 0 ]; then
      echo "FAIL: missing markers:"
      printf '  %s\n' "${MISSING[@]}"
      exit 1
    fi
    echo "PASS: all 24 markers present"
    ```

    **Step 5 — UI-SPEC token presence in globals.css.**

    Plan 01 wrote globals.css; verify all 16 tokens are still present (no Wave 2/3 plan accidentally re-edited the file):

    ```bash
    REQUIRED_VARS=(
      '--bg-canvas' '--bg-canvas-deep' '--bg-chrome' '--bg-tab-active'
      '--bg-elev-1' '--bg-elev-2' '--border-1' '--border-2'
      '--text-primary' '--text-secondary' '--text-muted'
      '--accent' '--accent-bg' '--accent-bg-hover'
      '--destructive' '--destructive-bg'
    )
    MISSING=()
    for v in "${REQUIRED_VARS[@]}"; do
      grep -q "$v" apps/web/src/app/globals.css || MISSING+=("$v")
    done
    [[ ${#MISSING[@]} -eq 0 ]] && echo "PASS: all 16 CSS vars in globals.css" || { echo "FAIL: ${MISSING[*]}"; exit 1; }
    ```

    **Step 6 — Forbidden-symbol scan (D-04, D-14, Pitfall 1).**

    These are explicit "must NOT exist" checks per the user decisions:

    ```bash
    # D-04: no Done button + no back-arrow component anywhere in the new viewer
    if grep -rn "Done button\|<BackArrow\|back arrow" apps/web/src/components/viewer/ apps/web/src/components/tab-shell/ 2>/dev/null; then
      echo "FAIL: forbidden Done/back-arrow reference found"
      exit 1
    fi
    echo "PASS: no Done button / back arrow"

    # D-14: no recording-indicator placeholder ships in Phase 2
    if grep -rn "RecordingIndicator\|recording-dot\|<RecordingDot" apps/web/src/components/viewer/ 2>/dev/null; then
      # The grep allowance is for code COMMENTS only; flag if it's a JSX element.
      if grep -rn "<RecordingIndicator\|<RecordingDot" apps/web/src/components/viewer/ 2>/dev/null; then
        echo "FAIL: D-14 violation — RecordingIndicator JSX element shipped"
        exit 1
      fi
    fi
    echo "PASS: no recording-dot placeholder"

    # Pitfall 1: count mid-flow redirects in actions.ts
    REDIRECT_COUNT=$(grep -c "redirect(" apps/web/src/app/actions.ts || echo 0)
    if [[ "$REDIRECT_COUNT" -gt 7 ]]; then
      echo "CONCERN: redirect() count in actions.ts is $REDIRECT_COUNT (>7); investigate whether mid-flow redirects re-introduced (CONC-01 regression). Plan 02's post-refactor target is <=7 (form-driven happy-path + final error redirects only)."
    fi
    echo "INFO: actions.ts redirect count = $REDIRECT_COUNT (legacy was 8 mid-flow + happy-path; Plan 02 target <=7)"

    # Pitfall 2: workerSrc must be set in EXACTLY one file (pdf-renderer.tsx)
    WORKER_SRC_OCCURRENCES=$(grep -rn "GlobalWorkerOptions.workerSrc" apps/web/src --include='*.tsx' --include='*.ts' | wc -l)
    if [[ "$WORKER_SRC_OCCURRENCES" -ne 1 ]]; then
      echo "FAIL: GlobalWorkerOptions.workerSrc set in $WORKER_SRC_OCCURRENCES places (must be exactly 1, in pdf-renderer.tsx)"
      exit 1
    fi
    echo "PASS: workerSrc set in exactly 1 file"
    ```

    **Step 6.5 — SVG belt-and-suspenders mitigation (BLOCKER 2 acceptance).**

    Both client- and server-side checks must be present in code:

    ```bash
    # Client-side: upload-flow.ts must have an SVG prefix sniff
    if ! grep -E -q '<svg\\b' apps/web/src/lib/upload-flow.ts; then
      echo "FAIL: client-side SVG prefix sniff missing in upload-flow.ts"
      exit 1
    fi
    if ! grep -q 'file\.slice(0, *64)' apps/web/src/lib/upload-flow.ts; then
      echo "FAIL: client-side first-64-bytes read missing in upload-flow.ts"
      exit 1
    fi
    echo "PASS: client-side SVG sniff present"

    # Server-side: registerFloorAssetAction must download bytes AND apply the SVG regex
    if ! grep -q "'walkthrough-assets').download" apps/web/src/app/actions.ts \
       && ! grep -q '"walkthrough-assets").download' apps/web/src/app/actions.ts; then
      echo "FAIL: server-side first-64-bytes download missing in actions.ts"
      exit 1
    fi
    if ! grep -E -q '<svg\\b' apps/web/src/app/actions.ts; then
      echo "FAIL: server-side SVG regex missing in actions.ts"
      exit 1
    fi
    echo "PASS: server-side SVG sniff present"
    ```

    **Step 7 — Worker file present + non-empty.**

    ```bash
    SIZE=$(wc -c < apps/web/public/pdf.worker.min.mjs)
    if [[ "$SIZE" -lt 100000 ]]; then
      echo "FAIL: pdf.worker.min.mjs is $SIZE bytes (expected >100KB)"
      exit 1
    fi
    echo "PASS: pdf.worker.min.mjs is $SIZE bytes"
    ```

    **Step 8 — Phase 1 anti-pattern (literal-union runtime default) coverage.**

    Every `switch` on a literal union added in Phase 2 should have a `default: throw new RangeError(...)` arm. Audit the new files:

    ```bash
    # All viewer/tab-shell/upload TS files that contain a `switch (` statement
    FILES_WITH_SWITCH=$(grep -rln "switch (" apps/web/src/components apps/web/src/lib --include='*.ts' --include='*.tsx')

    NEEDS_DEFAULT=()
    for f in $FILES_WITH_SWITCH; do
      # Heuristic: file has switch but no `throw new RangeError`
      if ! grep -q "throw new RangeError" "$f"; then
        NEEDS_DEFAULT+=("$f")
      fi
    done

    # Print the list — manually review whether each is an exhaustive-union switch.
    # Some switches (e.g., on string event keys) genuinely don't need RangeError.
    echo "INFO: switch-containing files without RangeError default arm:"
    printf '  %s\n' "${NEEDS_DEFAULT[@]}"
    ```

    Expected: the list contains only files where the switch is on a non-literal-union value (e.g., `e.key` strings) — manually confirm in `02-VERIFICATION.md` that no literal-union switch in `floor-assets.ts`, `image-renderer.tsx`, `tab-state.ts`, `tab-pill.tsx`, etc. is missing the default arm.

    **Allowlist for `default: continue` (or equivalent silent-drop) instead of `default: throw RangeError(...)`:**

    - `apps/web/src/components/tab-shell/tab-state.ts` :: `loadTabsFromStorage` — rationale: corruption-recovery boundary, not invariant enforcement (see RESEARCH.md §Pitfall 9, T-02-03-01 in 02-PLAN-03).

    For ALL OTHER switch-over-literal-union sites in Phase 2 code, `default: throw new RangeError(...)` is mandatory. The auditor MUST confirm each allowlisted file contains an inline comment referencing the rationale (e.g., `// recovery boundary — silently drop unknown kinds; see Pitfall 9`).

    **Step 9 — Requirement-to-plan traceability matrix.**

    Build a 16-row table mapping each phase requirement ID to the plan(s) that delivered it:

    | Requirement | Plan | Evidence |
    |-------------|------|----------|
    | VIEW-01 | 02-04 | walkthroughs/[id]/page.tsx renders WalkthroughViewer; legacy form-style page replaced |
    | VIEW-02 | 02-04 | viewer-top-bar.tsx (title + meta + Share) — no Done/recording-dot per D-04/D-14 |
    | VIEW-03 | 02-04 | floor-rail.tsx with thumbnails + node count + click-to-jump |
    | VIEW-04 | 02-04 | walkthrough-viewer.tsx maps floors → AssetCanvas in a continuous-scroll column |
    | VIEW-05 | 02-04 | pdf-renderer.tsx with workerSrc=/pdf.worker.min.mjs + dynamic({ ssr: false }) |
    | VIEW-06 | 02-04 | image-renderer.tsx png/jpeg/webp branches |
    | VIEW-07 | 02-04 | heic-renderer.tsx with await import('heic-decode') |
    | VIEW-08 | 02-04 | viewer-toolbar.tsx — 7 buttons; pen/highlighter visually toggle, no draw logic |
    | VIEW-09 | 02-04 | zoom-controls.tsx — `+`, `−`, fit-page, fit-width |
    | FMT-01 | 02-02 | upload-flow.ts accept .pdf; createSignedUploadUrlAction validates server-side |
    | FMT-02 | 02-01 + 02-02 | migration extends CHECK to 'heic'; upload-flow allows .heic ext |
    | FMT-03 | 02-04 | floor-rail.tsx deriveEntries spreads PDF pageCount entries |
    | FMT-04 | 02-02 | upload-flow.ts → signed URL → direct PUT preserves bytes; no transform |
    | FMT-05 | 02-02 | upload-flow.ts SVG branch returns "SVG isn't supported yet — try PDF, PNG, JPG, or HEIC" |
    | SAVE-01 | 02-04 | inline-title.tsx commit on blur/Enter; renameWalkthroughAction returns ok/reason |
    | SAVE-02 | 02-04 | saved-indicator.tsx — 30s tick + Intl.RelativeTimeFormat threshold ladder |

    Verify in `02-VERIFICATION.md` that every row has corresponding evidence in the plan SUMMARYs.
  </action>
  <verify>
    <automated>npm --workspace=@walkthrough/web run typecheck && npm --workspace=@walkthrough/web run lint && npm --workspace=@walkthrough/web run build && find apps/web/.next/static/chunks -name '*.js' -exec sh -c 'grep -l "libheif\\|heic_decode" "$1" 2>/dev/null && echo "$1"' _ {} \\; | grep -v "app-\\|main-" | head -1 | grep -q . && echo "OK chunk split" && grep -c "GlobalWorkerOptions.workerSrc" apps/web/src/components/viewer/pdf-renderer.tsx | grep -q "^1$" && echo "OK workerSrc unique" && [ "$(wc -c < apps/web/public/pdf.worker.min.mjs)" -gt 100000 ] && echo "OK worker size"</automated>
  </verify>
  <done>
    - `npm run typecheck`, `lint`, `build` all exit 0.
    - HEIC code is found in at least one non-entry chunk and is NOT in the entry chunk.
    - `GlobalWorkerOptions.workerSrc` appears in exactly 1 file (`pdf-renderer.tsx`).
    - `pdf.worker.min.mjs` is >100KB.
    - All 24 testid markers and all 16 CSS variables are present.
    - No Done button / back arrow / RecordingIndicator JSX element ships.
    - The traceability matrix is filled in for all 16 phase requirement IDs.
  </done>
</task>

<task type="checkpoint:human-verify" gate="blocking">
  <name>Task 2: Manual visual smoke pass — drive the 12 acceptance criteria interactively in dev server</name>
  <files>.planning/phases/02-web-viewer-shell-format-support/02-VERIFICATION.md</files>
  <read_first>
    - .planning/phases/02-web-viewer-shell-format-support/02-CONTEXT.md `## Acceptance Criteria` (verbatim 12 ACs)
    - .planning/phases/02-web-viewer-shell-format-support/02-UI-SPEC.md (visual canon — interaction states, dimensions, copy)
    - docs/mockups/walkthrough-screen.html + docs/mockups/home-screen.html (the user-stated visual target — "make the HTML mock be the actual app")
    - The output of Task 1's automated checks (already captured)
  </read_first>
  <what-built>
    Tasks 1-4 in Plans 02-01 → 02-04 shipped:
    - Wave 1: HEIC schema migration applied; types extension; globals.css + next.config.ts + pdf-worker copy script + new deps installed.
    - Wave 2: Upload pipeline rebuilt (signed-URL + XHR + 3 new Server Actions, no mid-flow redirects); tab shell with Drawboard-style restore prompt and avatar menu; layout.tsx async wrap.
    - Wave 3: Viewer (top bar + inline title + saved indicator + share modal + floor rail + toolbar + zoom controls + PDF/image/HEIC renderers); walkthroughs/[id]/page.tsx rewritten as thin RSC.
    - Wave 4 Task 1: Automated grep + build-output checks all PASS.

    What remains: humans-only acceptance criteria — drag-drop visual feel, HEIC render perceived correctness, multi-tab restore flow, dialog backdrop click, keyboard navigation, etc.
  </what-built>
  <how-to-verify>
    Walk through ALL 12 acceptance criteria from CONTEXT.md `## Acceptance Criteria` in a real browser. Capture evidence (Devtools Network tab screenshots, browser screenshots, error console) in `.planning/phases/02-web-viewer-shell-format-support/02-VERIFICATION.md`.

    **Setup:**

    ```bash
    npm --workspace=@walkthrough/web run dev
    ```

    Open Chrome at `http://localhost:3000`. Sign in with the existing test account. Open DevTools → Network panel + Console.

    **AC #1 — Fresh load shows only Home tab.**
    1. In DevTools → Application → Local Storage → `http://localhost:3000` → Delete all entries.
    2. Hard reload (Ctrl+Shift+R).
    3. **Expected:** tab strip shows only the `⌂ Home` tab; no walkthrough tabs; no restore prompt.
    4. Record: PASS / CONCERN / FAIL.

    **AC #2 — Drop a PDF / PNG / JPG / HEIC creates walkthrough + opens tab + renders.**
    1. Drop a PDF (any 1-3 page floor plan) into the dropzone.
    2. **Expected:** progress bar shows real percentage (e.g., 42%, 67%, …); after upload completes, "Opening walkthrough…" overlay → new tab opens → PDF renders within 3s.
    3. Repeat with PNG, JPG, and HEIC samples (HEIC requires the user to provide a real iPhone HEIC photo — note in VERIFICATION.md if unavailable).
    4. Record per format: PASS / CONCERN / FAIL.

    **AC #3 — SVG is rejected pre-stream with clear copy.**
    1. Try to upload a `.svg` file.
    2. **Expected:** inline error banner shows `SVG isn't supported yet — try PDF, PNG, JPG, or HEIC` BEFORE any network request fires (verify in DevTools Network tab — no PUT to Storage).
    3. Verify NO walkthrough or floor row was created (refresh Home — list count unchanged).
    4. Record: PASS / CONCERN / FAIL.

    **AC #4 — Multi-page PDF: rail shows N entries, canvas continuously scrolls.**
    1. Upload a multi-page PDF (3+ pages).
    2. **Expected:** floor rail shows one entry per PDF page (titled "Page 1", "Page 2", "Page 3", etc.) with thumbnail placeholders + 0 nodes; canvas scrolls continuously page-by-page in document order.
    3. Click "Page 2" in the rail → canvas scrolls smoothly to page 2.
    4. Record: PASS / CONCERN / FAIL.

    **AC #5 — HEIC renders + decoder is NOT in main bundle.**
    1. With DevTools Network tab open + filter cleared, hard reload `/`.
    2. Confirm NO `*heic*.js` or `*libheif*.js` request fires for the Home tab.
    3. Open a walkthrough that contains a HEIC asset.
    4. **Expected:** exactly one new chunk request fires (the lazy decode chunk); HEIC renders within ~2s; original HEIC bytes preserved unchanged in Storage (Storage Browser shows the original `.heic` filename + size matching upload).
    5. Record: PASS / CONCERN / FAIL.

    **AC #6 — Inline title rename → "Saved Xm ago" updates → refresh persists.**
    1. Open any walkthrough.
    2. Click the title → input becomes editable.
    3. Type a new name; press Enter.
    4. **Expected:** title input commits; meta line shows `saved just now` (collapsed from <60s per UI-SPEC); after ~60s, label updates to `saved 1 min ago`.
    5. Hard reload `/walkthroughs/<id>`.
    6. **Expected:** new name persists in DB and in tab pill name (Plan 03 listened for `walkthrough.renamed` event).
    7. Record: PASS / CONCERN / FAIL.

    **AC #7 — 3 walkthrough tabs + Home → close browser → reopen → restore prompt.**
    1. Open 3 different walkthroughs (each in a new tab) + the Home tab. Verify all 4 tabs are present.
    2. Verify in DevTools → Application → Local Storage → `walkthrough.openTabIds.v1` exists with the 4-entry array.
    3. Close the browser tab. Reopen `http://localhost:3000`.
    4. **Expected:** centered modal: `Reopen your tabs?` + `You had 3 walkthroughs open last time.` + buttons `Just Home` / `Reopen tabs`. Background interaction is BLOCKED until user picks.
    5. Click "Reopen tabs" → all 4 tabs come back.
    6. Repeat with "Just Home" → only Home tab shows.
    7. Record: PASS / CONCERN / FAIL.

    **AC #8 — Click already-open walkthrough card → existing tab focuses.**
    1. With a walkthrough already open in tab 2, navigate to Home (click Home tab pill).
    2. Click the same walkthrough's card.
    3. **Expected:** tab 2 focuses (becomes active); no new tab is created (tab strip count unchanged).
    4. Record: PASS / CONCERN / FAIL.

    **AC #9 — Share modal opens with both invite-by-email + Copy link.**
    1. Open a walkthrough; click Share button.
    2. **Expected:** native `<dialog>` opens (centered, backdrop blur). Modal title `Share walkthrough`; Section 1 `Invite by email` with email input + `Send invite` button; Section 2 `Read-only link` with `Copy link` button. Click backdrop → dialog closes.
    3. Click `Copy link` → `Link copied to clipboard.` confirmation; paste into URL bar to verify it's the deep-link `https://<host>/walkthroughs/<id>`.
    4. Test invite: enter email → click Send invite → form submits via existing `inviteViewerAction`. Verify the share row appears in `walkthrough_shares` table.
    5. Record: PASS / CONCERN / FAIL.

    **AC #10 — Mid-upload network drop → inline banner with reason + Retry.**
    1. Start uploading a >5MB PDF; in DevTools Network tab, set Throttling to "Offline" once the upload is mid-stream.
    2. **Expected:** progress overlay dismisses; inline banner appears at upload site with `Upload failed — check your connection.` + `Retry` button.
    3. Set Network back to "No throttling"; click Retry.
    4. **Expected:** upload restarts cleanly; walkthrough opens.
    5. Record: PASS / CONCERN / FAIL.

    **AC #11 — File >100MB rejected pre-stream.**
    1. Try to upload a >100MB file (e.g. a large PDF, or use the Resource Override DevTools to fake the size — the simpler path is just compose a large dummy PDF locally with `dd if=/dev/zero of=dummy.pdf bs=1M count=110`).
    2. **Expected:** inline banner `File too large — 100 MB max.` BEFORE any network request fires.
    3. Record: PASS / CONCERN / FAIL.

    **AC #12 — No Done button + No back arrow exist.**
    1. Open a walkthrough.
    2. **Expected:** no Done button visible anywhere in the viewer chrome; no back-arrow icon in the top bar; navigation is purely tab-driven.
    3. Click the Home tab pill → returns to Home (this is the "navigation" path).
    4. Record: PASS / CONCERN / FAIL.

    **Recording verdicts in `02-VERIFICATION.md`.**

    Compose `.planning/phases/02-web-viewer-shell-format-support/02-VERIFICATION.md` with this exact structure (use the file already started in Task 1; this task fills in the visual smoke section):

    ```markdown
    # Phase 02 — Verification Report

    **Run by:** {claude or user}
    **Run date:** YYYY-MM-DD
    **Build status:** {PASS/FAIL — paste `npm run build` exit code + last line}

    ## Automated Checks (Task 1)

    | Check | Verdict | Evidence |
    |-------|---------|----------|
    | typecheck | PASS | `npm run typecheck` exit 0 |
    | lint | PASS | `npm run lint` exit 0 |
    | build | PASS | `npm run build` exit 0 — Next 16 build size: {paste from build output} |
    | HEIC chunk-split | PASS | `chunks/{hash}.js` ({size} bytes) contains libheif; entry chunk does not |
    | workerSrc unique | PASS | exactly 1 occurrence in `pdf-renderer.tsx:{line}` |
    | testid markers | PASS | all 24 markers present |
    | CSS vars | PASS | all 16 vars in `globals.css` |
    | redirect count | INFO | actions.ts: {N} redirects (legacy was 8 mid-flow + happy-path) |
    | RangeError defaults | PASS | manual review confirmed all literal-union switches have default arms |
    | Done/back-arrow forbidden | PASS | no occurrences in viewer/tab-shell |
    | RecordingIndicator forbidden | PASS | no JSX usage |

    ## Acceptance Criteria (Task 2 — manual smoke)

    | # | Criterion (CONTEXT.md verbatim) | Verdict | Evidence |
    |---|---------------------------------|---------|----------|
    | 1 | Fresh load → only Home tab | PASS/CONCERN/FAIL | {what you observed; screenshot path if FAIL} |
    | 2 | Drop PDF/PNG/JPG/HEIC → walkthrough opens | PASS/... | per-format notes |
    | 3 | SVG → reject pre-stream | PASS/... | {Network tab evidence} |
    | 4 | Multi-page PDF → N rail entries | PASS/... | {observed page count} |
    | 5 | HEIC render + chunk-split | PASS/... | {Network tab — lazy chunk URL} |
    | 6 | Inline rename → saved indicator | PASS/... | {observed timing} |
    | 7 | 3 tabs → restore prompt | PASS/... | {prompt screenshot or text} |
    | 8 | Re-click open walkthrough → focus | PASS/... | {observed tab count unchanged} |
    | 9 | Share modal | PASS/... | {modal screenshot or content} |
    | 10 | Mid-upload drop → banner + retry | PASS/... | {observed banner text} |
    | 11 | >100MB rejected | PASS/... | {observed banner} |
    | 12 | No Done / no back arrow | PASS/... | {top bar screenshot} |

    ## Phase Requirement Traceability

    | Requirement | Plan | Status | Notes |
    |-------------|------|--------|-------|
    | VIEW-01 | 02-04 | DONE | walkthroughs/[id]/page.tsx renders WalkthroughViewer |
    | VIEW-02 | 02-04 | DONE | viewer-top-bar.tsx; recording-dot hidden per D-14 |
    | VIEW-03 | 02-04 | DONE | floor-rail.tsx |
    | VIEW-04 | 02-04 | DONE | continuous AssetCanvas list |
    | VIEW-05 | 02-04 | DONE | pdf-renderer.tsx workerSrc + dynamic ssr:false |
    | VIEW-06 | 02-04 | DONE | image-renderer.tsx |
    | VIEW-07 | 02-04 | DONE / CONCERN | heic-renderer.tsx + chunk-split verified |
    | VIEW-08 | 02-04 | DONE | viewer-toolbar.tsx 7 buttons |
    | VIEW-09 | 02-04 | DONE | zoom-controls.tsx |
    | FMT-01 | 02-02 | DONE | upload-flow.ts |
    | FMT-02 | 02-01 + 02-02 | DONE | migration applied + upload allows .heic |
    | FMT-03 | 02-04 | DONE | floor-rail derives N entries from pdf.numPages |
    | FMT-04 | 02-02 | DONE | direct PUT preserves bytes |
    | FMT-05 | 02-02 | DONE | upload-flow rejects SVG with verbatim copy |
    | SAVE-01 | 02-04 | DONE | inline-title.tsx + renameWalkthroughAction |
    | SAVE-02 | 02-04 | DONE | saved-indicator.tsx 30s tick |

    ## Concerns + Deferrals

    {Record per-criterion concerns. Examples:}
    - HEIC sample asset was not available; AC #2 / AC #5 verified with synthesized HEIC from `heif-convert` tool. Real-iPhone-photo confirmation deferred to next session.
    - Brownfield 0-floor walkthroughs cleanup remains deferred to Phase 6 CONC-04 per CONTEXT.md ## Deferred — orphans currently unopenable (clicking the card returns 404 from `notFound()` because the `getWalkthroughDetails` returns null due to no floors row… verify behavior).
    - Fit-page / fit-width buttons set fixed scale values (1.0 / 1.5), not true container-aware math. Deferred to Phase 3. VIEW-09 acceptance criterion is satisfied — buttons exist and update scale without breaking — but the user-perceived "fit" is approximate.

    ## Verdict

    Phase 02 status: {READY FOR RECONCILIATION / NEEDS FIX PLAN / BLOCKED}
    ```
  </how-to-verify>
  <resume-signal>
    Once you've walked through all 12 acceptance criteria and recorded verdicts in `02-VERIFICATION.md`, type "verified" along with any FAIL or CONCERN that requires a fix plan. If everything is PASS, type "all green — ready for reconciliation".
  </resume-signal>
  <verify>
    <automated>node -e "const c = require('fs').readFileSync('.planning/phases/02-web-viewer-shell-format-support/02-VERIFICATION.md','utf8'); const acs = ['Fresh load','Drop PDF','SVG','Multi-page PDF','HEIC render','Inline rename','restore prompt','focus','Share modal','Mid-upload drop','>100MB','No Done']; const missing = acs.filter(a => !c.includes(a)); if (missing.length) { console.error('VERIFICATION.md missing AC entries:', missing); process.exit(1); } if (!/Phase Requirement Traceability/.test(c)) { console.error('VERIFICATION.md missing traceability section'); process.exit(1); } if (!/(VIEW|FMT|SAVE)-/.test(c)) { console.error('VERIFICATION.md missing requirement IDs'); process.exit(1); } console.log('OK VERIFICATION.md structure'); "</automated>
  </verify>
  <done>
    - `.planning/phases/02-web-viewer-shell-format-support/02-VERIFICATION.md` exists with the structure above filled in.
    - Each of the 12 ACs has a PASS / CONCERN / FAIL verdict + evidence note.
    - Each of the 16 phase requirement IDs has a status row in the traceability matrix.
    - Concerns / deferrals are explicitly recorded.
    - The final verdict is one of: `READY FOR RECONCILIATION`, `NEEDS FIX PLAN`, `BLOCKED`.
  </done>
</task>

</tasks>

<threat_model>
## Trust Boundaries

(This plan does not add new code surfaces — it verifies what Plans 01-04 shipped. The threat surfaces are inherited from the prior plans.)

| Boundary | Description |
|----------|-------------|
| Browser dev server (`npm run dev`) | The verification runs against a local dev server. Any malicious user input the verifier types in is the verifier's own data — no third-party trust boundary. |
| Build output `apps/web/.next/static/chunks/` | The chunk-split grep parses local file content. No remote dependency. |

## STRIDE Threat Register

| Threat ID | Category | Component | Disposition | Mitigation Plan |
|-----------|----------|-----------|-------------|-----------------|
| T-02-05-01 | I (Information disclosure) | VERIFICATION.md may include screenshot file paths | accept | Screenshots are local files in the repo; the `.planning/` directory is checked into git; this is the established pattern (Phase 1 spike-results screenshots are in git per `01-04-SUMMARY.md`). No PII beyond user email which is already in CONTEXT.md. |
| T-02-05-02 | T (Tampering) | A failed AC could be marked PASS without evidence | mitigate | Each AC entry MUST have an evidence column populated. The Task 2 done-criteria explicitly requires "evidence note" per AC. Reviewer (the user, gating on resume-signal) confirms every PASS has evidence. |
</threat_model>

<verification>
1. `npm --workspace=@walkthrough/web run typecheck`, `lint`, `build` all exit 0.
2. HEIC chunk-split confirmed: `find apps/web/.next/static/chunks/` finds ≥1 chunk with libheif/heic symbols, entry chunk is clean.
3. All 24 testid markers + 16 CSS vars present.
4. `02-VERIFICATION.md` written with all 12 ACs scored + 16 requirement IDs traced.
5. User has signed off via resume-signal ("verified" + any concerns).
</verification>

<success_criteria>
- All automated checks (typecheck / lint / build / chunk-split / marker scan / CSS-var scan / forbidden-symbol scan) PASS.
- All 12 acceptance criteria from CONTEXT.md `## Acceptance Criteria` have a verdict (PASS / CONCERN / FAIL) with evidence.
- All 16 phase requirement IDs (VIEW-01..09, FMT-01..05, SAVE-01..02) are confirmed traceable to a plan + summary.
- `.planning/phases/02-web-viewer-shell-format-support/02-VERIFICATION.md` is written and committed.
- The final verdict (`READY FOR RECONCILIATION` / `NEEDS FIX PLAN` / `BLOCKED`) is recorded for downstream `/gsd-close-phase`.
</success_criteria>

<output>
After completion, create `.planning/phases/02-web-viewer-shell-format-support/02-05-SUMMARY.md` recording:
- Build size (production main bundle in KB) — for trend tracking.
- The exact lazy-chunk hash + size that contains the HEIC decoder code (e.g. `chunks/2589-abcd1234.js — 612 KB`).
- Per-AC verdict count: how many PASS, how many CONCERN, how many FAIL.
- The list of concerns / deferrals that need to land in the phase RECONCILIATION.md or as a new fix plan.
- Any drift discovered between the plan SUMMARYs and the actual implementation (e.g., a Plan 04 component that diverged from RESEARCH.md guidance).
</output>
</content>
</invoke>