# Grid32 Node-only first actual attempt

Four port controls passed in 4.111125 s/60. The single real kernel attempt failed in 40.758037 s/600 (post-write observation 40.801125 s), with 303/305 completed and 2 unexecuted. Nominal 201/201 and independent prefix 101/101 each completed, ACKed and durably retained; each emitted 22 conditional candidates. Their active frontend/backend disposal receipts and actual Node-thread termination were observed. In-stage prefix comparison was not executed.

Empty completed and ACKed one rejected source packet, with zero emissions/candidates. Its real frontend disposed; the invalid-source backend remained poisoned without ABI reentry and its owned Worker terminated. The new Node runner incorrectly required backend state `disposed`, so marked this case failed and withheld frozen 2. This is preserved as an actual whole failure, not a complete negative-suite pass. No retry occurred.

Current owned process group 348150 is absent; original receipt records no remaining owned children, source pre/post guards and unchanged OOM counts. Direct-child wait4 peak RSS is 195880 Linux KiB; process-global Node memory observations are retained and must not be summed across threads. These are observed scope-specific metrics, not an aggregate reservation.

The Chromium/WebView Grid32 305 replay remains UNEXECUTED. This Node-thread result has no UI-250ms, phone, physical accuracy, geometric-inlier or numerical-affine-parity qualification. All four fixed synthetic usability schedules require a separate post-only evaluation. No GT was read and no app/default asset was changed.
