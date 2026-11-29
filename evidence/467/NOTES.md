# Walkthu #467: [UI] Walkthru: long template names are cut off and the tooltip does not show the full name

Original issue: https://github.com/IsaiahCalvo/Walkthu/issues/467
State when backfilled: open

## Steps taken

1. Sign in to Walkthru Nightly.
2. Set the window to 390×844 (phone).
3. Open Templates and open a template with a long name (here: Retest 349 Nightly Template).
4. Look at the heading, then hover or tap it.

## What went wrong

On the template detail screen, a long template name is cut off in the heading (here: "Retest 349 Nightly T…"; Tester also saw "South Amboy QA T…"). Hovering the heading only shows "Double-click to rename template", so the full name cannot be seen without starting a rename.

This is not #372 (closed): that issue is the walk-viewer side toolbars cutting off the plan and clipping tab names. It is not #404, which is the editor not scrolling into view; that issue called out a truncated heading only as already covered by #372.

## What it should do

The full name wraps, or it shows on hover or tap, without having to rename the template. No new UI.

## Files

- `template-title-390.png`

These files were stored only on the shared tester/Lens machine and are now on the `qa-evidence` branch so any agent or machine with repo access can see them.
