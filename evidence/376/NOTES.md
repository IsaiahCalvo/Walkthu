# Walkthu #376: [Tester] Walkthru: After a walk is renamed, Download PDF still uses the old name

Original issue: https://github.com/IsaiahCalvo/Walkthu/issues/376
State when backfilled: open

## Steps taken

1. Sign in to Walkthru Nightly.
2. Open a walk named Pass14 Delete QA.
3. Rename the walk (here, the tab and Home list later showed “Zorvel long name test…”).
4. Choose Share > Download PDF. Also export a node CSV. Check the file names.

## What went wrong

Download PDF was still named Pass14 Delete QA (annotated).pdf. The node CSV used the new name. The Plan column in edge-wt-40nodes.csv still says Pass14 Delete QA, even though the open tab already showed “Zorvel long name t…” (edge-wt-40nodes-placed.png, edge-wt-120name.png).

This is about the file name after a rename, not the missing Node marks in the PDF (that is #369).

Walkthru Nightly `62cd15ac` (PR #366, deployed 12:54 PM ET Nov 25). Evidence was taken at about 4:24 PM ET, before Nightly moved to `e57044c` (PR #367, ready 4:27 PM ET). The app shows no build number.

## What it should do

Both downloads use the new walk name.

## Files

- `edge-wt-40nodes-placed.png`
- `edge-wt-120name.png`

These files were stored only on the shared tester/Lens machine and are now on the `qa-evidence` branch so any agent or machine with repo access can see them.
