# Walkthu #388: [Tester] Walkthru: Template list row still shows the old category count until a reload

Original issue: https://github.com/IsaiahCalvo/Walkthu/issues/388
State when backfilled: open

## Steps taken

1. Sign in to Walkthru Nightly (https://walkthu-nightly.vercel.app).
2. Open Templates from the sidebar.
3. Open a template and add a category (here: on Pass30 Quokka Template-edit copy, + Add category, Bilby Sensor).
4. Compare the open template’s header count with the same template’s count in the left list, then reload.

## What went wrong

The open template header said “3 categories” and listed Quokka Sensor, Wombat Camera, and Bilby Sensor, but the left-list row still said 2 (`templates-copy-independent.png`). After a reload, the same row said 3 and showed three category dots (`templates-after-reload-copy.png`). The category itself was saved; only the list count was stale.

This is not #382 (a brief empty-state flash after Create). It is also not #380 or #359 (those are Home walk counts).

Walkthru Nightly `e57044c` (PR #367, ready 4:27:47 PM ET Nov 25), confirmed via the Vercel API (the app shows no build number on the page). About 8:53–9:00 PM ET (America/New_York), Nov 25 2026.

## What it should do

The list row’s category count updates as soon as the new category is there, matching the header.

## Files

- `templates-copy-independent.png`
- `templates-after-reload-copy.png`

These files were stored only on the shared tester/Lens machine and are now on the `qa-evidence` branch so any agent or machine with repo access can see them.
