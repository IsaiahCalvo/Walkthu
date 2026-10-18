// SPDX-License-Identifier: MIT
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {beginPnP,finishPnP,abandonPnP} from './observer.mjs';
const plan=JSON.parse(readFileSync(process.env.WALKTHU_AVAILABILITY_PLAN,'utf8'));
const numerical=await import(pathToFileURL(plan.observedPnP));
export function solveFixedMapPnP(pairs,model,seed){
 beginPnP();
 try {const result=numerical.solveFixedMapPnP(pairs,model,seed);finishPnP(pairs,model,seed,result);return result;}
 catch(error){abandonPnP();throw error;}
}
