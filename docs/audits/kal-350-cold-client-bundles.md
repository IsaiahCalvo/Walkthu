# KAL-350 cold client bundle audit

Date: 2026-07-13

## Outcome

Cold Home, auth, public share, and first-viewer route entries no longer ship PDF.js, TipTap, or the template editor. Home defers uncached PDF thumbnails until sustained pointer intent and Templates until the user opens Templates. The authenticated viewer stages viewer and PDF code behind its truthful loading shell. Public share still server-renders the real read-only viewer; PDF.js loads because viewing the shared floor plan is the requested route work.

## Browser measurement

Measured from baseline `a9101cf` and the KAL-350 build with optimized production servers, real authenticated data, Chrome CDP cache disabled, decoded script sources, and V8 precise coverage. Each cold-route sample waits two seconds after `load`. The main table covers main-frame Next static JavaScript: “transferred” is CDP encoded transfer length, “decoded” is deduplicated UTF-8 script-source bytes, and “executed” is V8 source-offset coverage. The 25 ms request split is calibrated for these traces; it is not a universal initial/deferred definition.

| Route | Before transferred | After transferred | PDF worker requests before → after | Before decoded | After decoded | Before executed | After executed | After request split |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| Authenticated Home | 607,140 B / 14 scripts | 199,329 B / 12 scripts | 3 → 0 | 2,063,844 B | 678,563 B | 347,312 | 210,776 | all 199,329 B at navigation |
| Public `/auth` | 418,836 B / 11 scripts | 158,840 B / 10 scripts | 0 → 0 | 1,414,103 B | 534,091 B | 175,035 | 174,894 | all 158,840 B at navigation |
| Direct first viewer | 563,107 B / 14 scripts | 410,312 B / 16 scripts | 1 → 1 | 1,901,081 B | 1,396,466 B | 346,321 | 317,817 | 167,591 B shell at navigation; 242,721 B viewer/PDF later |
| Valid public share | 561,853 B / 13 scripts | 400,112 B / 15 scripts | 1 → 1 | 1,899,369 B | 1,362,581 B | 322,867 | 293,572 | 253,619 B SSR viewer at navigation; 146,493 B PDF later |

Home transferred 67% less main-frame JavaScript; auth transferred 62% less. The direct viewer stages viewer/PDF work after its shell and its main-frame transfer fell 27%. Public share main-frame transfer fell 29% while retaining its SSR viewer; PDF work follows its navigation payload.

No after-state Home or auth script contained the audited PDF, TipTap, or template-editor markers. The viewer/share deferred set contains PDF.js as expected. TipTap implementation code did not load during cold viewer/share startup; only the lightweight editor boundary and shared style constants were present.

The page-target CDP stream reports PDF-worker requests but not their `loadingFinished` byte counts, and page-isolate V8 coverage cannot profile worker execution. They are therefore shown separately instead of being silently folded into zero-byte totals. The served `/pdf.worker.min.mjs` is 1,046,214 raw bytes and 288,390 bytes over the local gzip HTTP response. Home eliminated three cold worker requests; viewer/share retain one because they request the PDF. Preview first-canvas QA remains the gate for confirming the deployed worker transfer.

The worker-inclusive body estimate below uses the exact served gzip body multiplied by cache-disabled worker request count. It excludes HTTP headers and is explicitly derived because page-target CDP marks those transfer totals incomplete.

| Route | Worker requests before → after | Derived worker gzip bodies before → after | Main-frame CDP + derived worker bodies before → after |
| --- | ---: | ---: | ---: |
| Authenticated Home | 3 → 0 | 865,170 B → 0 B | 1,472,310 B → 199,329 B |
| Public `/auth` | 0 → 0 | 0 B → 0 B | 418,836 B → 158,840 B |
| Direct first viewer | 1 → 1 | 288,390 B → 288,390 B | 851,497 B → 698,702 B |
| Valid public share | 1 → 1 | 288,390 B → 288,390 B | 850,243 B → 688,502 B |

## Interaction boundaries

- Uncached Home PDF cards made no PDF request on cold load. Sustained pointer intent then transferred 133,475 B of main-frame thumbnail/PDF chunks and requested the PDF worker.
- Templates transferred 32,514 B only after selecting Templates. Switching Index → Templates again made zero script requests and preserved the same mounted DOM tree.
- Fresh Home → Package 2 painted `data-loading="true"` in 82.8 ms and the full viewer in 1,071 ms under real CDP pointer input. Pointer-down cancelled pending Home thumbnail work; the thumbnail-loader request was absent from the click trace.
- Cached viewer → Home → viewer reactivation painted in 6.6 ms, preserved the mounted viewer DOM identity, and made zero `/details` requests.
- A revoked public share returned 404. An unauthenticated viewer request rendered the sign-in gate. `curl` against the exact final build returned 200 and 21,302 bytes of HTML containing the actual `data-testid="walkthrough-viewer"`, read-only mode, and walkthrough name—not a hydration-only placeholder.

The local signed asset URL currently resolves against `localhost` and returns 404, so a meaningful first-PDF-canvas timing requires the deployment preview/production asset path. KAL-350 should not be closed until that preview check confirms the first canvas and preserves the immediate shell result.

## Automated regression gate

`npm run verify` now runs a tested production-build auditor after `next build`. It reads each route’s client-reference and loadable manifests, sizes route-entry JavaScript, reports the manifest-declared loadable subset separately, and fails when route entries contain PDF, TipTap, or template-editor markers. Manual `import()` chunks are not exhaustively listed by Next’s loadable manifest, so the CLI deliberately does not call that subset all deferred JavaScript.

| Route entry | Baseline gzip | Budget | Headroom |
| --- | ---: | ---: | ---: |
| Home | 181 KiB | 220,000 B | about 16% |
| Auth | 151 KiB | 185,000 B | about 16% |
| Public share | 149 KiB | 180,000 B | about 15% |
| First viewer shell | 150 KiB | 185,000 B | about 17% |

The build manifest cannot prove whether every conditional dynamic boundary rendered in a particular session. Browser CDP measurements above therefore remain the source of truth for transferred/executed JavaScript; the build gate catches route-entry regressions on every verification run.

## Reproduce the cold trace

Build and run the candidate with the same deployment environment. For a before/after comparison, repeat from a detached server checkout at `a9101cf` on another port. The baseline does not contain the probe: keep a separate KAL-350 candidate checkout that does.

```sh
set -a
source /Users/isaiahcalvo/Projects/Walkthru/apps/web/.env.local
set +a
npm run build --workspace @walkthrough/web
npm run start --workspace @walkthrough/web -- --port 3500
```

The ignored `.env.local` lives in the canonical checkout, so source it explicitly when tracing a worktree. Do not print the exported values. Record `pwd -P` for both checkouts: `serverCheckout` is the build being measured; `probeCheckout` is the KAL-350 candidate containing the helper. Always import from `probeCheckout` while pointing the sampled URL at the candidate or baseline server port.

Measure the exact worker body served by each build separately. This command printed `288390` for both compared builds.

```sh
curl -sS --compressed -o /dev/null -w '%{size_download}\n' \
  http://localhost:3500/pdf.worker.min.mjs
```

In Codex's in-app Browser, create a fresh HTTP tab and its raw CDP handle. Use an inert same-origin page before every sample so CDP is attached before coverage begins. The helper drains queued events, disables cache, records network traffic and precise V8 coverage, waits two seconds after `load`, deduplicates sources by URL, reports worker requests/any missing worker completion events, and restores browser settings.

```js
var probeCheckoutUrl = "file:///absolute/path/to/KAL-350-candidate/";
var probe = await import(
  new URL("apps/web/scripts/client-runtime-probe.mjs?run=1", probeCheckoutUrl)
);

await tab.goto("http://localhost:3500/icon.svg");
var sample = await probe.measureColdClientRuntime({
  cdp,
  url: "http://localhost:3500/",
  navigate: (url) => tab.goto(url),
  waitForLoad: () =>
    tab.playwright.waitForLoadState({ state: "load", timeoutMs: 30_000 }),
  wait: (ms) => tab.playwright.waitForTimeout(ms),
});

nodeRepl.write({
  requests: sample.requests,
  coverage: sample.coverage,
  eventsTruncated: sample.eventsTruncated,
});
```

Repeat with a fresh tab/HTTP origin for `/auth`, the direct authenticated walkthrough, and a temporary valid public-share URL. Use `127.0.0.1` for unauthenticated auth/share samples so localhost session cookies do not alter them. Create the public link immediately before tracing and revoke it after. Retain the raw `requests.scripts` list with each result; the table above reports its totals. Reject a sample if `eventsTruncated` is true. All eight before/after samples reported here were false.

The helper throws if any decoded script source cannot be read. Reject any sample with `requests.failedRequestCount > 0`. For routes with worker requests, `requests.transferTotalsComplete` is false and `requests.observedTransferredBytes` must not be treated as worker-inclusive; use the separately measured worker body calculation above. All eight samples completed with zero source failures and zero failed audited requests.
