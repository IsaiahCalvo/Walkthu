# Walkthu #487: [Tester] Walkthru: switching to device mode hides page marks and kills the Text tool until a reload

Original issue: https://github.com/IsaiahCalvo/Walkthu/issues/487
State when backfilled: open

## Steps taken

1. Open https://walkthru.tools/try on desktop (here: 1280×800). Do not sign in.
2. Open a local made-up PDF that already has marks on page 1 (this pass: Pass254 Alpine Learning plan, with a rectangle, 45° and 90° measures, and a “Pass254” text box on Classroom A).
3. Confirm the marks are visible on page 1.
4. Switch that same open tab into Chrome DevTools device mode at 390×844 (do not reload yet).
5. Look at page 1, then try the Text tool (click or drag inside Classroom A).
6. Reload the tab while still in device mode, and look at page 1 again.

## What went wrong

After the live switch into device mode, page 1’s marks were gone: the rectangle, both angle labels, and the Pass254 text were not on the visible plan. The two PDF sheets themselves were still drawn. Text tool clicks and a drag inside Classroom A did nothing (no new box). A reload in device mode brought every mark back.

This looks like a resize/remount miss, not lost data: the marks were still in the on-device file and reappeared after reload with no other change.

In 269dd59 the page overlay keeps a pixel size `B` from a ResizeObserver on the page parent, updates a transform on `window` `resize` plus a MutationObserver on ancestor `style` up to `[data-testid="viewer-viewport"]`, and uses an IntersectionObserver against that viewport (rootMargin 900px) that can hide the overlay when `isIntersecting` is false. A live container resize can leave the markup overlay or hit-testing out of sync until a remount.

Not the same as the Text-box click-away discard (filed separately). No existing open issue turned up for marks vanishing on resize.

Walkthru signed-out /try on walkthru.tools, Pass 255. Found by: Grok. Screenshots described, not uploaded (wt-phone-marks-hidden-after-resize, wt-phone-after-reload-marks-back, wt-phone-text-drag-no-box).

## What it should do

The marks stay on the plan after the viewport is resized, and the Text tool still places a box. A live resize is a real action (rotating a phone), not only a DevTools trick.

## Files

- `wt-phone-marks-hidden-after-resize.webp`
- `wt-phone-after-reload-marks-back.webp`
- `wt-phone-text-drag-no-box.webp`

These files were stored only on the shared tester/Lens machine and are now on the `qa-evidence` branch so any agent or machine with repo access can see them.
