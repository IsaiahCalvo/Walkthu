# Walkthu #425: [Tester] Walkthru: Toolbar Undo can hide a stroke that a reload brings back

Original issue: https://github.com/IsaiahCalvo/Walkthu/issues/425
State when backfilled: closed

## Steps taken

1. Sign in to Walkthru Nightly and open a walk (here: Pass149 South Amboy QA).
2. Draw a Highlighter stroke, then use the default (partial) Eraser so the cut appears and reverts after a failed save, as in #423.
3. Click the toolbar Undo once so the stroke disappears from the plan. Do not reload yet.
4. Press F5 once and wait for the plan to paint.

## What went wrong

After the toolbar Undo, the plan looked clean (no marks) for the rest of the session, including through the later drawing-blocked period in #424. One F5 at about 4:09 PM ET (America/New_York) brought the same yellow 20 pt highlighter stroke back in the Multi-purpose room. Undo and Redo were grey after the reload, so there was no undo step left to replay. Pen and the whole-stroke Eraser were not retested; the visible rollback was a stop.

This is not the same report as #423 or #424. In #423 a failed erase save rolls the cut back in the UI, so the client matches the server. Here the failed undo left the UI showing the stroke gone while the server kept it. #424 is that drawing is blocked while that hung save holds `mutationBusy`; an F5 should clear the busy flag. This pass did not retest drawing.

On the shared project, the leftover mark is the Pass 176 highlighter (created 3:55:12 PM ET, still no `deleted_at`). The Pass 175 highlighter (created 3:46:40 PM ET) was deleted at 3:46:52 PM ET and did not come back. Pass 177 drew nothing. After the 3:55:51 PM ET `mutate_saved_annotations` 500, the only later call of that RPC was the 504 at 4:02:49 PM ET (~125 s, `origin_time` 125079 ms), consistent with the cleanup Undo. There was no successful write after that, so `deleted_at` was never set. After the F5, GET `/rest/v1/annotations` returned 200 starting at 4:09:00 PM ET and the living row was painted.

Walkthru Nightly `e57044c` (PR #367, ready 4:27 PM ET Nov 25). The app shows no build number.

Evidence (Pass 178, no secrets; screenshots described, not uploaded): `f5-loading.webp` and `after-f5.webp` (yellow 20 pt highlighter already on the Multi-purpose room after the reload; Select active; Undo and Redo grey; Nodes 1–3 unmoved).

## What it should do

The stroke stays gone after the reload. If the undo save failed, the stroke should come back on the plan immediately (the client rolls back) so the UI matches the server.

## Files

- `f5-loading.webp`
- `after-f5.webp`
- `after-f5-2.webp`
- `after-f5-3.webp`
- `after-f5-4.webp`
- `after-f5-5.webp`

These files were stored only on the shared tester/Lens machine and are now on the `qa-evidence` branch so any agent or machine with repo access can see them.
