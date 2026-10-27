# Survey behavior checks

Use the deployed Survey app and a disposable synthetic document in each app.
Check the deployed commit before and after a release. Tests support these checks;
they do not replace real pointer, keyboard, hover, reload and save behavior.

Keep Walkthru colors, pins, its own pinned tools and Notes/Media/Audio/Summary.
Exclude Spaces, Layers, Survey mode and Survey pinned-tool code.

| Flow | Live acceptance check |
| --- | --- |
| Curved line and arrow | Bend a line off centre. Move each end separately. The visible bend and the other end stay fixed throughout the drag and after saving. Compare the visible handle, not the stored curve through-point. |
| Consecutive edits | Bend a saved line, then immediately move an end while the first save is pending. Repeat in Select and Pan. Both edits show at once and survive reload. Undo restores each drag separately. |
| Endpoint snapping | Shift locks to 45-degree steps. Other native endpoints attract the dragged end. Alt and the snapping preference control the magnet. A collapsed drag keeps Survey's four PDF-point minimum length. |
| Polygon and polyline | Grab a corner off centre; it moves by pointer travel without jumping under the pointer. Check Shift, endpoint magnets, insertion, corner/edge menus, deletion minimums, Escape and double-click bounding-box mode. |
| Selection modes | With no mark selected, Box/Lasso/Text modes appear to the right of the group icons. With a picked mark, its group tools appear there. Check Pan, Select and Text Select paths separately for saved and imported marks. |
| Marked PDF text | In Text Select, drag across words with saved or imported highlight, underline, strike-through, squiggle or link marks. The native text range and markup menu must appear as in Survey. Check shape selection and edit handles separately. |
| Toolbar motion | Record Draw/Shapes/Text/Select swaps and fast reversals. Shared icons morph in place. Extra icons grow/shrink. Formatting crossfades at its final anchor. No blank flash, selected box or leftover animation copy remains. |
| Narrow toolbar | Check the actual in-app split-pane width as well as a wide window. Line must receive its own click, never Pin. Tools and actions must not overlap. Formatting stays under the group icons, not the whole scrolling row. Keep animation copies visible while morphing. |
| Tab hover | Hover a truncated and an untruncated name. Check the full-name label, initial wait, warm hover, size, viewport clamp, press dismissal and switching tabs. Re-hover after a layout change before judging a stale anchor. |
| PDF startup | Reload and watch the first visible page, skeleton and handles. Rails and top chrome appear first. The first PDF frame is centred and usable; retain the skeleton until interaction is ready. Check any worker error against a fresh load. |
| Persistence | Confirm saves, reload, and repeat the specific gesture. Do not infer persistence from a rendered preview or a success badge alone. |

Record the observed mismatch before changing code. Reuse Survey's geometry and
interaction code through the versioned source manifest. Adapt storage, revisions
and permissions to Walkthru instead of replacing its data model.

For cold-load checks, use the same synthetic PDF and starting tool in both apps.
Disable the test tab's HTTP cache, then repeat at normal CPU speed and with a
four-times CPU slowdown. Keep sign-in and document storage intact. Observe page
bounds, ancestor visibility, painted pixels, text and input readiness on each
animation frame; hidden layout changes are not visible centering failures.
Measure from navigation to the first visible, usable PDF, then select a mark
at once. Restore CPU speed and cache settings after the check. A recording that
ends while the loading cover is still up cannot prove the first-frame result.

Survey mounts native form controls alongside its raster work. Keep that work
parallel in Walkthru too. The opening cover still waits for the raster, forms,
imported marks, text, pin and stroke surfaces, and a stable fitted position.
Starting forms after raster paint adds a second wait, especially on slower CPUs.

For geometry saves, keep the latest local drag visible while earlier saves finish.
Advance revisions only from our confirmed writes. A conflict stops dependent
queued edits and restores confirmed geometry. Keep one Undo entry for each drag.

Run `npm run verify` and `npm run verify:lint` as required by AGENTS.md, then repeat
the affected live flows on the released commit. If local PostgreSQL test startup
hits time limits under load, reduce Vitest concurrency and rerun the full check;
do not remove assertions or increase timeouts to obtain a pass.

Remove only marks created for the current check. Restore any changed tool-set
preferences. Keep customer documents out of the test path and shared evidence.
