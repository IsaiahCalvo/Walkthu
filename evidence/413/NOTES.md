# Walkthu #413: [UI] Walkthru: on a phone the Node card runs into the floating tool dock and covers the settings gear

Original issue: https://github.com/IsaiahCalvo/Walkthu/issues/413
State when backfilled: closed

## Steps taken

1. Sign in to Walkthru Nightly and set a phone-size screen (about 400px wide).
2. Open a walk that has Nodes (for example "Pass149 South Amboy QA").
3. Tap Node 3 (right side of the plan).

## What went wrong

On a phone-size screen, tapping a Node opens its card, and the card's right edge runs into the floating tool dock on the right. The dock's top button (the settings gear) is covered by the card. Seen twice.

This is a different problem from #372 (side toolbars cutting off the plan and clipping tab names) and #370 (the Node details panel header hidden under the top bar). Node card placement was fixed in PR 366 to stay inside the view and off the Node; this adds the rule "and off the other floating controls".

## What it should do

The Node card stays off the Node and off the tool dock, as the suite rule for the card says ("slide to stay inside the view and off the Node", Survey's placement rule). SUITE-RULES, "Test reports on looks": two things that collide when they should not. No new UI.

## Files

- `08-phone-node-card-overlaps-dock.png`
- `09-phone-node-card-overlap-zoom.png`

These files were stored only on the shared tester/Lens machine and are now on the `qa-evidence` branch so any agent or machine with repo access can see them.
