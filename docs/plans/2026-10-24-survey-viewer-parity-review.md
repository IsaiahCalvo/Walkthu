# Survey viewer port review

Base: deployed Walkthru 1f796db16443301b2175aedac3bc46c580245193.
Reference: deployed Survey 4f3abfb7dc7c75627ac8bae408f42d15162350ac.
Branch: codex/survey-viewer-parity. Deployment is outside this change.

An independent whole-branch review examined the approved plan, copied source, host adapters and integration call paths. All material findings were addressed and rechecked:

- Scrollbars, wheel edges and Pan spring start/release now use the same open-rail band as fit and drag.
- Native PDF text wrappers and blank pin-overlay areas pass pointer input through; actual pins stay active. Capture-safe blank-page click-away preserves pin popup dismissal without dismissing on pan/text drags.
- Empty or unusable PDF tabs consume queued downloads and show an error. Async export failures show outside the closed menu, anchored to the rail footer.
- Pan hit checks use live saved/imported mark geometry, including delayed metadata. Text markup keeps native text selection. A native text press remains selectable through its drag.
- Rotation snapping uses the mark's final stored orientation, including already-rotated shapes and text.
- The canvas calls the actual Survey canvas/page menu builders for Select all on page and Paste in place.
- PDF cache trimming now receives the real document and source index; mounted pages remain protected and excess off-screen pages clean up.
- Readonly Notes blocks writes and editing, including drawing controls; normal owner editing stays enabled.

The last read-only review found no remaining material defect in the paths examined. Browser proof and test results are recorded in docs/survey-parity-audit.md. These checks do not establish full Survey application-feature parity, live authenticated export/rename/save, WebKit or physical-device behavior. Measurement/calibration tools, pin/imported/group snapping are not added. Spaces, Survey mode and Layers remain excluded; existing Walkthru pins and pinned tools remain.
