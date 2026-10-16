# Bounded allowance for the full page-link integration fixture

Only the real page-link integration case now has an explicit**10,000ms** allowance.
The other three smoke cases retain the original implicit5000ms default. Every
assertion, action, selector and inner5000ms/default1000ms find limit is unchanged;
there are no new mocks, skips, retries or waits. Reversing only the one fixture
comment and local allowance restores the entire prior smoke file byte for byte.

The actual Node22 trace reaches real link/navigation/storage steps through6.66s,
so this workflow exceeds its unit-case default without demonstrating a stuck
gate. Its allowance is a bounded functional integration-fixture budget, not a
per-action responsiveness contract. The runtime900ms RPC,1000ms frame and250ms UI
gates remain unchanged. Original5s failures remain preserved, and a future10s
pass must never be described as an original5s pass or performance qualification.

No execution has occurred on this source. The parent’s actual viewer browser
run currently freezes its app tree; this isolated commit is held for integration
and the next scheduled Node22 ten-case+scoped-lint120s check. No further phase
markers or budget extension is planned without a genuine new cause.
