# Walkthu #403: [Tester] Walkthru: Home thumbnail stays landscape after a page is rotated

Original issue: https://github.com/IsaiahCalvo/Walkthu/issues/403
State when backfilled: closed

## Steps taken

1. Sign in to Walkthru Nightly (https://walkthu-nightly.vercel.app) with the Grok tester login (`outside-tester-grok@example.com`).
2. On Home, Duplicate a walk whose first page is a landscape floor PDF (here: Pass53 Walk Edit), and rename the copy (here: Pass77 Page QA).
3. Open the copy. In the Pages rail, open page 1's “…” menu and choose Rotate right. Confirm the open page and the rail thumbnail turn portrait.
4. Reload the walk, confirm page 1 is still portrait, then go back to Home and look at the copy’s thumbnail.

## What went wrong

After the reload, the walk itself still showed page 1 in portrait (after-reload.png), but the Home thumbnail for Pass77 Page QA was still the original landscape preview (home-after.png), same as the unrotated original Pass53 Walk Edit row next to it.

This is not #389 (a duplicated walk’s Home thumbnail missing Node dots). The copy also still had no Node dots, which is #389; the new problem is that the Home preview itself did not pick up the rotation.

Walkthru Nightly `e57044c` (the app shows no build number). About 1:03–1:05 AM ET (America/New_York), Nov 26 2026.

## What it should do

The Home thumbnail for the walk matches the rotated page 1 (portrait), the same way the Pages rail thumbnail does.

## Files

- `after-reload.png`
- `after-reload-2.png`
- `after-reload-3.png`
- `after-reload-4.png`
- `home-after.png`

These files were stored only on the shared tester/Lens machine and are now on the `qa-evidence` branch so any agent or machine with repo access can see them.
