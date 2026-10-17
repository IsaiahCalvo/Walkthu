// SPDX-License-Identifier: MIT
import {WORKER_PROGRAM} from './worker-program.js';
import {text} from './protocol.mjs';
export function createGaugeWorkerHtml(channel){
 text(channel);
 const literal=JSON.stringify(channel).replace(/</g,'\\u003c').replace(/>/g,'\\u003e').replace(/\u2028/g,'\\u2028').replace(/\u2029/g,'\\u2029');
 const script=(WORKER_PROGRAM+'\nwindow.__walkthuCreateGaugeWorker('+literal+');').replace(/<\/script/gi,'<\\/script');
 return '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\'; connect-src \'none\'; img-src \'none\'; frame-src \'none\'; form-action \'none\'; base-uri \'none\'"></head><body><script>'+script+'</script></body></html>';
}
export function workerInjection(message){
 if(typeof message!=='string'||message.length>32768)throw Error('worker-injection-size');
 return 'window.__walkthuGaugeReceive && window.__walkthuGaugeReceive('+JSON.stringify(message)+');true;';
}
