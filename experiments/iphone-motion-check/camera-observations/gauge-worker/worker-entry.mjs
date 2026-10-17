// SPDX-License-Identifier: MIT
import {createGaugeWorker} from './worker-runtime.mjs';
// Called once by the locally generated HTML, never by network or a customer PDF.
window.__walkthuCreateGaugeWorker=(channel)=>{
 const worker=createGaugeWorker({channel,post:message=>window.ReactNativeWebView.postMessage(message),now:()=>performance.now()});
 window.__walkthuGaugeReceive=message=>worker.receive(message);
 worker.ready();
};
