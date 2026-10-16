# iOS native WebXR host source mechanics

This experiment reproduces two concrete incompatibilities in the publicly
pinned HelloXR and iQ3Connect XR Viewer JavaScript bridges. It executes original
methods with authored matrices and minimal DOM objects. It does not launch
native ARKit, a browser/phone, or Walkthu, and does not establish delivered
App Store binary identity or physical accuracy.

Run from the repository root with Python 3 and Node 18+; no dependencies or
native build are required:

```sh
python experiments/ios-native-xr-hosts/acquire-pinned-bundles.py /tmp/walkthu-ios-native-xr-cache
node experiments/ios-native-xr-hosts/audit-original-bundles.cjs /tmp/walkthu-ios-native-xr-cache
```

The fetcher reuses checksummed files if present, bounds new source transfer to
460 KiB, refuses source caches inside this worktree, and preserves upstream
license headers in the external cache. The audit checks exact SHA-256 before
adding an export hook inside each bundle's existing closure. All actual
transform, pose and layer methods are unchanged. An explicit desktop user agent
prevents polyfill native startup. The first two development harnesses failed on
missing Event and incorrect internal export name; these are documented in the
research note, not represented as host failures.

The 30 passing assertions establish full-path transform inversion and a
stationary authored yaw counterexample; unconditionally nonemulated poses;
missing predictedDisplayTime; actual nested-overlay ancestor hiding; and a
positive body-overlay containment control. A mock DOM is sufficient to execute
the host's containment/mutation code, but not CSS rendering, pointer delivery or
WebKit. No source or threshold is tuned using physical data. No raw traces,
measured coordinates, customer content, images or native binaries are in Git.

`validation.json` is the final derived run result. `catalog-evidence.json` keeps
only relevant public Apple catalog fields. `source-receipts.json` records every
research fetch, including failed endpoints and whole-audit transfer count.

Read [the decision and proposed narrow adapter](../../docs/research/ios-free-native-xr-hosts.md)
before treating these hosts as usable runtime providers. In particular, the
current standard adapter's native quality/reset gaps cannot be fixed by merely
removing a guard or accepting emulated floor coordinates.
