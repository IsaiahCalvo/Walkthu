# Prepared actual-viewer picker check (not executed)

The new `experiments/page-link-owner-browser-check.cjs` uses the existing public
local PDF/PNG host route and actual WalkthroughViewer. It is one browser scenario
with two fixed cases: an actual focus content rectangle of 600×900 (browser size
adjusted through normal resizing before entering Link), and browser viewport
1280×880. Actual browser and focus rectangles are recorded separately. The first
case deliberately reaches the top-anchored geometry of the reviewed obstruction.

The existing seven-scenario supervisor gains only an optional allowlisted
`--scenario-script experiments/page-link-owner-browser-check.cjs`. Without it,
the original five XR plus two camera cases, child caps, cleanup and source guards
remain unchanged. With it, the fixed new script is the sole 240s browser child and
is added to the source guard. There is no shell or arbitrary script port.

After root's explicit resource release and cherry-pick into the clean actual app
checkout, use the existing interpreter and supervisor:

```sh
/workspace/scratch/rgbd-odometry-venv/bin/python \
  scripts/check-indoor-session-viewer-browser.py \
  /workspace/scratch/indoor-runtime \
  --scenario-script experiments/page-link-owner-browser-check.cjs
```

Run from `/workspace/scratch/indoor-runtime`. The wrapper serves the actual dev
fixture at 127.0.0.1:3057, waits at most 120s for readiness, and retains its 540s
cumulative execution cap, 40s cleanup and 30s postcheck allowances. The new browser
child is capped at 240s within that cumulative cap. Use the already installed
`/workspace/Survey/node_modules/playwright`; no install/build or Next config edit
is part of this method. Source/app/package inputs must be clean and committed.
Interpreter/browser versions and actual wall/cleanup observations remain future
execution evidence, not a source claim.

Checks cover Link after Pin; current-page focus and hidden/inert neighboring
canvas; four 44px hit/28px visual controls; real pending links without level
classification; the top picker with hidden/inert level controls; pointer
hit-testing and selection of its search/candidate; retained identical unfinished
level input after close; existing-neighbor captions; actual overflowing list and
5px scroll-only transient thumb using mouse wheel; and restoration of original
page nodes, transform and scroll chain after Done. Screenshots and partial case
state are saved in the supervisor's fresh external attempt directory.

Only the synthetic walkthrough annotation GET is fulfilled locally, using the
same fixture exception as the existing harness. There are no customer assets,
login/token injection, auth/RLS changes or server writes. This is actual Chromium
UI evidence if it executes, never native hardware or positioning accuracy proof.
No server, browser, import, syntax check or test was launched during preparation.
