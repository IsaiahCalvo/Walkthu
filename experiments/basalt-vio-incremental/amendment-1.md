# Bounded retry and explicit native-first execution

Parent approved after first attempt: native estimator/driver/controls compiled
and linked,26 actual native/WASM ABI dependency checks passed; WASM estimator0
hit its180s unit cap, SIGKILL180.32s. Preserve attempt1 source/outcome/logs and any
partial object bytes; killed object is never reused. The original persisted900s
deadline remains unchanged, including inspection/amendment and native phase.

First run exactly the already-frozen native controls and five numerical cases in
an explicit --only native phase (original120s runtimecap). All10-case/1090-query
and15-subprocess denominators stay in the receipt; WASM entries remain explicitly
not-executed. A selected-phase pass never becomes complete native+WASM pass.
No algorithm/source-data/calibration/gate/tolerance changes. Tooling may differ
from compiled receipt only in build.py/replay.py and the non-imported pure test_lifecycle.py; compiled CPP/header/inc and
all imported baseline inputs remain exact. Native first-phase failure stops
further compilation. Later --only wasm reuses verified native output bytes for
parity, rather than rerunning a passed native phase.

Retry verifies/reuses exact completed native binary hashes and original ABI
preflight receipts and unchanged compiled inputs. Only missing WASM estimator0
may use300s unit cap; other180s/90s caps and original900s deadline unchanged.
No mathematical or newdata edits, no incomplete-object cache reuse/reset. All
previous failures and unprocessed cases remain. Sourcepreflight review precedes
changed tooling execution; no owner phone action or paid service is required.

The first native-phase preflight rejected amended test_lifecycle.py, without
launching a child. This explicit test-only exception records both original and
current tool/test hashes; it does not permit changes to compiled or imported
estimator inputs. That failed receipt stays in previous_runs. The original build
deadline expired before a retry, so no further stage1 compiler is authorized.
The already-built native runtime uses its separately declared120s execution cap.
