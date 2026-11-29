# Walkthu #424: [Tester] Walkthru: After a failed eraser save, Pen and Highlighter draw nothing

Original issue: https://github.com/IsaiahCalvo/Walkthu/issues/424
State when backfilled: closed

## Steps taken

1. Sign in to Walkthru Nightly and open a walk (here: Pass149 South Amboy QA).
2. Draw a Highlighter stroke, then use the default (partial) Eraser to cut across it, as in #423, so the cut appears and then reverts after a failed save.
3. Clean up with the toolbar Undo if the stroke is still there.
4. Click Draw, switch to Highlighter or Pen, and drag on a blank part of the plan.

## What went wrong

Drawing stayed broken for the rest of the session. Draw reopened on Eraser (the last-used tool). Switching to Highlighter (twice) and then Pen, a drag left no mark. The cursor stayed an arrow, not a crosshair. Undo and Redo stayed grey, and no readable error appeared (a small dark banner flashed at the top-centre of the canvas when Select was clicked, too small to read in the screenshot). Nodes 1–3 did not move. The plan was left with no marks. A reload was not tried in this pass.

This is a follow-on of #423, not the same report: the earlier issue is that a partial cut reverts when the save fails. Here, after that failure, new marks cannot be drawn at all.

On live Walkthru Nightly `e57044c`, `canMutate` is `ownsActiveViewer && !mutationBusy`. While a mutation is in flight, the stroke layer sets `pointer-events: none` and drops its z-index under the pin overlay (z-50), so Pen/Highlighter never receive the drag and the cursor stays an arrow, with no message. After the #423 `mutate_saved_annotations` 500 (statement timeout at 3:55:51–3:56:09 PM ET, America/New_York), there were no successful annotation writes. The only later call was another POST `/rest/v1/rpc/mutate_saved_annotations` that returned 504 after about 125 s (`origin_time` 125079 ms) at 4:02:49 PM ET — consistent with a hung follow-up save (the toolbar Undo from the cleanup) keeping `mutationBusy` true through the Pass 177 drawing attempts (~4:03 PM ET). PostgREST also logged “Thread killed by timeout manager” from 4:00:25 PM ET. An F5 should clear the busy flag; that reload is planned as a check, not done in this pass.

Walkthru Nightly `e57044c` (PR #367, ready 4:27 PM ET Nov 25). The app shows no build number.

Evidence (Pass 177, no secrets; screenshots described, not uploaded): `highlighter-no-stroke.webp` and `highlighter-retry-no-stroke.webp` (Highlighter armed, yellow 20 pt, arrow cursor, no ink), `pen-no-stroke.webp` (Pen armed, red 3 pt, same). Draw reopening on Eraser is the last-used tool, not this bug.

## What it should do

After the failed erase is rolled back (and after Undo), you can draw a new stroke. The cursor is a crosshair, and ink appears as you drag.

## Files

- `highlighter-no-stroke.webp`
- `highlighter-retry-no-stroke.webp`
- `pen-no-stroke.webp`

These files were stored only on the shared tester/Lens machine and are now on the `qa-evidence` branch so any agent or machine with repo access can see them.
