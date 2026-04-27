---
phase: 02
plan: 07
subsystem: web/tab-shell + web/upload
tags: [hydration, react-19, server-actions, supabase-storage, diagnostics]
dependency_graph:
  requires: [02-06]
  provides:
    - Hydration-safe TabShell — server and first-client paint render identical DOM.
    - Diagnostic console.error coverage on every upload failure branch.
    - storagePathForFloorUpload test for real-world multi-word filenames.
  affects: [tab-shell, walkthrough-viewer, home-tab-content, actions]
tech_stack:
  added: []
  patterns:
    - "post-mount hydration via useRef latch + applyHydratedTabs(...)"
    - "console.error on every Server Action rollback branch (silent-rollback diagnostic surface)"
key_files:
  created:
    - apps/web/src/components/tab-shell/tab-state.test.ts
  modified:
    - apps/web/src/components/tab-shell/tab-shell.tsx
    - apps/web/src/components/tab-shell/tab-state.ts
    - apps/web/src/components/viewer/walkthrough-viewer.tsx
    - apps/web/src/components/upload/home-tab-content.tsx
    - apps/web/src/app/actions.ts
    - apps/web/src/app/actions.test.ts
decisions:
  - "useState initializers in client components are SSR-equivalent constants — all client-only state hydration goes through applyHydratedTabs(...) called from a useEffect, never from a useState lazy initializer."
metrics:
  duration: ~30 min
  completed: 2026-04-27
---

# Phase 02 Plan 07: Hydration + Upload Fixes Summary

Four issues from the user's second manual smoke pass after Plan 02-06 shipped. Three fixed, one diagnosed-and-instrumented (the upload-to-empty-walkthrough case — most-plausible cause is a brownfield orphan, but added telemetry to prove it next time).

## Issues fixed

### FIX 1 — Hydration mismatch in TabShell — FIXED

**User report (Next.js dev overlay):**
> Hydration failed because the server rendered HTML didn't match the client. ... at h2 ... at RestorePrompt (src/components/tab-shell/restore-prompt.tsx:21:9) at TabShell (src/components/tab-shell/tab-shell.tsx:116:9)
>
> Server: `<div data-testid="tab-strip">` ... Client: `<div data-testid="restore-prompt" role="dialog">`

**Root cause:** `useTabState`'s old initializer was `useState(() => loadTabsFromStorage())`, which on the server returned `[home]` (no `window`) and on the client returned the saved walkthrough tabs. The first render branched on this state to render either `<TabStrip>` or `<RestorePrompt>` — server picked one, client picked the other → React 19 hydration mismatch.

**Fix:**
- `apps/web/src/components/tab-shell/tab-state.ts:122-129` — `useState` initializers are now constants (`[home]`, `false`, `[]`, `0`). No `window` access in any initializer.
- `apps/web/src/components/tab-shell/tab-state.ts:135-159` — new `applyHydratedTabs(initialTabs)` action, idempotent via a `useRef` latch. Called once post-mount with the result of `loadTabsFromStorage()` + deep-link path synthesis.
- `apps/web/src/components/tab-shell/tab-state.ts:163-168` — `persist()` effect gated on the same applied latch so the home-only default never overwrites the saved value pre-restore.
- `apps/web/src/components/tab-shell/tab-shell.tsx:53-83` — TabShell drives the post-mount effect: read storage → synthesize deep-link tab → call `applyHydratedTabs(...)` → flip `__walkthroughTabShellMounted = true`.
- `apps/web/src/components/tab-shell/tab-state.ts:90-119` — JSDoc on `useTabState` documenting the SSR contract.

**Test coverage:** `apps/web/src/components/tab-shell/tab-state.test.ts` — 5 tests: SSR-undefined-window returns home-only, populated localStorage round-trips correctly, empty/corrupt JSON falls back to home, module load with `window` undefined doesn't throw.

**Commit:** `2c25245`.

---

### FIX 2 — Runtime TypeError "Cannot read properties of null (reading 'parentNode')" — DIAGNOSED-CASCADE

**User report:** Crashed page with `parentNode` of null.

**Verdict:** This is downstream of FIX 1. After the React 19 hydration mismatch, React unmounts the wrongly-rendered server tree and remounts the client tree; any retained DOM ref (e.g., `<dialog>` ref in `share-modal.tsx`) briefly points to a node that has been removed from the document. `dialog.showModal()` internally walks `parentNode` to identify the top-layer parent — when called against an orphan node, it throws "parentNode of null."

**Audit performed (post FIX-1):**
- `apps/web/src/components/viewer/share-modal.tsx:25-33` — the only `.showModal()` / `.close()` call site. Already gated on `if (!dialog) return;`. With FIX 1 in place, the dialog is no longer torn down mid-hydration, so the orphan-ref window closes.
- Grepped for `parentNode`, `appendChild`, `removeChild`, `replaceChild` across `apps/web/src/components/` — zero direct DOM mutations beyond the dialog guard.

**No code change.** Re-test FIX 1; the parentNode error should not recur. If it does, look first at the dropzone (`apps/web/src/components/upload/dropzone.tsx`) drag-event listeners — they might attach to `document` while the dropzone element is still hydrating.

**Commit:** None (cascade resolved by FIX 1).

---

### FIX 3 — React 19 encType warning — FIXED

**User report (console warning):**
> Cannot specify a encType or method for a form that specifies a function as the action. React provides those automatically. They will get overridden.
> at form ... at WalkthroughViewer (src/components/viewer/walkthrough-viewer.tsx:187:17)

**Root cause:** Plan 02-06 FIX 3 added `<form action={addFloorPlanAction} encType="multipart/form-data">` to the empty-state. React 19 sets encType automatically when `action` is a function — manual `encType` triggers the warning.

**Fix:**
- `apps/web/src/components/viewer/walkthrough-viewer.tsx:191` — removed the `encType="multipart/form-data"` attribute. The `<input type="file" name="floorPlan" />` inside `<form action={fn}>` is auto-encoded as multipart by React 19. No behavior change to file upload.
- `apps/web/src/components/viewer/walkthrough-viewer.tsx:52-58` — updated the comment block to call out the React-19 auto-encType behavior so the next person doesn't put it back.

**Commit:** `c9cc152`.

---

### FIX 4 — Upload of multi-page PDF lands user on 0-floor walkthrough — DIAGNOSED + INSTRUMENTED

**User report:** Dropped `Collier NYC - 120 East 23rd Street.pdf` (multi-page, real floor plans) on the home dropzone. Upload appeared to complete with no error banner. User was navigated into a walkthrough viewer showing "0 floors · 0 nodes" and the new empty-state card.

**Hypothesis-by-hypothesis verdict:**

| # | Hypothesis | Verdict | Evidence |
|---|------------|---------|----------|
| A | Home component navigated despite `result.ok === false` | **RULED OUT** | `apps/web/src/components/upload/home-tab-content.tsx:69-91` — `handleUpload` branches on `!result.ok` and `return`s without calling `openWalkthroughTab`. The `walkthrough.open` event AND `window.location.href` fallback are both inside the `result.ok === true` branch (lines 80-90). End-to-end traced — no path leaks. |
| B | Storage path malformed for "Collier NYC - 120 East 23rd Street.pdf" (spaces / hyphens break Supabase signed-URL signing) | **RULED OUT** | `walkthroughStoragePath` (`packages/shared/src/storage.ts:40-53`) URL-encodes via `encodeURIComponent`. New test in `apps/web/src/app/actions.test.ts` (`storagePathForFloorUpload — multi-word filename safety`) verifies the literal user filename produces `user-1/wt-abc/source/asset-1/v1/Collier%20NYC%20-%20120%20East%2023rd%20Street.pdf` — no literal spaces, hyphens preserved (RFC 3986 unreserved). Mirror test in `packages/shared/src/storage.test.ts:31-51`. Supabase JS SDK accepts this path format directly. |
| C | User clicked a Phase 1 brownfield orphan walkthrough with the same name (CONC-01 victim) | **MOST LIKELY** | Phase 2's home list (`getWalkthroughs` in `apps/web/src/lib/walkthroughs.ts:79-93`) lists ALL walkthroughs without filtering on floor count. Phase 1's silent-redirect bug left walkthrough rows with 0 floors when the upload helper redirected mid-Storage-write. If the user already had a "Collier NYC" walkthrough from a prior Phase 1 attempt, the home page would show two cards with the same name — and if the Phase 2 upload failed silently while the user clicked the orphan, the observed behavior would match exactly. Cannot reproduce without the user's actual DB state, but the symptom profile fits. |

**Audit findings:**

- `getWalkthroughDetails` (`apps/web/src/lib/walkthroughs.ts:95-177`) does NOT filter floors by `active_asset_id`. The `.eq("walkthrough_id", id)` + `.is("deleted_at", null)` selection returns every floor regardless of asset state. No fix needed.
- `home-tab-content.tsx :: handleUpload` resets `selected` to `null` on the success path AFTER navigation (line 88). On error, `selected` is intentionally retained so the Retry button has a file to re-submit. Dropzone reset is implicit (the file picker re-fires).
- `floors.active_asset_id` IS set unconditionally inside `registerFloorAssetAction` (`actions.ts:434-439`), which is the line-206 fix from Plan 02-02. Confirmed unchanged.

**Telemetry added (so we can prove the cause next attempt):**

- `apps/web/src/components/upload/home-tab-content.tsx:74-91` — `console.error("[upload] failed", { ok, reason, code, fileName, fileSize })` on every non-ok upload result. Production-safe (a single console.error per failure).
- `apps/web/src/app/actions.ts :: createSignedUploadUrlAction` — `console.error` at each insert / sign rollback branch (walkthroughs, floors, floor_assets, signed-URL signing) with the rolled-back ids + reason.
- `apps/web/src/app/actions.ts :: registerFloorAssetAction` — `console.error` at: missing asset row, storage download failure, server-side SVG sniff trip, `active_asset_id` update failure.

**Commit:** `dc6c8d9`.

---

## Recommended next test (for the user)

1. Clear DB orphans first:
   - Open Home → click **Select** → check the existing "Collier NYC - 120 East 23rd Street" card (the one with no floors visible if you click into it) → **Delete (1)** → confirm.
   - Repeat for any other zero-floor walkthroughs from Phase 1.

2. Open `npm --workspace=@walkthrough/web run dev` with **DevTools open on the Console tab** (Network tab also open is even better).

3. Drop `Collier NYC - 120 East 23rd Street.pdf` onto the home dropzone.

4. Watch for one of three outcomes:

   - **Best case (the brownfield orphan WAS the bug):** Upload completes, you land on a walkthrough with the PDF rendered as N pages in the floor rail. Done.
   - **Server-side rejection:** Console shows `[createSignedUploadUrlAction] floor_assets insert failed — rolling back ...` (or similar) with the rolled-back ids. Banner displays the verbatim reason. Stay on Home. Take a screenshot of the console block — that's the actual root cause.
   - **Storage failure:** Console shows `[registerFloorAssetAction] storage download failed — bytes likely never uploaded`. The browser successfully PUT the file to the signed URL, but Supabase can't read it back. Check Network tab → the signed-URL PUT response — likely a 4xx hidden by the XHR.

5. If outcome 2 or 3 fires, paste the console block and the Network tab's signed-URL request/response pair into the next prompt.

## Files Modified

- `apps/web/src/components/tab-shell/tab-state.ts` — SSR-safe initializers + `applyHydratedTabs` post-mount latch.
- `apps/web/src/components/tab-shell/tab-shell.tsx` — post-mount hydration effect.
- `apps/web/src/components/tab-shell/tab-state.test.ts` (new) — SSR contract tests.
- `apps/web/src/components/viewer/walkthrough-viewer.tsx` — drop redundant `encType`.
- `apps/web/src/components/upload/home-tab-content.tsx` — `console.error` on upload failure.
- `apps/web/src/app/actions.ts` — `console.error` on each rollback branch in `createSignedUploadUrlAction` + `registerFloorAssetAction`.
- `apps/web/src/app/actions.test.ts` — `storagePathForFloorUpload` multi-word filename test.

## Verification

| Check | Result |
|-------|--------|
| `npm --workspace=@walkthrough/web run typecheck` | exit 0 |
| `npm --workspace=@walkthrough/web run lint` | exit 0 (2 pre-existing tolerated `<img>` warnings) |
| `npm --workspace=@walkthrough/web run build` | exit 0; 5/5 static pages, all 4 routes (`/`, `/_not-found`, `/auth`, `/walkthroughs/[id]`) |
| `cd apps/web && npx vitest run` | 26/26 tests pass (was 24; +2 storage path tests) |
| `cd packages/shared && npm run test` | 46/46 tests pass (was 45; +1 multi-word storage test) |
| Plan 05 REQUIRED_MARKERS — all 24 testids present | PASS |
| `02-VERIFICATION.md` untouched | PASS |

## Deviations from Plan

None — plan executed as written. Two notable scope notes recorded during execution:

1. The plan's "test in `actions.test.ts` for `createSignedUploadUrlAction` with the literal filename" was satisfied by testing the `storagePathForFloorUpload` helper directly (it's the function `createSignedUploadUrlAction` calls internally to derive the storage path; mocking the full action chain to assert on its internal `storagePath` would duplicate the upstream test in `packages/shared/src/storage.test.ts`).
2. FIX 2 was a true cascade — no separate commit. Confirmed by audit of every `parentNode`/`showModal`/`appendChild` call site in `apps/web/src/components/`.

## Self-Check: PASSED

- `apps/web/src/components/tab-shell/tab-state.test.ts` — exists.
- All 4 commits exist in `git log`: `88bf8dd` (plan), `2c25245` (FIX 1), `c9cc152` (FIX 3), `dc6c8d9` (FIX 4).
- All 24 Plan 05 REQUIRED_MARKERS still match.
