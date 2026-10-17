// SPDX-License-Identifier: MIT
import {parentPort,workerData} from 'node:worker_threads';
// This only supplies the WebView transport globals. The exact generated IIFE
// constructs and runs the actual consumer; no numerical function is replaced.
globalThis.window=globalThis;
window.ReactNativeWebView={postMessage:text=>parentPort.postMessage(text)};
(0,eval)(workerData.program);
parentPort.on('message',text=>window.__walkthuGaugeReceive(text));
window.__walkthuCreateGaugeWorker(workerData.channel);
