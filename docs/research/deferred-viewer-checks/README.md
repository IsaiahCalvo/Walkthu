# Deterministic bootstrap-preview presentation fixture

Actual full v5 failed the final `waitFor` assertion in `keeps the bootstrap preview until viewer pixels are ready`: the eligible visible100×100 canvas was already in the DOM, but the bootstrap image remained when RTL's real-timer check expired. The original1658ms failure and exact assertion/DOM excerpt are retained. This establishes the failed wait, not a hardware, Node-major or CPU scheduling cause.

The test/product source and six direct helper/setup/config objects plus seven relevant dependency lock records match prior passingCI c848447. No product regression was established, so production logic is unchanged.

Only the test now owns its requestAnimationFrame scheduler. It checks that an inactive viewer's unrelated canvas leaves the preview intact, checks that merely mounting the eligible canvas still leaves the preview, then explicitly presents the queued frame under React act and requires the real DOM/visibility handoff to remove the preview. It preserves and strengthens the original handoff assertions without extending any timeout or mocking a successful readiness result. Other four cases and the product's10-second fallback remain unchanged.

Actual Node22 check: all5focused cases passed (subprocess9.944570s), leaf ESLint passed (25.784308s); whole35.926863/180s, source/test hashes unchanged, both owned groups absent. One worker and existing default case timeouts were used. Other work shared the host; no latency qualification follows. Parent retains original fullv5 failed result and is responsible for the required fresh integrated gate.
