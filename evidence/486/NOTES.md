# Walkthu #486: [Tester] Walkthru: clicking away from a Text box discards the typed text

Original issue: https://github.com/IsaiahCalvo/Walkthu/issues/486
State when backfilled: open

## Steps taken

1. Open https://walkthru.tools/try (Try it with no account). Do not sign in.
2. Open a local made-up PDF (this pass: Pass254 Alpine Learning plan, kept on this device only).
3. Open Text tools and choose the Text tool.
4. Click once inside a room (here: Classroom A). A “Type text…” box opens with focus (aria-label “Text annotation”).
5. Type a made-up word (here: Pass254).
6. Click a blank part of the sheet, as if to finish the box.
7. Repeat steps 3–5, then press Ctrl+Enter.

## What went wrong

Clicking the blank sheet threw the box and the typed text away. Nothing was placed, and there was no warning. The same text committed when it was typed again and finished with Ctrl+Enter; that mark stayed on Classroom A after a reload, and Download PDF wrote it as /FreeText Contents (Pass254).

This is not the intended commit path. In 269dd59 the Text box’s `onBlur` handler commits when the trimmed value is non-empty, and Ctrl+Enter is implemented as `currentTarget.blur()` so it uses that same path. Escape clears the draft and does not commit. A click on the plan while the Text tool is still armed does `preventDefault()` and replaces the draft with a new empty box at the click (`kind: "text"`, `value: ""`) before blur runs, so the commit handler sees an empty or already-replaced draft and discards the typed text.

Pass 254’s “Text box didn’t place” was the same thing (click-away or Escape). No existing open issue turned up for this.

Walkthru signed-out /try on walkthru.tools, Pass 255. Found by: Grok. Screenshots described, not uploaded (wt-text-lost-after-click-away, wt-text-typed-before-commit, wt-textbox-desktop).

## What it should do

Clicking away from a box that already has text commits it, the same way Ctrl+Enter does. (Or, if click-away is meant to cancel, a warning before the typed text is thrown away.)

## Files

- `wt-text-lost-after-click-away.webp`
- `wt-text-typed-before-commit.webp`
- `wt-textbox-desktop.webp`

These files were stored only on the shared tester/Lens machine and are now on the `qa-evidence` branch so any agent or machine with repo access can see them.
