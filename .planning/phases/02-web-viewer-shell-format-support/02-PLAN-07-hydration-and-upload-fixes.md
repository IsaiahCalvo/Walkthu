---
id: 02-07
title: Hydration mismatch + upload fixes — second smoke-pass addendum
phase: 02
plan: 07
type: execute
wave: 6
depends_on: [02-06]
autonomous: true
files_modified:
  - apps/web/src/components/tab-shell/tab-shell.tsx
  - apps/web/src/components/tab-shell/tab-state.ts
  - apps/web/src/components/tab-shell/tab-state.test.ts
  - apps/web/src/components/viewer/walkthrough-viewer.tsx
  - apps/web/src/components/upload/home-tab-content.tsx
  - apps/web/src/app/actions.ts
  - apps/web/src/app/actions.test.ts
requirements: []
must_haves:
  truths:
    - "TabShell server-renders the home-only default and only synthesizes deep-link / restore-prompt state AFTER mount — no hydration mismatch in the dev overlay."
    - "Empty-state form on the viewer no longer emits the React-19 encType warning."
    - "Upload-failure path on Home leaves the user on Home, surfaces the verbatim reason, and never dispatches walkthrough.open."
    - "getWalkthroughDetails returns floors regardless of active_asset_id state — viewer composes a fallback from floor_assets."
  artifacts:
    - path: ".planning/phases/02-web-viewer-shell-format-support/02-07-SUMMARY.md"
      provides: "Per-issue verdict (FIX 1 / 2 / 3 / 4) with file:line citations + recommended next test."
      contains: "## Issues fixed"
user_setup: []
---

<objective>
Address four issues from the user's second manual smoke pass (after Plan 02-06 shipped):

1. Hydration mismatch in TabShell — `useTabState` reads localStorage during SSR-equivalent first render, server picks home-only and client picks restore-prompt → SSR/CSR DOM disagrees.
2. Runtime "Cannot read properties of null (reading 'parentNode')" — almost certainly the cascade from the FIX 1 hydration tear-down hitting a `<dialog>` ref. Re-test after FIX 1; only fix if it persists.
3. React 19 encType warning on the empty-state `<form action={addFloorPlanAction} encType="multipart/form-data">` — encType is set automatically when action is a function.
4. Upload of a real multi-page PDF lands on a 0-floor walkthrough — audit the failure paths in `home-tab-content.tsx`, `actions.ts`, `walkthroughs.ts`, and `storagePathForFloorUpload` to either find the bug or rule out each hypothesis with evidence.

Output: per-fix atomic commits + a 02-07-SUMMARY.md with hypothesis verdicts and recommended next test.
</objective>

<context>
@apps/web/src/components/tab-shell/tab-shell.tsx
@apps/web/src/components/tab-shell/tab-state.ts
@apps/web/src/components/tab-shell/restore-prompt.tsx
@apps/web/src/components/viewer/walkthrough-viewer.tsx
@apps/web/src/components/upload/home-tab-content.tsx
@apps/web/src/app/actions.ts
@apps/web/src/lib/walkthroughs.ts
@apps/web/src/lib/floor-assets.ts
@packages/shared/src/storage.ts
@.planning/phases/02-web-viewer-shell-format-support/02-PLAN-06-smoke-fixes.md
</context>

<tasks>

<task type="auto">
  <name>Task 1: Defer tab-state localStorage read until after hydration</name>
  <files>
    - apps/web/src/components/tab-shell/tab-shell.tsx
    - apps/web/src/components/tab-shell/tab-state.ts
    - apps/web/src/components/tab-shell/tab-state.test.ts
  </files>
  <action>
    - Make the SSR / first-client-render path home-only (no localStorage, no deep-link path inspection).
    - Move both the `loadTabsFromStorage()` read and the `/walkthroughs/<id>` deep-link synthesis into a `useEffect` that runs once on mount — when it finds saved walkthrough tabs, it sets a `pendingRestore` candidate and toggles `showRestorePrompt`. When it finds a deep-linked walkthrough, it injects that tab.
    - The TabState hook starts with `[home]` and `showRestorePrompt: false`. A new action `applyHydratedTabs(initialTabs)` (called from the post-mount effect) seeds the candidate + toggles the prompt as needed.
    - Move the `__walkthroughTabShellMounted` flag flip into the SAME useEffect, AFTER the storage read completes.
    - Persist effect: gate the existing `useEffect` that calls `persist()` on a `mounted` flag so the empty-default home-only state isn't written back over the saved value before restore runs.
    - Add `apps/web/src/components/tab-shell/tab-state.test.ts` mounting `useTabState([home])` and asserting the initial render returns `{ tabs: [home], activeIndex: 0, showRestorePrompt: false }` — the post-mount restore arrives via the parent's effect, not via the hook's initializer.
    - Add a docblock comment on `useTabState` describing the SSR contract.
  </action>
  <verification>
    - `npm --workspace=@walkthrough/web run typecheck && lint`
    - `cd apps/web && npx vitest run` — all tests pass; new tab-state.test.ts passes.
    - With `walkthrough.openTabIds.v1` in localStorage = `[{"kind":"home"},{"kind":"walkthrough","walkthroughId":"abc","name":"Test"}]`, a fresh load MUST NOT log a hydration error.
  </verification>
  <commit>fix(02-07): defer tab-state localStorage read until after hydration</commit>
</task>

<task type="auto">
  <name>Task 2: Drop redundant encType on Server Action form</name>
  <files>apps/web/src/components/viewer/walkthrough-viewer.tsx</files>
  <action>
    - Remove `encType="multipart/form-data"` from the empty-state `<form action={addFloorPlanAction}>`. React 19 sets encType automatically when action is a function.
    - Verify the file input still submits — the `<input type="file" name="floorPlan" />` inside `<form action={fn}>` is auto-encoded as multipart by React 19.
  </action>
  <verification>
    - `grep -n 'encType' apps/web/src/components/viewer/walkthrough-viewer.tsx` returns no matches.
    - `npm --workspace=@walkthrough/web run typecheck && lint && build`
  </verification>
  <commit>fix(02-07): drop redundant encType on Server Action form</commit>
</task>

<task type="auto">
  <name>Task 3: Audit upload error paths + add diagnostic logs + test multi-word filename</name>
  <files>
    - apps/web/src/components/upload/home-tab-content.tsx
    - apps/web/src/app/actions.ts
    - apps/web/src/app/actions.test.ts
    - apps/web/src/lib/walkthroughs.ts (read-only audit; modify only if a filter is found)
  </files>
  <action>
    - Audit `home-tab-content.tsx :: handleUpload` — confirm: (a) on `result.ok === false`, NO `walkthrough.open` event fires AND no navigation; (b) `result.reason` displays in the banner; (c) on success, `walkthrough.open` fires with the correct id; (d) dropzone resets cleanly. Add `console.error("[upload]", { ok, reason, code })` for every non-ok result so the dev console captures the failure mode.
    - Add `console.error` lines in `actions.ts` `createSignedUploadUrlAction` and `registerFloorAssetAction` rollback branches so silent rollbacks become visible in `npm run dev`.
    - Audit `getWalkthroughDetails` in `apps/web/src/lib/walkthroughs.ts` — confirm it does NOT filter floors by `active_asset_id`. The current select does `.eq("walkthrough_id", ...)` and `.is("deleted_at", null)`, no active-asset filter — leave it as-is.
    - Add a test in `actions.test.ts` that asserts `walkthroughStoragePath` (or its caller `storagePathForFloorUpload`) handles `"Collier NYC - 120 East 23rd Street.pdf"` with a percent-encoded path safe for Storage. (The shared package's `storage.test.ts` already has a `Level 1.pdf` case verifying `%20` encoding; mirror that for the multi-word case.) Place the new test in `packages/shared/src/storage.test.ts` (since that's where the production logic lives).
  </action>
  <verification>
    - `npm --workspace=@walkthrough/web run typecheck && lint && build && test`
    - `npm --workspace=@walkthrough/shared run test` — new storage.test.ts case passes.
    - `grep -n 'walkthrough.open' apps/web/src/components/upload/home-tab-content.tsx` shows only the success-branch dispatch.
  </verification>
  <commit>fix(02-07): diagnostic logs on upload failure + multi-word filename storage test</commit>
</task>

<task type="auto">
  <name>Task 4: Write SUMMARY with per-issue verdict + recommended next test</name>
  <files>.planning/phases/02-web-viewer-shell-format-support/02-07-SUMMARY.md</files>
  <action>
    - Issue 1 verbatim user quote → fix → file:line.
    - Issue 2 verbatim → cascade-vs-real-bug verdict after re-test.
    - Issue 3 verbatim warning → fix → file:line.
    - Issue 4 verbatim → A/B/C hypothesis verdict with evidence.
    - "Recommended next test" block telling the user exactly what to drop-and-upload to verify.
  </action>
  <verification>
    - SUMMARY.md committed; Plan 05 REQUIRED_MARKERS list still intact.
  </verification>
  <commit>docs(02-07): plan summary — hydration + upload fixes</commit>
</task>

</tasks>

<success_criteria>
- typecheck + lint + build + test all exit 0 after the last commit.
- Plan 05 REQUIRED_MARKERS list still passes (24/24).
- 02-07-SUMMARY.md committed under .planning/phases/02-web-viewer-shell-format-support/.
- VERIFICATION.md is NOT touched (user owns that file during the manual smoke pass).
</success_criteria>
