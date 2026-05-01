# Handoff — End of session 2026-04-30

**Branch:** `codex/audio-transcription-mvp` (HEAD: `4704322`).
**Master:** at `3ee9d6f` — only Tracks A/B/C are on master. Tracks D/E/F + the share-links split-fix + the staleTimes fix are AHEAD of master on the codex branch alongside Codex's transcription work.

## What shipped this session

| SHA       | Commit                                                                  | Branch  |
|-----------|-------------------------------------------------------------------------|---------|
| `cc144db` | feat(home): split-color "Walk"/"through" brand mark on home topbar       | master  |
| `a6a213c` | chore(phase-6): RLS perf rewrite + advisor CI + coord backfill           | master  |
| `3ee9d6f` | feat(05-01): audio lifecycle scaffolding + Start Walkthrough button      | master  |
| `130b429` | feat(view-08): floor-plan canvas pen + highlighter (annotations table)   | codex   |
| `cdad06c` | feat(share-01/02): public share links with expiry + read-only viewer    | codex   |
| `56e194d` | feat(05-02): playback timeline + per-node audio range UI                 | codex   |
| `57f546f` | fix(share): split share-links into server + browser-safe halves          | codex   |
| `4704322` | fix(viewer): cache walkthrough route on tab switch (staleTimes)          | codex   |

Plus migrations applied to the linked Supabase project:
- `20260430195800_audio_lifecycle` (Track B — actually ALTERed pre-existing audio_recordings/audio_ranges)
- `20260430200000_rls_perf_rewrite` (Track C)
- `20260430200100_coord_convention_backfill` (Track C)
- `20260430210000_share_links` (Track F — share_links table + SECURITY DEFINER RPC)
- `20260430213000_canvas_annotations` (Track E — annotations table)

## What you need to test in the next session

Start the dev server (`cd apps/web && npm run dev`), then walk these in order. Diagnostic console seams are in place (Ctrl+Shift+L dump). They get stripped at the next phase close.

### 1. Tab switch reload bug — should be fixed

**Test:** Open a walkthrough → switch to Home tab → switch back to the walkthrough tab.
**Expected:** Walkthrough surfaces instantly (no spinner, no PDF re-rasterize). Pins stay where they were, popups stay open.
**If it still reloads:** the `experimental.staleTimes` config in `apps/web/next.config.ts` may need a higher value or Next 16 may have changed the API name; report back with the symptom.

### 2. Split-color logo (Track A)

**Test:** Visit Home page.
**Expected:** Topbar reads "Walk" in default text color and "through" in accent blue (`var(--accent)` = `#3b82f6`).

### 3. Audio lifecycle + Start Walkthrough button (Track B)

**Test:** Open any walkthrough. Click the "Start Walkthrough" button on the top bar.
**Expected:**
- Button toggles to "Stop Walkthrough" (red) with a pulsing red recording dot.
- A row exists in `public.audio_recordings` with `started_at` set, `ended_at` null.
- Click again → button reverts; row gets `ended_at` + `duration_ms` populated.
- Refresh the page mid-recording → state reflects the active recording (idempotent fetch).

**No actual audio bytes are captured on web yet** — that's mobile capture (Phase 4, blocked on iPhone signing decision). This is just the lifecycle plumbing.

### 4. Phase 6 server work (Track C)

Mostly invisible — should NOT regress anything.

**Test:**
- Open a walkthrough that has shared invitees (if any) → still works.
- Browse pins → no spurious pins floating in the bottom-right corner (CONC-04 zeroed out legacy `(50,50)` placeholder pins).

**To activate the advisor CI workflow:** in GitHub → Settings → Secrets and variables → Actions, add:
- `SUPABASE_PROJECT_REF` (your project ref, e.g. `xxxxxxxxxxxxx`)
- `SUPABASE_ACCESS_TOKEN` (generate at https://supabase.com/dashboard/account/tokens)

Without these the workflow will fail on PRs with a clear "missing secret" error.

### 5. Floor-plan pen + highlighter (Track E)

**Test:** In a walkthrough, click the pen tool in the floating toolbar → draw a stroke directly on the floor plan canvas.
**Expected:** Stroke renders as solid black line. Refresh the page → stroke persists (it's in `public.annotations`).
**Test:** Switch to highlighter → draw → expect translucent yellow strokes.
**Test:** Switch to eraser → click on a stroke → it disappears (soft-deleted).

Diagnostic seams: `[draw:canvas:tool-active]`, `[draw:canvas:stroke-start]`, `[draw:canvas:stroke-end]`, `[draw:canvas:stroke-saved]`, `[draw:canvas:erase-clicked]`, `[draw:canvas:hydrate]`.

### 6. Public share links (Track F + share-links split fix)

**Test:** In the viewer top bar → click Share → in the modal, switch to the Public link section → choose "7 days" → click Create.
**Expected:** Modal shows a copy-able URL like `https://your-domain/shared/<32-char-token>`. View count = 0.
**Test:** Open the URL in an incognito window.
**Expected:** Walkthrough renders in read-only mode — toolbar shows only Select/Pan and Zoom; no place-node, no recording toggle, no share button. Pins clickable but popups are read-only (no edit, no delete). Banner at top says "Read-only share view — created [date], expires [date]".
**Test:** Back in the owner window → revoke the link → reload the incognito tab → 404.

Diagnostic seams: `[share:link-created]`, `[share:link-revoked]`, `[share:public-resolve-attempt|success|not-found|expired]`, `[share:readonly-mutation-blocked]`.

**Known limitation:** without `SUPABASE_SERVICE_ROLE_KEY` configured server-side, the public read-only viewer may show only walkthrough header (not nodes/media). Track F flagged this as `SHARE-03` for a follow-up SECURITY DEFINER bundle RPC.

### 7. Playback timeline + per-node audio range UI (Track D)

**Important:** without real audio bytes, the playback timeline can only render "No audio recorded yet" placeholders. To smoke-test playback you'd need to manually upload an audio file via the existing pin-audio path and patch a row in `audio_recordings` to point `storage_path` at it. **Probably skip this test unless you want to manually backfill.**

What you CAN test on the per-node range UI side:
- Start a walkthrough recording (Track B button).
- Open a pin's popup → Audio tab → click "Mark Audio Range" → wait a few seconds → click again to close the range.
- Expected: a chip appears showing `0:03 → 0:08 ✕` (or whatever timestamps).
- Tap the ✕ → chip disappears (soft-delete).

Diagnostic seams: `[playback:start|pause|seek|tick|node-enter|node-leave|signed-url-fetched|signed-url-failed]`, `[audio-range:open|close|saved|save-failed|deleted|chip-clicked]`.

### 8. share-links split fix (build error fix)

**Already verified by tsc + vitest 188/188 green.** Just confirms `npm run dev` and `npm run build` both succeed without the `next/headers` Pages Router error.

## What was deliberately NOT done (or punted)

- **iPhone EAS dev client** — the free Apple ID Personal Team doesn't bridge to EAS's Apple Developer Portal API. Plan 04-01 (`3a64ed0`) is the runbook; the user borrowed a Mac and bootstrapped the team but EAS still rejects. Real options: pay $99/year, build on the Mac and sideload via AltStore (weekly Mac dance), or pivot to Android.
- **Codex's transcription work** is on the same `codex/audio-transcription-mvp` branch. Track D's playback timeline anticipates a transcript scroll surface but we didn't wire it because Codex owned the schema/ingest side. Reconcile in next session.
- **Action items extraction, templates** — Codex is doing those (separate branches `codex/templates-mvp` and possibly more).

## Branch reconciliation needed in the next session

`master` is at `3ee9d6f`. Five commits live ahead on `codex/audio-transcription-mvp`:

```
4704322 fix(viewer): cache walkthrough route on tab switch
57f546f fix(share): split share-links into server + browser-safe halves
56e194d feat(05-02): playback timeline + per-node audio range UI
cdad06c feat(share-01/02): public share links with expiry
130b429 feat(view-08): floor-plan canvas pen + highlighter
```

Codex's transcription commits live on the same branch. Once Codex finishes:
1. Decide whether to merge the whole codex branch into master, OR
2. Cherry-pick only the five commits above onto master and let Codex's branch land separately.

Cherry-pick is cleaner if you want to review Codex's work as its own PR. Merge is simpler if you trust the whole branch.

## Followup: lift viewer out of route into always-mounted TabShell (HIGH PRIORITY)

The `staleTimes` fix at `4704322` shortened the route refetch but did NOT prevent the React tree from unmounting. User confirmed: switching Home → walkthrough → Home → walkthrough still wipes zoom level + scroll position + open popups + drag-just-placed pin focus, etc. Their explicit ask: "It shouldn't refresh at all. If I were to scroll in that tab or zoom in and then go back to the home and go back, it should remember exactly where I was, my zoom."

The fix is architectural, not config:

1. Move the heavy `<WalkthroughViewer>` mount OUT of `apps/web/src/app/walkthroughs/[id]/page.tsx` and INTO `apps/web/src/components/tab-shell/tab-shell.tsx` (which is rendered in the root layout and never unmounts).
2. TabShell holds an array of `{walkthroughId, walkthroughDetails}` for every open tab. Render ALL of them simultaneously; only the active tab is `display: block`, the rest are `display: none` (NOT conditionally rendered — the React tree must stay alive).
3. The `/walkthroughs/[id]/page.tsx` route becomes a thin trigger: it fetches walkthrough details server-side, dispatches a `walkthrough.open` event with the data, and renders nothing (or a tiny loading placeholder for the brief moment before TabShell mounts the viewer). The page's job is just to put the right tab in focus + carry the URL.
4. Closing a tab in TabShell removes it from the array (component unmounts at that point — that's intentional, freeing memory).

Edge cases to handle:
- Cold-load with `/walkthroughs/<id>` URL: TabShell needs to seed itself with that one tab + active state on first render.
- Multiple browser tabs / sessions: existing tab-state localStorage already handles this; just make sure the new mount-in-TabShell flow doesn't duplicate.
- Heavy memory: 5 walkthroughs each with a multi-page PDF kept mounted is meaningful RAM. Maybe cap to ~3 mounted, evict LRU. v2 concern; ignore for first cut.
- The page route currently calls `getWalkthroughDetails` server-side and passes details as props. After the move, TabShell will need to call the same lib helper from a Server Component context (or expose a Server Action).

Estimated scope: ~200 lines across `tab-shell.tsx`, `walkthroughs/[id]/page.tsx`, `walkthrough-viewer.tsx` (no internal changes — just where it mounts), `tab-state.ts` (extend tab payload to carry full walkthrough details). Re-verify all 188 vitest tests + add a tab-shell remount test ("switching tabs does not unmount the viewer").

Stopgap if the user wants something now: persist zoom + scroll + open popup ids to sessionStorage and restore on remount. Brief flash, but most state preserved. ~30 min. Skipped this session per user choice.

## Working tree state

DIRTY — many uncommitted edits across `apps/web/src/components/viewer/pin-layer/` and elsewhere. These pre-date this session (user's intentional in-progress edits) and were preserved through every track. **Do NOT stash, reset, or `git checkout --` them — they're load-bearing for ongoing UI tweaks.**

## Tests + build state at session end

- `npx tsc --noEmit` — clean.
- `npx vitest run` — 188/188 green.
- `npm run build` — not run end-to-end this session; the share-links split fix was the last build-blocker. User reported `next/headers` error before the fix; fix is at `57f546f`. Verify build clean in next session before merging to master.
- Supabase migrations on remote — synced through `20260430213000_canvas_annotations`.

## Diagnostic seam prefixes (Ctrl+Shift+L dump filters)

- `[upload:*]`, `[media-action:*]` — Phase 03.5 media upload path (still in place from earlier sessions).
- `[playback:*]`, `[audio-range:*]` — Track D.
- `[draw:canvas:*]` — Track E.
- `[share:*]` — Track F.

All of these will be stripped at the next phase close (Plan 10 pattern for the prior phase). Keep them in for the upcoming manual walk.
