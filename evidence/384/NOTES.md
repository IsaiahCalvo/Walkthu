# Walkthu #384: [Tester] Walkthru: After dragging a Node, the Undo button looks greyed out even though Ctrl+Z works

Original issue: https://github.com/IsaiahCalvo/Walkthu/issues/384
State when backfilled: closed

## Steps taken

1. Sign in to Walkthru Nightly.
2. Open a walk and select a Node on the plan (here: Node 1 on Pass28 Walk QA-edit).
3. Drag the Node to a new spot with the mouse.
4. Look at the Undo button in the toolbar (the curved arrow under the walk tabs), then press Ctrl+Z.

## What went wrong

Right after the drag, the Undo button looked greyed out (node-moved.webp). Ctrl+Z still returned the Node to its earlier spot (node-move-undo.webp), and Ctrl+Shift+Z redid the move. The move, note, and photo were still there after a reload (node-moved-after-reload.png).

Walkthru Nightly `e57044c` (PR #367, ready 4:27 PM ET Nov 25). The app shows no build number.

## What it should do

After a drag, the Undo button looks available, and clicking it (or pressing Ctrl+Z) returns the Node.

## Files

- `node-moved.webp`
- `node-moved-2.webp`
- `node-move-undo.webp`
- `node-moved-after-reload.png`

These files were stored only on the shared tester/Lens machine and are now on the `qa-evidence` branch so any agent or machine with repo access can see them.
