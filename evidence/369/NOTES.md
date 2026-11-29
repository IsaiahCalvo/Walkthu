# Walkthu #369: [Tester] Walkthru: Download PDF shows only the floor plan, with no Nodes

Original issue: https://github.com/IsaiahCalvo/Walkthu/issues/369
State when backfilled: closed

## Steps taken

1. Sign in to Walkthru Nightly.
2. Open a walk that has Nodes with Categories and Building, Wing, and Floor set (here: Pass14 South Amboy Chain; Building Zephyr Hall, Wing North, Floor Level 1; Camera, Door, and Intercom Nodes).
3. Choose Share > Download PDF. Open the downloaded file (here: Pass14 South Amboy Chain (annotated).pdf).

## What went wrong

The PDF is only the bare floor plan (room labels such as LOBBY 101). There are no Node markers, names, categories, or Building / Wing / Floor. The file has one page, no PDF annotations, and pdftotext shows only the plan title and room names (wt-annotated.pdf, wt-annotated-1.png).

The Nodes are in the walk: Share > a node CSV lists all three with Category and Zephyr Hall / North / Level 1 (wt-nodes.csv). Walkthru Nightly `62cd15ac` (PR #366, deployed 12:54 PM ET Nov 25). The app shows no build number.

## What it should do

The PDF includes the floor plan plus the Node markers, names, categories, and Building / Wing / Floor.

## Files

- `wt-annotated.pdf`
- `wt-annotated-1.png`

These files were stored only on the shared tester/Lens machine and are now on the `qa-evidence` branch so any agent or machine with repo access can see them.
