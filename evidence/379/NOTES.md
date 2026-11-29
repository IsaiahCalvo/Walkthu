# Walkthu #379: [Tester] Walkthru: Enter in the Home Rename dialog also opens the walk

Original issue: https://github.com/IsaiahCalvo/Walkthu/issues/379
State when backfilled: closed

## Steps taken

1. Sign in to Walkthru Nightly and go to Home.
2. On a walk's row (here: Pass28 Walk QA), open More actions and choose Rename….
3. Change the name to Pass28 Walk QA-edit and press Enter.

## What went wrong

The name did change in the tab and on the Home row. Pressing Enter also opened the walk (after-rename-opened-walk.png).

Walkthru Nightly `e57044c` (PR #367, ready 4:27 PM ET Nov 25). The app shows no build number.

## What it should do

Enter confirms the rename and leaves you on Home, with the row and any open tab showing the new name.

## Files

- `after-rename-opened-walk.png`

These files were stored only on the shared tester/Lens machine and are now on the `qa-evidence` branch so any agent or machine with repo access can see them.
