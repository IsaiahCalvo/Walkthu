# Walkthu #483: [Tester] Walkthru: after undoing an erase, further Undo does not remove the original stroke

Original issue: https://github.com/IsaiahCalvo/Walkthu/issues/483
State when backfilled: open

## Steps taken

1. Open https://walkthru.tools/try (Try it with no account). Do not sign in.
2. Load a local made-up 2-sheet PDF (this pass: pass237-madeup-2sheet.pdf, kept on this device only).
3. Draw one made-up red 3 pt Basic pen stroke on a blank part of T-01.
4. Choose the Eraser (20 pt, partial) and drag across the middle of the stroke so it is cut into two pieces, then release.
5. Press Undo once (toolbar button). The stroke comes back in one piece.
6. Press Undo again (toolbar button), then Ctrl+Z, then the toolbar button again.

## What went wrong

After the first Undo, the stroke was whole again. Further Undo (button and Ctrl+Z) did nothing: the stroke stayed. The Undo button still looked enabled, and Redo was enabled too. The made-up stroke was left in this browser-only /try file.

This is not #422 (Ctrl+Z right after a signed-in Highlighter create, while the save gate is busy), #423 (a signed-in erase that reverted by itself after a failed server save), or #425 (toolbar Undo hiding a stroke that a reload brought back).

Plausible cause in the current undo / erase history code (`apps/web/src/lib/device-walkthrough/model.ts`, `annotation-history-mutation.ts`, `use-undo-stack.ts`, `use-annotation-history-actions.ts`):
- A /try file is a device walkthrough: creates and erases save in the browser and go on the shared `ViewerHistory` stack.
- A partial erase is one `update` of the same annotation (`handlePartialErase` → `commitSavedStrokeMutation`). `applyAnnotationMutation` increments `revision` on every update and refuses a later operation whose `expectedRevision` does not match ("Annotation changed. Refresh and try again.").
- The create step is committed with undo = `delete` at the original revision (here, 1). Only the step just replayed is renewed (`renewHistoryCommand`). After the erase (revision 2) and a successful first Undo of that erase (revision 3), the older create step still says `expectedRevision: 1`.
- The second Undo therefore applies a delete at revision 1 against a mark that is now at revision 3, the local mutate fails, the optimistic delete is rolled back (the stroke stays), and `useUndoStack` puts the failed step back on `past`. `canUndo` stays true (`past.length > 0`) and `canRedo` stays true (the erase is still in `future`), which matches the buttons still looking enabled.

Walkthru signed-out /try on walkthru.tools, Pass 247. Found by: Grok. Screenshot described, not uploaded (b-undo-stuck-and-479.webp).

## What it should do

The second Undo removes the original pen stroke, leaving the plan clear.

## Files

- `pass237-madeup-2sheet.pdf`
- `b-undo-stuck-and-479.webp`

These files were stored only on the shared tester/Lens machine and are now on the `qa-evidence` branch so any agent or machine with repo access can see them.
