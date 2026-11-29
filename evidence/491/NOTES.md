# Walkthu #491: [Tester] Walkthru: a Text box loses focus after about 12 characters, so later keys fire tool shortcuts

Original issue: https://github.com/IsaiahCalvo/Walkthu/issues/491
State when backfilled: open

## Steps taken

1. Open https://walkthu-nightly.vercel.app/try (Try it with no account). Do not sign in.
2. Open a local made-up PDF (this pass: Pass254 Alpine Learning plan, kept on this device only).
3. Choose the Text tool and click once on the plan so a “Type text…” box opens (a single click now creates the box; see #488).
4. Type a made-up phrase longer than about 12 characters without clicking away (this pass: “Pass272 Camden Academy”).
5. Look at the box, the toolbar, and any toast, then Download PDF.

## What went wrong

Focus left the box after about 12 characters. The committed text was “Pass272 Camd” (12 characters), not the full “Pass272 Camden Academy”. The remaining keys fired tool shortcuts: a toast said “Nodes need an account. Sign in to use them,” and the toolbar switched away from Text (wt-text-cut-shortcuts.webp). Download PDF wrote the truncated text as /FreeText Contents (Pass272 Camd).

This is not #486 (clicking away from a Text box discards the typed text). The box stayed, and the first characters were kept. It is not #488 (a single click now creates the box). It is also not closed #378, which was the Notes panel, not a plan Text annotation.

Walkthru Nightly signed-out /try, SHA `269dd59` (the app shows no build number). Pass 272. Found by: Grok. Screenshots described, not uploaded (wt-488-single-click-textbox.webp, wt-text-cut-shortcuts.webp).

## What it should do

The text box keeps focus for the whole phrase. Keys go into the box, not to tool shortcuts, and the committed mark is the full text that was typed.

## Files

- `wt-text-cut-shortcuts.webp`
- `wt-488-single-click-textbox.webp`

These files were stored only on the shared tester/Lens machine and are now on the `qa-evidence` branch so any agent or machine with repo access can see them.
