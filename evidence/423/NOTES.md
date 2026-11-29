# Walkthu #423: [Tester] Walkthru: A partial eraser cut on a highlighter stroke reverts after a few seconds

Original issue: https://github.com/IsaiahCalvo/Walkthu/issues/423
State when backfilled: closed

## Steps taken

1. Sign in to Walkthru Nightly and open a walk (here: Pass149 South Amboy QA).
2. Choose Draw → Highlighter (yellow, 20 pt) and draw one short stroke on a blank part of the plan.
3. Choose Eraser. Leave the default mode (partial). Drag a short pass across the middle of the stroke, then release and wait a few seconds without pressing Undo.

## What went wrong

The drag split the stroke into two pieces (after-erase.webp). A short time later, with no further input, the two pieces rejoined into the original whole stroke (erase-reverted-2s.webp). The erase did not stick. Nodes 1–3 did not move. No Issue Plot / no Start.

On live Walkthru Nightly `e57044c`, the split is applied optimistically (`setAnnotationPatch` after the partial-erase preview), then `mutateSavedAnnotationsAction` saves it. Around this pass (~3:55 PM ET, America/New_York), POST `/rest/v1/rpc/mutate_saved_annotations` ran for about 20 s (`origin_time` 20013 ms) and returned 500. Postgres canceled the statement with timeout 57014 at 3:56:09 PM ET. The client rolls the optimistic cut back when that mutation fails, which matches the stroke coming back whole. This was the only 500 on that RPC since 7:00 AM ET today (7 other calls were 200).

Walkthru Nightly `e57044c` (PR #367, ready 4:27 PM ET Nov 25). The app shows no build number.

Evidence (Pass 176, no secrets; screenshots described, not uploaded): `after-erase.webp` (stroke in two pieces), `erase-reverted-2s.webp` (stroke whole again; Undo and Redo both enabled). The later cleanup undo is a separate issue (#422).

## What it should do

The cut stays: the highlighter stroke remains in two pieces.

## Files

- `after-erase.webp`
- `after-erase-2.webp`
- `after-erase-3.webp`
- `erase-reverted-2s.webp`

These files were stored only on the shared tester/Lens machine and are now on the `qa-evidence` branch so any agent or machine with repo access can see them.
