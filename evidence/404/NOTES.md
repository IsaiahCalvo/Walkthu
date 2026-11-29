# Walkthu #404: [Tester] Walkthru: On a phone, opening a template does not scroll the editor into view

Original issue: https://github.com/IsaiahCalvo/Walkthu/issues/404
State when backfilled: open

## Steps taken

1. Sign in to Walkthru Nightly.
2. Set the browser to iPhone 16 width (393x852).
3. Open Home > Templates when the list is long enough to fill the screen (here: 8 templates).
4. Open a template from the list (here: South Amboy QA Template, then Pass99 Template QA).
5. Look at what is on screen without scrolling.

## What went wrong

The editor opens below the full template list, and the page does not scroll to it. With 8 rows, only the editor heading peeks at the bottom of the viewport (here, truncated as “South Amboy QA Tem…”), so you have to scroll down to find the editor. After scrolling, Pass99 Template QA showed its category (Pass99 Cat) and appearance panel as expected. No existing template was edited.

The truncated heading itself is already covered by #372 and is not this bug.

Walkthru Nightly `e57044c` (verified via Vercel; the app shows no build number). Found in Pass 100. Screenshots described, not uploaded (address bar was visible).

## What it should do

The template editor (name, categories, and appearance) scrolls into view so a phone user can see and use it after opening the template.

These files were stored only on the shared tester/Lens machine and are now on the `qa-evidence` branch so any agent or machine with repo access can see them.

## Recapture review

These Pass 100 shots were not named in the original issue. templates-phone.webp shows the template editor cut off at the bottom of the phone viewport after the 8-row list; pass99-template-phone.webp is the same screen after reaching a template editor. Address bars show only walkthu-nightly.vercel.app (no secrets).
