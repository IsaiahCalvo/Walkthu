# iPad Safari keyboard and rotation

Checked October 27, 2026 in iPadOS 26.5 Safari on the 11-inch iPad Air M4 simulator.
The device uses 820 × 1180 points, with a 2× display. These are simulator results;
physical iPad behavior is not verified.

Authenticated live checks passed on `https://walkthru.tools`, deployment
`dpl_PppQBxbKnLrmSpmSvJhZijEE1NtB`, source commit
`622d96aa2f5922e759a65111cc3e4a02aa7a33d7`.
With the owner's approval, created a normal QA account and a synthetic two-page
PDF owned by that account. Safari signed in through the site's normal password
form. No personal browser profile, cookies or credentials were copied. No access
policy or schema was changed. Credentials remain in a protected local file,
outside the repository.

## Live results

| Check | Result |
| --- | --- |
| Native two-finger pinch on canvas | Canvas 54 → 102%; Notes stayed 100%; Safari page scale stayed 1 |
| Native two-finger pinch on Notes | Notes 100 → 188%; canvas stayed 102%; Safari page scale stayed 1 |
| Pinch back out in Notes | Notes returned to 100%; canvas stayed 102%; a later native pinch set Notes to 144% |
| Portrait keyboard | Visible viewport 820 × 711; app height 711; rail ends at 691; caret and formatting bar fit above keyboard |
| Rotate with keyboard open | Both landscape orientations checked; visible viewport 1180 × 266; Notes dialog ends at 246; caret stays within its host |
| Preserve editor through rotation | Same DOM editor host and `iPad test` text; canvas 102% and Notes 144% retained in the final rotation check; page scale 1 |
| Return to portrait | Same host and text; Notes restores to its rail; keyboard stays open and caret stays visible |
| Dismiss keyboard in landscape | Visible height returns to 688; Notes restores to rail; zoom remains 102% / 144%; keyboard stays closed |
| Bottom controls, keyboard closed | Portrait: lowest control ends at 1020 in a rail ending at 1028. Landscape: 660 in a rail ending at 668. Both reserve a 20-point bottom safe area |
| Type with software keyboard | 40 native character taps and 40 native delete taps; selected 20-tap sample: 186 frames, zero hidden frames or remounts across all three visible Notes toolbars; 40-delete sample: 334 frames, zero hidden frames or remounts |
| Save and reload | Replaced test characters with `iPad test` using native keys; own-account database read confirms saved text; Safari reload and reopening Notes restores it |

Toolbar observers saw four DOM mutations during the 20-tap sample and thirteen
during the 40-delete sample, including history-control state changes. None hid
or replaced a visible toolbar. An earlier observer watched the intentionally
hidden secondary row while the floating text-formatting bar was active; that
sample is not used as evidence of visible toolbar stability.

Screenshots of the live synthetic fixture were captured in portrait with the
keyboard, landscape with the keyboard, landscape after dismissal, and after
reload. These checks use native simulator touch input, including trusted
two-finger events on each surface, rather than synthetic DOM touch events.

## Earlier local checks

Before live sign-in, the same Safari simulator used `/dev/notes-workspace` with
synthetic notes and a local save adapter. These earlier checks are separate from
the authenticated live results above.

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
is needed. Authenticated live Notes testing in the simulator is complete;
physical iPad testing remains open.
