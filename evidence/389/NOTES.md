# Walkthu #389: [Tester] Walkthru: a duplicated walk’s Home thumbnail shows no Node dots

Original issue: https://github.com/IsaiahCalvo/Walkthu/issues/389
State when backfilled: closed

## Steps taken

1. Sign in to Walkthru Nightly and go to Home.
2. Duplicate a walk whose Home thumbnail already shows Node dots (here: Pass28 Walk QA-edit, 2 Nodes, Ready, “PDF · 2 plans”).
3. Look at the new copy’s thumbnail on Home, next to the original’s, before renaming it.

## What went wrong

The new row “Pass28 Walk QA-edit (Copy)” had a bare plan thumbnail with no Node dots, while the original’s thumbnail still showed the dots (home-after-duplicate.png). Opening the copy showed both Nodes on the plan (copy-before-rename.png, copy-node1-category.png). The Home row counts were already correct (Nodes 2, Photos 1, Last edited “just now”). The thumbnail was not re-checked after the later rename to Pass44 Export QA-edit, or after a Home reload.

This is not #388 (stale template category count) and not #359 (new-walk tab and Home count).

Walkthru Nightly `e57044c` (the app shows no build number). About 9:46–9:55 PM ET (America/New_York), Nov 25 2026.

## What it should do

The copy’s thumbnail shows the same Node dots as the original, since the Nodes were copied (the row already says 2 Nodes and 1 Photo).

## Files

- `home-after-duplicate.png`
- `copy-before-rename.png`
- `copy-node1-category.png`

These files were stored only on the shared tester/Lens machine and are now on the `qa-evidence` branch so any agent or machine with repo access can see them.
