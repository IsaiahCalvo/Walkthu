# Walkthu #405: [Tester] Walkthru: On a phone, walk-tab close, rename-template pencil, and User menu are smaller than 44px

Original issue: https://github.com/IsaiahCalvo/Walkthu/issues/405
State when backfilled: open

## Steps taken

1. Sign in to Walkthru Nightly.
2. Set the browser to iPhone 16 width (393x852).
3. Open Home > Templates, with at least one walk tab open in the tab strip.
4. Open a template so its rename pencil is on screen (scroll if needed).
5. Measure the walk-tab close buttons, the Rename template pencil, and the User menu control in the DOM.

## What went wrong

The DOM boxes are well under that size: walk-tab close buttons are 17x17, and the Rename template pencil and the User menu are 24x24. This pass did not record a missed tap; the sizes themselves feel tight on a phone, especially the 17x17 close buttons next to the tab names.

Walkthru Nightly `e57044c` (verified via Vercel; the app shows no build number). Found in Pass 100 on the Templates page at 393x852. Screenshots described, not uploaded (address bar was visible).

## What it should do

Frequent phone controls are large enough to tap comfortably, around the 44px touch guideline.

These files were stored only on the shared tester/Lens machine and are now on the `qa-evidence` branch so any agent or machine with repo access can see them.

## Recapture review

These Pass 100 shots were not named in the original issue. They show the walk-tab close, Rename-template pencil, and User menu at phone width. Address bars show only walkthu-nightly.vercel.app (no secrets).
