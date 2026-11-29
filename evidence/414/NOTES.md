# Walkthu #414: [UI] Walkthru: clicking the green sync dot opens nothing (Survey's chip shows details on click)

Original issue: https://github.com/IsaiahCalvo/Walkthu/issues/414
State when backfilled: closed

## Steps taken

1. Sign in to Walkthru Nightly and open any walk.
2. Hover the green dot at the bottom of the left rail: tooltip "Up to date".
3. Click the dot: nothing opens.

## What went wrong

At the foot of the left rail there is a green dot. Hovering it shows the tooltip "Up to date" (good, that is the narrow-rail rule). Clicking it does nothing: no card, no details.

## What it should do

SUITE-RULES, "Menu text and save status": the save status copies Survey's sync chip, "a dot and a short word, with the details on click. Where there is no room for the word, the dot shows alone and the word is its tooltip." So the dot should open the details on click, as Survey's chip does. Same finding as the Plot green dot (see the Plot issue filed with this one). No new UI: copy Survey's chip details.

## Files

- `04-sync-dot-tooltip-desktop.png`
- `05-sync-dot-click-opens-nothing-desktop.png`

These files were stored only on the shared tester/Lens machine and are now on the `qa-evidence` branch so any agent or machine with repo access can see them.
