# Walkthu #412: [UI] Walkthru: Share dialog shows the link count twice and Create link looks disabled

Original issue: https://github.com/IsaiahCalvo/Walkthu/issues/412
State when backfilled: closed

## Steps taken

1. Sign in to Walkthru Nightly, 400px wide.
2. On Home, open a walk's "..." menu > Share...
3. Stay on the Public link tab with no links created.

## What went wrong

In the Share walkthrough dialog (Public link tab) two small things read badly:
1. The count is said twice: the list heading says "Active links (0)" and the footer says "0 active links" at the same time.
2. "Create link" is drawn in a dim, muted orange that looks the same as a disabled button, but it can be clicked. The suite states rule says a disabled control is dimmed ink with no hover or press, so an enabled button should not look dimmed.

## What it should do

- Show the count once.
- "Create link" should use the app's normal coloured-button look (the same orange as the Upload button on Home), so it reads as clickable. SUITE-RULES, "The states" (Disabled = dimmed ink; Coloured button states). No new UI.

## Files

- `14-phone-share-dialog.webp`

These files were stored only on the shared tester/Lens machine and are now on the `qa-evidence` branch so any agent or machine with repo access can see them.
