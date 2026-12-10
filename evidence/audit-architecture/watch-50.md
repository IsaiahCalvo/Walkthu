# Watch window 6 cycle 6 — Memory vs Plot #789, plus $0 STT options

`origin/master` still **`29e3048e`**. Nightly READY of that SHA. `qa-evidence` Nightly **BLOCKED**. No live sign-in.

## Memory (production `/try`)

Same limits as watch-16: device walks ship `nodes: []`. Tiny 1-page PDF in the real viewer, then **100 replica pin buttons + 100 JPEG photos** (2.5 KiB data-URL, `quality` 0.82). Pan / hover / replica popup / Record click for **8 min**. 60-minute idle sampler still running on the same tab (`walkthu-heap-60`).

Chrome `Performance.getMetrics` after `HeapProfiler.collectGarbage`. Host `walkthru-ey6.pages.dev`.

| Sample | s | JS heap | DOM nodes | listeners | documents | canvases |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `/try` PDF open | 1 | 6.57 MB | 738 | 641 | 12 | 0 |
| +100 pins +100 photos | 1 | 6.88 MB | 938 | 641 | 12 | 0 |
| PDF canvases ready | 1 | 8.31 MB | **958** | **811** | 12 | 2 |
| **t8** | 481 | 9.41 MB | **964** | **812** | 12 | 2 |

Canvas-ready → t8 (**8.0 min**):

- DOM nodes **+6** (**0.8 / min**)
- Listeners **+1**
- Documents **+0**
- Network frozen at **51** / **0** fail
- Heap **+1.10 MB** (sawtooth)

Record click set `account-needed` (expected, no account). Pins stayed 100.

### Versus Plot #789

[Plot #789](https://github.com/IsaiahCalvo/Plot/issues/789) (closed; 30 min, 500 Devices / 60 Sheets):

| | Plot 30 min | Walkthru 8 min (`29e3048e`) |
| --- | ---: | ---: |
| JS heap | 174 → 214 MB (**+26 MB**) | 8.31 → 9.41 MB (**+1.10 MB**) |
| DOM nodes | 13,283 → **493,263** (**+16k / min**) | 958 → 964 (**0.8 / min**) |
| Listeners | 1,095 → **21,925** | 811 → 812 |
| Documents | 2 → 8 | 12 → 12 |

Not Plot’s leftover-DOM leak. #767 stays the **mount** cost of live `useFloating` trees, not a session leak. Do not close. Do not file a new memory issue. 60-min harvest still running.

## $0 STT (AI goal)

Walkthru **does not ship** a device-local pack (settings: “Not shipped”). Server-local `whisper-cli` exists (`local-transcription.ts`) when `WALKTHROUGH_WHISPER_BIN` + model are set — **$0 API**, still Walkthru CPU.

Measured **in this VM**, JFK 11 s wav, `Xenova/whisper-tiny.en` quantized via transformers.js 2.17.2 in headless Chrome:

| | Load | Transcribe 11 s | vs realtime | 20 min walk wall |
| --- | ---: | ---: | ---: | ---: |
| WASM, no throttle | 1.3 s | **4.35 s** | **0.40×** (faster) | **~8 min** |
| WASM, 4× CPU (phone analog) | 3.8 s | **17.5 s** | **1.59×** | **~32 min** |
| WebGPU adapter | — | — | **none** in this VM (`navigator.gpu` exists, `requestAdapter()` is null) | — |

Transcript of the demo line was correct. Tiny.en is not gpt-transcribe quality on field names.

`SpeechRecognition` / `webkitSpeechRecognition` are **present** in Chrome. That path is usually **Google cloud**, not on-device, so it is not the $0 goal.

Cheapest $0 line that actually ran: **browser Whisper-tiny WASM after the walk** (or the existing server-local pack). Dual-pass stays off (#766). Cloud `gpt-transcribe` stays **$2.70/user/mo** until one of those is on.

Raw: `watch-50-memory.json`, `watch-50-memory.jsonl`, `watch-50-whisper.json`, `watch-50-whisper-4x.json`.
