# Walkthu #409: [Tester] Walkthru: Escape does not turn off the Node tool

Original issue: https://github.com/IsaiahCalvo/Walkthu/issues/409
State when backfilled: closed

## Steps taken

1. Sign in to Walkthru Nightly and open a walk (here: Pass149 South Amboy QA).
2. Choose the Node tool, place a node (here: a Camera), and close the node card.
3. Press Escape, then look at the tool bar and click the plan again.

## What went wrong

Escape does not drop the Node tool. After the node card is closed, the tool stays armed, so a later click can place a stray node. Only picking Select (or another tool) turns it off.

On live Walkthru Nightly `e57044c`, `useViewerToolState` in `apps/web/src/components/viewer/use-viewer-tool-state.ts` maps letter tool keys and Space-to-pan, but has no Escape handler to set the tool back to Select. The shortcuts sheet (`keyboard-shortcuts.ts`) still lists Esc as “Stop drawing or drop the pick.”

Walkthru Nightly `e57044c` (PR #367, ready 4:27 PM ET Nov 25). The app shows no build number.

Evidence (Pass 149, no secrets): `walk-nodes.webp` shows the Node tool still selected on desktop after placing nodes and closing the card.

## What it should do

Escape turns the Node tool off and returns to Select, as the keyboard shortcuts list says: “Stop drawing or drop the pick.” Closing the node card should not leave the tool armed, so a later click does not place a stray node.

## Files

- `walk-nodes.webp`

These files were stored only on the shared tester/Lens machine and are now on the `qa-evidence` branch so any agent or machine with repo access can see them.
