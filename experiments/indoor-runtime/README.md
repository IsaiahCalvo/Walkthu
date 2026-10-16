# Replay actual-viewer sessions locally

With the repository's existing TypeScript dependency installed:

```sh
node experiments/indoor-runtime/replay-session.cjs /private/session.json /tmp/replay-result.json
```

The input is the actual viewer's optional **Save local session** export. The
runner does not install, download, publish or upload. Input/output stay outside
Git; output contains only hashes, counts, states and equality checks, never
source observations or coordinates. It executes the actual shared engine and
registration source with explicit experimental timing settings, compares every
saved decision and the final snapshot, and also runs the default strict tier.
Any dropped history, changed decision or divergent final snapshot fails.

A successful replay proves deterministic software behavior for retained events,
not source timing, camera accuracy, metric calibration, floor truth, pedestrian
heading or real-device support. Runtime journals are bounded to 30,000 events /
8 MiB of records; eviction and serialization gaps remain explicit. Do not infer
complete full-walk retention from a short successful session.

The initial two inputs came from fake browser XR hardware driving the actual
PDF/viewer/provider UI. They contain no customer data. Both exactly reproduced
all decisions and final snapshots; corruption controls failed as expected.
See `docs/research/indoor-runtime-integration.md` for inputs/hashes/actual results.
