# Walkthu #422: [Tester] Walkthru: Ctrl+Z right after a Highlighter stroke does not remove it

Original issue: https://github.com/IsaiahCalvo/Walkthu/issues/422
State when backfilled: closed

## Steps taken

1. Sign in to Walkthru Nightly and open a walk (here: Pass149 South Amboy QA).
2. Choose Draw → Highlighter (yellow, 20 pt), draw one short stroke on a blank part of the plan, and release.
3. Immediately press Ctrl+Z once, then look at the toolbar Undo arrow.

## What went wrong

The stroke stayed on the plan. After that Ctrl+Z, the toolbar Undo arrow became enabled (it had been grey while the stroke was visible). Clicking the toolbar Undo button once then removed the stroke. Nodes 1–3 did not move. Redo was not pressed.

This is not the same as #384. Keyboard and toolbar share one `ViewerHistoryProvider` stack (they are not on different stacks), and the first Ctrl+Z does not commit the stroke. On live Walkthru Nightly `e57044c`, a new mark is shown as soon as the pointer is released (`addOptimisticAnnotation`), but the undo step is only committed in `onCreateConfirmed` after `createAnnotationAction` succeeds. While that save holds the mutation gate, `useUndoStack.replay` returns immediately (`gate.isBusy()`), so Ctrl+Z is a no-op. The button lighting up after Ctrl+Z is the delayed commit arriving, not Ctrl+Z itself committing. #384 is the other side of the same timeline: the button can stay grey after a step is already undoable (Ctrl+Z works).

Walkthru Nightly `e57044c` (PR #367, ready 4:27 PM ET Nov 25). The app shows no build number.

Evidence (Pass 175, no secrets; screenshots described, not uploaded): `highlighter-stroke.webp` (yellow 20 pt stroke on the plan, Undo still grey), `after-ctrlz.webp` (stroke still there, Undo now enabled), `highlighter-undone.webp` (stroke gone after the toolbar Undo click, Redo enabled).

## What it should do

The first Ctrl+Z removes the highlighter stroke, as it did for a Pen stroke in the same session.

## Files

- `highlighter-stroke.webp`
- `highlighter-stroke-2.webp`
- `highlighter-stroke-3.webp`
- `after-ctrlz.webp`
- `after-ctrlz-2.webp`
- `highlighter-undone.webp`

These files were stored only on the shared tester/Lens machine and are now on the `qa-evidence` branch so any agent or machine with repo access can see them.
