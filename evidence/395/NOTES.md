# Walkthu #395: [Tester] Walkthru: After a reload, the Node card shows an empty audio state before the saved clip appears

Original issue: https://github.com/IsaiahCalvo/Walkthu/issues/395
State when backfilled: open

## Steps taken

1. Sign in to Walkthru Nightly (https://walkthu-nightly.vercel.app) with the Grok tester login (`outside-tester-grok@example.com`).
2. Open a walk that already has a Node with a saved audio clip (here: Pass53 Walk Edit, Numbat Door, a 3-second uploaded tone).
3. Reload the walk (F5), then immediately click the Node and open the Audio tab.

## What went wrong

For about 3 seconds after the reload, the Audio tab shows the empty-state text “Start a walkthrough to attach audio to this node.” There is no spinner or other loading indicator, so it looks as if the clip is gone. After a few more seconds the saved player appears (here: 00:00/00:03, 1/1). The clip was not lost.

Pass 58 saw the same pattern on this Node’s Notes tab in a long-open tab: the Notes tab opened with no editor and no saved text (“Numbat note one”). After a reload, the editor and the note were both there. A later three-try repro (open Share, press Escape, open the card, check Notes) came back normal all three times, so that blank Notes view was likely this same late load, not a separate bug.

This is not #382 (a brief “Create a template to get started” flash on the Templates pane) and not the closed #361 (upload feedback when adding audio).

Walkthru Nightly `e57044c` (the app shows no build number). Tested Nov 25 2026, about 11:17–11:22 PM ET (America/New_York), on Pass53 Walk Edit. Screenshots described, not uploaded: `node-audio-loading-empty.png` (Audio tab selected, Record / Upload / Timestamp, empty-state text, no clip and no spinner) and `node-audio-after-reload.png` (same card a few seconds later with the 00:03 clip at 1/1).

## What it should do

The card shows a short loading state, or it waits until the saved clip is ready. It does not show the empty-state copy that is meant for a Node with no audio.

## Files

- `node-audio-loading-empty.png`
- `node-audio-after-reload.png`

These files were stored only on the shared tester/Lens machine and are now on the `qa-evidence` branch so any agent or machine with repo access can see them.
