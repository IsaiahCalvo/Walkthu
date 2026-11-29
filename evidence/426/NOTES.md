# Walkthu #426: [UI] Walkthru: on a phone the NIGHTLY badge covers the open tab's title

Original issue: https://github.com/IsaiahCalvo/Walkthu/issues/426
State when backfilled: closed

## Steps taken

1. Sign in to Walkthru Nightly.
2. Set the screen to 400px wide.
3. Open a walk so its tab is in the top bar (Home, Templates or Settings is also enough if a walk tab is open).
4. Look at the NIGHTLY badge and the tab title.

## What went wrong

On a phone-width screen, the purple NIGHTLY badge is drawn on top of the open walk tab's title. In the shot, "NIGHTLY" covers the left part of "Pass149 South Amboy QA," so the tab name is hard to read.

This is a different overlap from #372, which is the side toolbars shrinking the plan and clipping tab names for lack of width. Here the badge itself sits on the tab. At desktop 1280 the badge sits in the empty part of the tab bar and does not cover the title.

## What it should do

The badge stays off the tab title, as it does at 1280 wide. SUITE-RULES, "Test reports on looks": two things that overlap when they should not. No new UI.

## Files

- `04-templates-phone400.png`
- `05-settings-phone400.png`

These files were stored only on the shared tester/Lens machine and are now on the `qa-evidence` branch so any agent or machine with repo access can see them.
