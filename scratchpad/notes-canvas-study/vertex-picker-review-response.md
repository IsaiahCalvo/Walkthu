# Focused Opus review response

Reviewed by Claude Code Opus 5.5 at medium reasoning. See vertex-picker-opus-review.txt for the independent critique.

Applied:

- Draft Undo removes a vertex; draft Redo is blocked. Snapshots exclude the preview SVG.
- Picker dismissal presses cannot add draft points. Empty-canvas dismissal still uses Survey's shared rules.
- Placement and drawing use one stroke-dependent inset, including thick lines.
- Draft presses cannot move, resize, check, or edit the blocks beneath the draft.
- Enter respects focused buttons. Escape returns picker focus to its opener.
- Touch closure uses a larger target and a close-point highlight.
- Armed tools show a start hint and Done/Cancel controls.
- The six initial labels fit at 375/390px; the prior 65px rule was overriding the new widths. Labels now use 10px.
- Polyline offers Cloud and its bump setting in the same menu as Polygon.
- Preview uses the chosen color, width, opacity and dash; a cloud contour is built at finish.
- Leaving the canvas clears the pending preview segment.

Checked against the real Survey call site:

- AppShell's annotation picker at lines 3160–3182 passes Fill then Border. It uses Match fill for the Border grid's first cell and Transparent otherwise. It does not pass minOpacity. The annotation paint resolver at lines 142–191 keeps one of Fill/Border visible for Rectangle, Ellipse and Polygon. This host now follows that rule. Making minOpacity=1 or suppressing Transparent for open lines would change Survey's behavior.
- The rainbow plus trigger follows the owner's earlier explicit request; it stays a rainbow plus for Shapes.
- Choosing another tool cancels the unfinished draft. A draft is temporary until Done, Enter, double-click, or first-point closure.

This is a prototype update. Browser checks establish prototype behavior, not production integration. Full npm run verify stopped at missing vitest in this checkout.

## Opus follow-up

Opus reported no remaining blocker. Its touch-release finding was fixed: window-level pointer release now clears pinch state, including a release over Done/Cancel. A fresh touch check verified that drawing resumes. Canvas presses focus the canvas so Enter finishes a draft; Enter on Cancel still cancels. New screenshots show the draft closing highlight and the actual picker opened from a completed Polygon, including the Border grid Match-fill cell.
