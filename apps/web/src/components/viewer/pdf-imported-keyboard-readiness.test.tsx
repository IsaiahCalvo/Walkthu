// @vitest-environment jsdom
import {act,cleanup,fireEvent,render,waitFor} from '@testing-library/react';
import type {PdfImportedAnnotation} from './pdf-imported-annotations';
import {Profiler,useState} from 'react';
import {afterEach,expect,it,vi} from 'vitest';
import {PdfImportedAnnotationOverlay} from '@/components/viewer/pdf-imported-annotation-overlay';
import {ImportedPdfAnnotationEditProvider} from '@/components/viewer/pdf-imported-annotation-overlay-edit-context';
import {ViewerActiveStateProvider} from '@/components/viewer/viewer-active-state';
import {ViewerModeProvider} from '@/components/viewer/viewer-mode';
const mocks=vi.hoisted(()=>({commit:vi.fn()}));
vi.mock('@/app/actions/imported-pdf-annotation-actions',()=>({commitImportedPdfAnnotationEditsAction:mocks.commit}));
afterEach(()=>{cleanup();vi.resetAllMocks();});
const wid='11111111-1111-4111-8111-111111111111',fid='22222222-2222-4222-8222-222222222222',aid='33333333-3333-4333-8333-333333333333',sid='44444444-4444-4444-8444-444444444444';
it('probes a second key at the saved DOM commit before passive listeners update',async()=>{
 let resolveFirst!:(result:unknown)=>void;
 mocks.commit.mockReturnValueOnce(new Promise(resolve=>{resolveFirst=resolve;})).mockImplementation(async input=>({ok:true,idempotent:false,edits:input.edits.map(({expectedRevision,...row}:import("@/lib/imported-pdf-annotation-edit-contract").ImportedPdfAnnotationEditProposal)=>({...row,revision:expectedRevision+1,updatedAt:'2026-10-25T00:00:00Z'}))}));
 let injected=false;
 function Harness(){const [annotations,setAnnotations]=useState<PdfImportedAnnotation[]>([{id:'note-1',subtype:'FreeText',label:'Panel note',contents:'Panel note',left:10,top:12,width:30,height:20,rotation:0,originalRect:[10,12,40,32],sourceBox:{left:10,top:12,width:30,height:20},editRevision:0,metadata:{}}]);return <Profiler id='probe' onRender={()=>{if(!injected&&document.querySelector("[data-pdf-imported-annotation-save-status='saved']")){injected=true;window.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight'}));}}}><PdfImportedAnnotationOverlay width={200} height={200} userScale={1} pageKey={`${fid}:0`} activeTool='select' annotations={annotations} selectedAnnotationId='note-1' onAnnotationsChange={setAnnotations}/></Profiler>;}
 render(<ViewerModeProvider value={{mode:'edit'}}><ViewerActiveStateProvider value={{walkthroughId:wid,isActive:true}}><ImportedPdfAnnotationEditProvider walkthroughId={wid} floors={[{id:fid,active_asset_id:aid,floor_assets:[{id:aid,source_asset_id:sid}]}]}><Harness/></ImportedPdfAnnotationEditProvider></ViewerActiveStateProvider></ViewerModeProvider>);
 fireEvent.keyDown(window,{key:'ArrowRight'});
 await waitFor(()=>expect(document.querySelector("[data-pdf-imported-annotation-save-status='saving']")).not.toBeNull());
 await act(async()=>{resolveFirst({ok:true,idempotent:false,edits:[{sourceId:'note-1',box:{leftPct:.055,topPct:.06,widthPct:.15,heightPct:.1},rotationDeg:0,hidden:false,revision:1,updatedAt:'2026-10-25T00:00:00Z'}]});await Promise.resolve();});
 expect(injected).toBe(true);
 await waitFor(()=>expect(mocks.commit).toHaveBeenCalledTimes(2));
 expect(mocks.commit.mock.calls[1]?.[0].edits[0]).toMatchObject({expectedRevision:1,box:{leftPct:.06}});
});
