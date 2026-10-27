# iPad Safari keyboard and rotation

Checked October 27, 2026 in iPadOS 26.5 Safari on the 11-inch iPad Air M4 simulator.
The device uses 820 × 1180 points, with a 2× display. These are simulator results;
physical iPad behavior is not verified.

The live site opened, but Safari had no Walkthru sign-in. Editor checks used the
current local source at `/dev/notes-workspace`, with synthetic notes and a local
save adapter. Test-only fixture controls were hidden, retaining 44 points above
the viewer to match the live document tab row. No browser profile, cookies or
credentials were copied.

## Results

| Check | Result |
| --- | --- |
| Native two-finger pinch on canvas | Canvas 70 → 145%; Notes unchanged; page scale 1 |
| Native two-finger pinch on Notes | Notes 100 → 171%; canvas 145%; page scale 1 |
| Portrait keyboard | Visible viewport 820 × 711; caret and formatting controls fit above keyboard |
| Rotate to landscape with keyboard open | Visible viewport 1180 × 266; same edit host, caret and text; zoom remains 145% / 171% |
| Rotate back to portrait with keyboard open | Rail restores, keyboard stays open, caret stays visible; zoom remains 145% / 171% |
| Dismiss keyboard in landscape | Rail restores; keyboard stays closed; zoom is unchanged |
| Bottom controls, keyboard closed | Lowest control ends at 659 points within a rail ending at 667; 20-point bottom safe area |
| Type with on-screen keyboard | 20 native key taps; 192 sampled frames; zero toolbar mutations, hidden frames or remounts; test insertions removed |

Keyboard testing found a collapsed Notes editing area and an offscreen caret in
landscape. Notes now expands within the space above a short software keyboard,
uses one row for its tool groups, then returns to the rail. The editor stays
mounted. Caret reveal follows the final host size and accounts for Safari's
keyboard scroll without counting the pan twice. Non-scrolling viewer wrappers
use `overflow: clip` so focus cannot scroll their contents.

`VITEST_MAX_WORKERS=1 npm run verify:lint` passed: 3,095 web tests in 414 files,
134 shared tests, 172 mobile tests, Notes engine regressions, lint, all type checks,
production builds and the client bundle audit. The final keyboard/bounds tests
and hook lint check also passed after the last hook edit.

Agent access remains browser-only. These changes depend on the mounted editor,
native focus and viewport; no agent catalog, server permission or database change
is needed. Authenticated live Notes testing in the simulator still needs sign-in.
