# Archive stress phase diagnostic: separate authored copy

The single authorized diagnostic copy passed its original45s stress limit, reporting36,850ms. It selected1case and skipped19; it is NOT a canonical20-case or full-application gate. The unchanged original-suite19/20deadline failure remains FAILED, with its incomplete counts still unknown. No canonical test, product, shared source, payload, chunk format, flush cadence or deadline changed.

The120s stage ended at47.557232171s observed after its receipt write, exit0, final owned[],1,091source guards unchanged. Exact outer wall beyond subsequent terminal publication/tool-return is unmeasured. Node22.23.3/512MiB/CPU2/oneworker/--no-cache and all resource guards are pinned in plan/receipt. OOM/oom_kill0, cache delta0; resource-watch.jsonl retains0.5s samples. CPU2 was explicitly released and the owned temporary test copy was removed after the frozen post-run source checks. No further tests ran.

The canonical test was copied into a new temporary sibling solely to preserve real relative imports. The source-only phase patch added532 metadata samples; the complete copy is retained as diagnostic-source.test.ts. Only the stress name was selected. It continued to offer180,000identical authored payloads through the actual journal/writer/store/fake-indexeddb/crypto and validate the full export, originalfirst/lastserializedvalues, ring8/179,992evictions and footer. No source clock or event timestamp changed; diagnostic performance.now values are wall-phase observations only.

Observed results in this copy:

| Phase | Observed result |
|---|---|
| Generation segments |14.042631s cumulative, including journal.append, writer.offer, string capture and loop work|
| Awaited flushes |11.520260s cumulative, including hash/storage/event-loop waits and sampled logging|
| Generation end |25.708352s elapsed;180,000offered,179,968durable,32queued|
| Close |11.891739ms;180,000durable raw records,zero gaps,2,813chunks,closedmetadata|
| First/last and ring checks |passed before25.740878s elapsed|
| Full validated archiveLines/export |11.084195s;180,000records/2,813chunks,completed at36.825513s elapsed|
| Final case assertions |passed atreported36.850s;capturedPrefixComplete true,wholeSessionComplete false|

These measurements do not show a single dominating timer stall. Generation was the largest individual component, but flush plus export consumed more time together. Each phase includes metadata/instrumentation overhead, and generation does not isolate sanitizer, UTF8 or gap merging. Diagnostic start follows initial db.open/writer/journal setup, so initial fixture startup is outside the phase clock. No counterfactual claim follows from this copy being faster than the prior unchanged failure; payload sources and assertions match, but runtime context and instrumentation differ. This is not a controlled performance improvement, browser IDB throughput or physical recording qualification.

Source-only hot-path findings remain in the immutable earlier session-archive-v11-focused report. Any future product optimization needs its own source change and meaningful controls, preserving independent byte/digest verification, all records, gap/failure semantics and existing limits. This result does not authorize a retry or promote archive recording/physical-location accuracy.
