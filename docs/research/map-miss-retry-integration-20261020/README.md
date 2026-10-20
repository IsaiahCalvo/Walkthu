# Bounded map retry integration

The captured moving-camera case lost a map on one RANSAC support rejection despite retaining all76 mapped feature IDs. The next two actual frames preserve those IDs. A prospectively fixed retry policy produces one additional genuinely solved PnP pose, then explicitly returns no pose on the second support rejection. This is not sustained walking qualification.

Canonical original source now provides separate opt-in tracker and plan-session factories. Legacy factories retain their prior behavior. A retry keeps only private map associations, clears pending landmark birth history, and permits at most two extra observed attempts within1000ms of a real successful PnP pose. Failed calculations return no pose, current ticket or projection. First-ever PnP failure, feature turnover, bad clocks, expiry and exhausted retry remain terminal. No solver threshold changes.

The21 combined canonical/default/new plan controls pass (NodeTAP14.544873s). Independent source audit found no blocking defect. Its registered-gap test specificity note was addressed: a previously valid projected point demonstrably disappears, and the previous ticket is rejected specifically as stale. The4 strengthened plan cases pass again (8.906576s). Original controls and exact hashes are retained beside this file; no pixels or phone accuracy claim follows.

Browser kernel/runtime have not yet selected the new factory. A separately frozen continuation of the same captured map is bounded to30following frames,2original source seconds or first terminal loss, whichever first, to assess availability before another actual browser run. Geometry gates, clocks, feature identities and uncertainty remain unchanged. The phone lab, QR and production remain untouched.
