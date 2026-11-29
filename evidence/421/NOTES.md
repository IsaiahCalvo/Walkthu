# Walkthu #421: [Tester] Walkthru: Shift-click and box select do not pick more than one Node

Original issue: https://github.com/IsaiahCalvo/Walkthu/issues/421
State when backfilled: closed

## Steps taken

1. Sign in to Walkthru Nightly and open a walk that has at least two Nodes (here: Pass149 South Amboy QA, Node 1 Camera, Node 2 Door, Node 3 Intercom).
2. Choose the Select tool. Click Node 2 once so it is picked (its card may open). Press Escape to close the card if it is open; the Node should stay picked (the command bar still shows its title).
3. Shift-click Node 1 (or Node 3).
4. Optionally also try a Rectangle Select drag around two Nodes, or a Lasso Select loop around one Node, without clicking the Nodes themselves.

## What went wrong

Shift-click acted like a plain click: it opened the Node 1 card and the command bar switched to the single Node “Node 1 · Default · South Amboy QA Template · Camera.” Node 2 was no longer the pick. There was no multi-select.

A Select-tool drag, then Rectangle Select, then Lasso Select around Nodes 2 and 3 (or Node 2 only for the lasso) also had no effect: the pins looked unselected, no card opened, and the command bar stayed empty.

A later empty-canvas click still cleared a single pick, as intended. Nothing was deleted or recategorised.

On live Walkthru Nightly `e57044c`, node multi-select is promised and is wired in the pin layer (`MARQUEE_SELECTION_REPLACED`, rectangle/lasso modes of the Select tool). A Node click in `pin.tsx` does not look at Shift or Alt: it always dispatches `POPUP_OPENED`, which replaces the pick with that one Node and opens its card.

This is not #409 (Escape not dropping the Node tool). Rectangle Select and Lasso Select are modes of the Select tool (both can show pressed at once); they are not markup-only tools.

Walkthru Nightly `e57044c` (the app shows no build number). Tested Nov 26 2026, about 3:35–3:42 PM ET (America/New_York), on Pass149 South Amboy QA. Screenshots described, not uploaded: `marquee-add-or-subtract.webp` (Shift-click opened the Node 1 card and the single-node command bar) and `marquee-node2-3.webp` / `rect-select-node2-3.webp` / `lasso-node2.webp` (after box or lasso drags, no Nodes picked).

## What it should do

Shift-click adds the second Node to the pick, as the keyboard shortcuts list says: “Add to the pick.” The first Node stays picked. A Rectangle or Lasso drag around Nodes also picks those Nodes (“Pick every node and annotation” is also listed, under Ctrl/Cmd+A).

## Files

- `marquee-add-or-subtract.webp`
- `marquee-node2-3.webp`
- `rect-select-node2-3.webp`
- `lasso-node2.webp`

These files were stored only on the shared tester/Lens machine and are now on the `qa-evidence` branch so any agent or machine with repo access can see them.
