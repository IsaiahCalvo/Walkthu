# Walkthu #489: [Tester] Walkthru: Right-click and the mark bar's ⋮ open no context menu on /try

Original issue: https://github.com/IsaiahCalvo/Walkthu/issues/489
State when backfilled: open

## Steps taken

1. Open https://walkthu-nightly.vercel.app/try. Do not sign in.
2. Open a local made-up PDF (this pass: Pass265 Collier NYC, kept on this device only).
3. Draw a rectangle, then click it with Select so the inspector says “1 annotation selected · Rectangle” and the floating mark bar is showing.
4. Right-click the selected mark.
5. Click the ⋮ (More) button on the floating bar.

## What went wrong

Right-click opened no menu. The selection and floating bar stayed (wt-440-rightclick.webp). Clicking the ⋮ (More) button deselected the mark and closed the bar, still with no menu (wt-440-kebab.webp). This happened with real desktop clicks, on two tries (Pass 267 and Pass 268).

This is not the wording or structure issue in #440. That report started from a right-click that already opened a text-only menu. PR #457 (Fixes #440) is in the current Nightly SHA `269dd59` (22 commits ahead of the #457 merge `16e8ee5e`, 0 behind). The code still has `CanvasContextMenu` and a More action on the selection quick bar. Nothing in #440, #457, or the tester guide says signed-out /try should omit that menu. The inspector and floating bar themselves do appear on /try.

Walkthru Nightly signed-out /try, expected SHA `269dd59` (the app shows no build number). Pass 268. Screenshots described, not uploaded.

## What it should do

Right-click opens the mark context menu (the menu #440 and PR #457 updated to match Survey: a top icon row of Duplicate, Cut, Copy, Paste, Delete, then Copy format, Paste format, and the rest). The ⋮ (More) button on the floating bar opens the same menu. The mark stays selected.

## Files

- `wt-440-rightclick.webp`
- `wt-440-rightclick-2.webp`
- `wt-440-kebab.webp`

These files were stored only on the shared tester/Lens machine and are now on the `qa-evidence` branch so any agent or machine with repo access can see them.
