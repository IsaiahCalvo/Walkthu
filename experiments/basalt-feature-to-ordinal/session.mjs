// SPDX-License-Identifier: MIT
// Existing compiled original Flow only; no backend/VIO/IMU instantiation.
import fs from 'node:fs';import vm from 'node:vm';import {createHash} from 'node:crypto';import {pathToFileURL} from 'node:url';
import {FRONTEND_POLICY} from './frontend-owner.mjs';
const hash=b=>createHash('sha256').update(b).digest('hex');
export async function openFrontend(plan){
 const bytes=fs.readFileSync(plan.module.path);if(bytes.length!==3271389||hash(bytes)!==FRONTEND_POLICY.moduleSha256)throw Error('exact-existing-SE2-module');
 const {BasaltFrontendClient}=await import(pathToFileURL(plan.frontend_client_path));
 globalThis.self=globalThis;globalThis.WalkthuBasaltFrontendClient=BasaltFrontendClient;
 vm.runInThisContext(fs.readFileSync(plan.frontend_host_path,'utf8')+';globalThis.__ordinalBasaltHost=WalkthuBasaltFrontendHost;',{filename:plan.frontend_host_path});
 const session=await globalThis.__ordinalBasaltHost.create({module:bytes,files:plan.frontend_files});
 try{const response=session.call({action:'create'});if(response.status!=='ready'||JSON.stringify(response.resolution)!=='[320,240]')throw Error('actual-SE2-create');return session;}
 catch(error){session.dispose();throw error;}
}
