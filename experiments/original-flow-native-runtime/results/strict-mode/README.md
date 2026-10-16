# Original Flow StrictMode lifetime correction

Actual `OriginalFlowIndoorSession` under React.StrictMode failed before camera mount: replayed cleanup marked its shared owner retired and created a close Promise. Setup reused that same owner, so late cleanup completion withdrew the replacement opt-in. Initial regression failed1 case with10 skipped; its exact source hashes, command, log and receipt are retained. No production-RN/hardware bug is asserted from this authored React reproduction.

Sourceb373fdf8 creates a fresh owner and emitter namespace on each committed effect lifetime. Cleanup retires its captured owner; a late completion cannot change a new owner. Native processor reset is bound to the owner that actually entered permission/acquisition, so capture effect replay before Start cannot retire the replacement. Exact raw camera/backend provenance and acquisition gates are unchanged.

Final actual check passed11 component cases including StrictMode→explicit opt-in→Start camera→frame→fulfilled ACK, fullmobile types and two-leaflint in108.856974s/180. All three owned process groups were absent and source hashes matched. Initial failure13.439054s is separate, not erased; the first helper inherited CPU1, recorded honestly. Final check used released CPU2. The test uses explicit native-view/Worker-hook ports while the real component/controller/emitter remains under test. No numerical, native camera, guest or physical accuracy qualification follows.

The old and final helper scripts preserve exact commands. `summary.json` binds source hashes; manifest inventories evidence without a self-hash. Root and Native build trees were not modified.
