# Page-link focus design QA

Final result: **passed for the selected page-link controls and development
integration scope**. Production viewer activation/persistence and full-app
verification remain unproven; see the [implementation and validation report](docs/research/page-link-focus-integration.md).

## Inputs and comparison state

The selected input is the revised first concept,
`exec-86515f89-4206-48d4-91aa-b35f1a9ac4dd.png`, not the earlier large-button
concept. A copy is preserved at
`docs/research/page-link-focus/selected-reference.png`, SHA256
`c2672b52535a296cf55928f87902a60663c3d08140f4866bb36407c2bdf9ca4b`.

Reference and rendered selected-state capture are both 1504×1046 at scale 1.
Both show a page with its left picker open, a selected candidate whose opposite
edge is occupied, muted existing connections, idle hidden scrollbars and the
primary replacement-review action. The render uses Page 3 → Page 1 (right edge
occupied by Page 2); the illustrative reference uses different sample numbers.
The exact render is `docs/research/page-link-focus/selected-desktop.png`.
Both images were visually inspected together through the image tool.

## Fidelity checks

| Surface | Result |
| --- | --- |
| Tool placement | Actual viewer toolbar slot directly after Pin, with active coral Link state; existing chrome and tool semantics retained. |
| Page focus | Neighboring pages fade and become inert; one aspect-preserving page fits measured space. No fixed 25% zoom assumption. |
| Edge controls | Four light 28px visible circles, 44px hit areas; occupied edges show page numbers. No bulky white discs. |
| Picker hierarchy | Anchored dark panel, directional heading, search, actual fixture thumbnails, muted neighbor captions, occupied-edge color, explicit review action. |
| Scrolling | No permanent track. Survey-derived 5px overlay wakes during scrolling, holds 600ms, fades 200ms; final idle capture has no thumb. |
| Narrow layout | At 390×844 the picker becomes a bottom sheet without covering the page controls; list/footer stay bounded and the document has no horizontal overflow. |

Intentional differences: the existing synthetic document input is landscape
720×480, whereas the generated reference depicts a fictional portrait plan.
Provided plans must retain their own orientation/aspect; no walls or plan art
were invented to force a pixel match. The pre-existing `PlanArt` SVG is a
controlled test document, not newly authored replacement UI artwork or customer
data. The actual `ViewerToolbar` and its typography/chrome are reused instead of
recreating a full fictional application frame. There are six fixture pages,
not the illustrative 24. The picker reserves non-overlapping space instead of
overlaying an important drawing region; mobile uses a sheet. Full-image pixel
equality is therefore not the acceptance criterion for this integration.

## Issues found and corrected

- Repeated long disabled reasons and low opacity obscured the list: concise
  captions now retain full accessible reasons and readable muted labels.
- Conditional measured roots failed on readonly/missing-page transitions:
  a persistent root and regression checks now preserve container measurement.
- Moving to replacement review removed the focused action: explicit focus
  transfer keeps Escape working and returns focus to the opening edge.
- Initial server-rendered clicks could precede handlers: client readiness gates
  disable actions until hydration completes.
- Completed-action notice text peeked out behind the phone picker: visual
  notices move to assistive-only presentation while the picker is open.
- Other tool selection and Escape from toolbar now exit the demo's Link mode.

No unresolved blocking issue was identified in this reviewed visual scope.
Screenshots do not qualify production PDF rendering, actual touch/VoiceOver,
long-list performance or device sensors. One early combined-run timeout was not
reproduced in the final runs; it remains disclosed in the implementation report.
The initial rendering and final 1504×1046/390×844 captures were inspected; checks
include measured control bounds, focus, reciprocal edits and reduced motion.
The final source and evidence hashes are in the committed validation manifest.
