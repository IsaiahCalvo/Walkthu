'use client';
import {createAnnotationAction as create,mutateSavedAnnotationsAction as mutate} from '@/app/actions/annotation-actions';
import {commitImportedPdfAnnotationEditsAction as imported} from '@/app/actions/imported-pdf-annotation-actions';
import {commitSelectedAnnotationEditsAction as selected} from '@/app/actions/selected-annotation-actions';
import {savePageOrderAction as page} from '@/app/actions/page-order-actions';
import {copyPageOrderAction as copy} from '@/app/actions/page-copy-actions';
import {trackDrawingMutation} from './use-drawing-sync';
// Canonical object keys preserve exact retries without conflating distinct CAS requests.
function commandIdentity(kind:'page'|'copy',input:Parameters<typeof page>[0]&{copies?:Parameters<typeof copy>[0]['copies']},direction='commit'){
 const canonical=(value:unknown):unknown=>Array.isArray(value)?value.map(canonical):value&&typeof value==='object'?Object.fromEntries(Object.entries(value).filter(([,v])=>v!==undefined).sort(([a],[b])=>a.localeCompare(b)).map(([key,v])=>[key,canonical(v)])):value;
 return JSON.stringify([kind,direction,canonical({walkthroughId:input.walkthroughId,expectedRevision:input.expectedRevision,order:input.order,...(kind==='copy'?{copies:input.copies}:{})})]);
}
export const createAnnotationAction=(...args:Parameters<typeof create>)=>trackDrawingMutation(args[0].walkthroughId,'native',args[0].mutationId??crypto.randomUUID(),()=>create(...args));
export const mutateSavedAnnotationsAction=(...args:Parameters<typeof mutate>)=>{const input=args[0] as {walkthroughId:string;mutationId:string};return trackDrawingMutation(input.walkthroughId,'native',input.mutationId,()=>mutate(...args));};
export const commitImportedPdfAnnotationEditsAction=(...args:Parameters<typeof imported>)=>trackDrawingMutation(args[0].walkthroughId,'imported',args[0].mutationId,()=>imported(...args));
export const commitSelectedAnnotationEditsAction=(...args:Parameters<typeof selected>)=>trackDrawingMutation(args[0].walkthroughId,'selected',args[0].mutationId,()=>selected(...args));
export const savePageOrderAction=(...args:Parameters<typeof page>)=>trackDrawingMutation(args[0].walkthroughId,'page',commandIdentity('page',args[0],args[1]),()=>args[1]&&args[1]!=="commit"?page(...args):page(args[0]));
export const copyPageOrderAction=(...args:Parameters<typeof copy>)=>trackDrawingMutation(args[0].walkthroughId,'page',commandIdentity('copy',args[0],args[1]),()=>args[1]&&args[1]!=="commit"?copy(...args):copy(args[0]));
