# Explicit segmented camera-map replay

This opt-in experiment now delivers a bounded causal manager that starts a fresh
logical map on the next source read after genuine geometric loss. The original
source owner stays alive across map losses, so clock/source/ID resurrection
faults remain fatal. There is no current-read retry. Original source epoch,
absolute read ordinal, header, image frame, model, processing, receipt and raw
unknown clocks are preserved. Only software owner/request ID/request sequence/
skipped-read count are explicitly derived, beside the original input sidecar.
Each later camera gauge is explicitly unregistered to every other segment and
the building. No global trajectory, position, floor or walking heading is created.

Seven authored controls actually pass, including genuine bootstrap → PnP → loss
→ new-map bootstrap → PnP for both adjacent and windowed profiles. Two additional
controls verify exact public import/body derivations and strict fresh-prefix
scope normalization:9/9 actual PASS, full Bash5.320s. The seven original controls
also have their separate actual PASS5.538s receipt. The initial launch127
(`/usr/bin/time` absent) happened before any supervisor or test execution and is
retained. The public derivation's source-only incorrect `pins` key failure is
also retained; historical plan uses `inputs`. No numerical source changed.

Actual1810 geometry-only replay then completed PASS/tool0/full Bash26.017s:
both profiles each consume all601 nominal, fresh301, empty1 and frozen2 records
from the previously sealed canonical601 producer. Original canonical outputs
through the first loss are deep-exact; windowed phase/pose is exact there.
Fresh301 full normalized manager/source/output prefix matches independently for
both policies. All123 pinned inputs/tool/source files held before and after,
OOM deltas0, owned group and observed outer Bash/timeout epochs absent. Own RSS
sampling peaked159358976B; sampled shared8070037504B; conservative admission
13357977600B<15GiB. Sampling may miss between-sample peaks/short-lived identities;
maximum observed sample gap0.198738s. Supervisor25.921795s is separate from whole
Bash timing. No complete OS/DSO/stdlib attestation is claimed.

Availability remains negative for both profiles:0 accepted PnP poses,0 births,
0 insertions. First map0–199 seeds193→198 with38 landmarks and loses199 for
insufficient map matches. Second map200–215 seeds201→214 with47 landmarks but
loses215 for PnP refit support. Third map216–600 remains waiting, with no seed.
Nominal bootstrap counts include169 insufficient-image-spread,127
rotation-explains-motion and55 homography-dominant rejections. The windowed
accepted-pose history is never reached. Empty/frozen produce0 poses but do not
measure geometric false-positive rates. Thus the later-input cutoff and sticky
ownership have been removed as experiment limitations; this does not qualify
reliable building tracking or show a real wider-baseline gain.

Exact plan:26f39036997254bdae4726aebc811bc2f351bccc4dab7bab0c5514ec3787efa8.
Proof:6e373f99b60069d4b3f1a0f7da87ae70e5aefe1394b936ffcef8323312e7cc72.
Safe counts, original receipts and external hashes are in results/actual1810-v1.
Raw rows/coordinates/pose arrays stay external; no image decode, frontend rerun,
GT, selected favorable offset, changed numeric gate, app mount, hardware,
calibration, physical accuracy or full npm verification is claimed.

Next: qualify source-wide spatial feature support or a licensed stronger frontend
against these fixed journals and unchanged geometry, using explicit independent
new source labels. Do not lower spread/parallax/PnP gates to make this clip pass.
A separately sealed alternative frontend stream may be fed to this manager only
with its own binding/control/fresh-prefix qualification. The true real birth+
later-check opportunity still needs independently accepted consecutive poses.
Keep the short partial60 three-pose/wider-birth result separate from canonical601.

A final source notice audit found import-closure copying had omitted the upstream
`JSFEAT-LICENSE` filename while retaining plain LICENSE files. The separate
complete-vendor-notice.py restores that original MIT notice verbatim and records
its held hash. This notice-only correction does not rewrite frozen executable
sources, source plan or runtime proof, and is not claimed as a retroactive pin.
Run it after derive-public.py when regenerating source. No production merge,
stable lab/QR/inbox change or new owner walk occurred. Goal ACTIVE/UNFINISHED.
