# BlockSuite engine lab

An **experimental editor foundation**, separate from the Notes canvas UI study and the Walkthru app. It uses real BlockSuite models, rich text, native table controls, native selection, and native edgeless tools. It is not a production integration or a claim of Survey UI parity.

## Run and build

```sh
cd scratchpad/blocksuite-lab
npm ci
npm run build
python3 -m http.server 8771 --directory dist
```

Open `http://127.0.0.1:8771/`. Build assets use relative paths, so the entire `dist/` can also be hosted beneath `/blocksuite/`. Publish only `dist/`, never `node_modules/` or browser storage. Vite copies the public About page and emits package notices.

## Checks

With that static server running:

```sh
npm exec playwright install chromium
npm test
```

All tests launch Playwright's bundled headless Chromium using `chromium.launch()` with no browser channel or executable path. They do not attach to or inspect an owner's browser. The touch test sends events to its own launched browser.

- `qa.cjs`: actual document/surface models; negative coordinates; ctrl-wheel canvas zoom with unchanged browser scale; wheel pan left/right; native drag to a more negative X; native document text editing; local reload; ten mode changes, each disconnecting and unmounting one old host while retaining one active host; 390px Canvas/Document render without page errors.
- `table-draw-qa.cjs`: native row and column insertion and deletion; click/type inside a native cell; native pen gesture creates a brush model.
- `touch-qa.cjs`: native two-finger pinch and pan with unchanged browser scale; touch cell editing.
- JSON results and desktop/mobile screenshots are stored beside the scripts. Core screenshots clear test edits and show a fresh sample.

## Real capabilities and limits

| Area | This lab |
|---|---|
| Document | Editable native paragraphs, headings, todo lists, and table cells. |
| Canvas | Same Yjs-backed document in native edgeless view; notes, shapes, connectors, text, pen, and eraser providers. Signed X/Y positions; native wheel/pinch/pan. |
| Table | Native end-edge add buttons and row/column context menus. Insert/delete and cell text tested. More native actions exist in source but have not all been tested. |
| Phone | A fresh sample starts at 320px note width and 100% zoom. Stored widths remain unchanged. Native toolbar is responsive; simulated touch pinch/pan and typing passed. Physical iOS/Safari, keyboard accessory bars, and device media were not checked. |
| Data | Browser-local document only. Full Yjs update is encoded into localStorage. This is a small-document fallback, not media-ready or cross-device persistence. No cloud sync, login, auth, durable blobs, or IndexedDB adapter. |
| App UI | Native AFFiNE toolbar and icons for engine comparison. Survey styling/icons/pickers are not ported into this lab. The custom Notes study remains separate. |
| Integration | Uses the published `@blocksuite/store/test` TestWorkspace, marked internal/test-only upstream. A supported Walkthru Workspace/Doc adapter must replace it before app integration. |

Images and attachments have view providers; media uploads, video/audio playback, and durable media storage are not implemented/tested. No code-block/slash-menu creation UI is enabled. Preview syntax grammars are limited to JavaScript, TypeScript, JSON, HTML, and CSS to avoid shipping unused language packs. Unsupported block types must not be imported into this narrowed lab.

Two wrapper fixes are explicit: the correct viewport/container class enables native viewports and responsive native toolbars; a click handler restores a missing native table caret after the 0.22.4 root selection handler, while preserving an existing selection. Both are isolated in `src/main.ts`. Published `EditorHost.disconnectedCallback()` calls `std.unmount()`; the wrapper relies on that cleanup when replacing hosts.

## Versions, source, and licenses

- Pinned `@blocksuite/affine`, `@blocksuite/store`, `@blocksuite/std` **0.22.4**; Yjs **13.6.27**. The installed source, not older presets examples, defines this implementation.
- [Official quick start](https://blocksuite.io/guide/quick-start), [component types](https://blocksuite.io/guide/component-types), [API](https://blocksuite.io/api/), [source repository](https://github.com/toeverything/blocksuite).
- Published stable packages are 0.22.4; the API site labels itself 0.27.5 and old `@blocksuite/presets` is 0.19.5. Do not mix those APIs.
- These published BlockSuite package manifests declare MIT. The upstream repository and bundled `@toeverything/theme` include MPL 2.0. This is a mixed-license distribution, not an all-MIT bundle. `dist/THIRD_PARTY_NOTICES.txt` includes actual bundled package metadata, available license texts, embedded utility notices, and exact upstream source archive URLs.
- Published packages export raw TypeScript and stage-three decorators. Vite explicitly transpiles them with `experimentalDecorators:false` and `useDefineForClassFields:false`; the latter avoids broken constructor-property initialization.
- Built here on Node 26.5.1. `@blocksuite/icons` declares Node >=18.19 <23, so production builds should use a supported runtime and repeat checks. The engine warning is not proof of support on Node26.
- The installed dependency audit reports zero known vulnerabilities after Vite and the transitive test tooling update. It does not establish production readiness.

Next app step: choose a supported editor version/source contract, implement real document/blob persistence and sync, then apply the agreed Walkthru interaction design through BlockSuite extensions with desktop/mobile QA. Keep production migration separate from this lab.
