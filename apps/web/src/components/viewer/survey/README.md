# Survey interaction runtime

Walkthru hosts Survey's selection policy, lasso geometry, zoom glide, edge resistance and pan momentum here. The drawing and node layers consume one live scale source through `SurveyCanvasRuntime`; saved annotation trees stay independent of per-frame zoom updates. Host adapters keep Walkthru's node records, server mutations, PDF page identities and color tokens.

`source-manifest.json` records source hashes for the shared selection, callout, page-menu, layout, reorder and navigation kernels. UI adapters use Walkthru's imports and color tokens; review those separately when refreshing Survey. Refresh the source snapshots with:

```bash
node scripts/sync-survey-runtime.mjs --write --source=/path/to/Survey
node scripts/sync-survey-runtime.mjs --source=/path/to/Survey
```

The source command only reads Survey. It updates Walkthru's snapshots and never connects to Survey's database. Existing viewer import paths for zoom/momentum remain compatibility entry points. The lasso snapshot contains the original geometry kernel; the host converts persisted strokes, nodes and imported PDF annotations into that kernel's geometry contract.

The root test command verifies the recorded snapshots in CI without requiring the sibling Survey repository. `survey:check` additionally compares them with the current Survey source.

Run the selection, navigation and rendered viewer checks after refreshing. Type declarations and host adapters must be reviewed when the source interfaces change.
