// @vitest-environment jsdom
import {renderHook,act} from '@testing-library/react';
import {describe,it,expect,vi,beforeEach} from 'vitest';
import type {ReactNode} from 'react';
import {ViewerActiveStateProvider} from '../viewer-active-state';
import {useTextMarkupCommands} from './use-text-markup-commands';
import {textMarkupStore} from './text-markup-store';
import {historyCommandForCopies,renewHistoryCommand} from '../stroke-layer/annotation-history-mutation';
import {normalizeAnnotationStroke} from '@/lib/annotation-mutation';
import type {AnnotationRecord} from '@/lib/walkthroughs';
const id='00000000-0000-4000-8000-000000000001',floor='00000000-0000-4000-8000-000000000002';
const selection={pages:[{floorId:floor,pageIndex:0,pageNumber:1,text:'Selected',quads:[[{xPct:.1,yPct:.2},{xPct:.4,yPct:.2},{xPct:.1,yPct:.3},{xPct:.4,yPct:.3}] as [{xPct:number;yPct:number},{xPct:number;yPct:number},{xPct:number;yPct:number},{xPct:number;yPct:number}]]}],text:'Selected',anchor:{left:100,top:100,width:100,height:20}};
beforeEach(()=>textMarkupStore.set(id,{selection,busy:false,error:null,records:[]}));
describe('text markup commands and shared history',()=>{
 it('saves markup through the confirmed copy batch and restores its full metadata on undo/redo',async()=>{
  let records:AnnotationRecord[]=[];
  const createCopies=vi.fn(async(copies)=>{records=copies.map((c:Record<string,unknown>)=>({id:'00000000-0000-4000-8000-000000000003',walkthrough_id:id,floor_id:floor,pageIndex:0,revision:1,updated_at:'2026-10-24T12:00:00Z',kind:'pen',stroke:c.stroke})) as AnnotationRecord[];return records;});
  const mutate=vi.fn<(changes:unknown[],id:string)=>Promise<void>>(async()=>{});
  const {rerender}=renderHook(({rows})=>useTextMarkupCommands({walkthroughId:id,canMutate:true,activeTool:'text-select',annotationsByPage:rows,createCopies,mutate}),{initialProps:{rows:{} as Record<string,AnnotationRecord[]>,active:true},wrapper:({children}:{children:ReactNode})=><ViewerActiveStateProvider value={{walkthroughId:id,isActive:true}}>{children}</ViewerActiveStateProvider>});
  await act(()=>textMarkupStore.run(id,{kind:'underline'}));expect(createCopies).toHaveBeenCalledOnce();
  const history=historyCommandForCopies(records)!;expect(history.undo.changes[0].operation.type).toBe('delete');expect(history.redo.changes[0].operation.type).toBe('restore');
  const canonical=normalizeAnnotationStroke(records[0].stroke);expect(canonical.ok).toBe(true);if(!canonical.ok)return;
  const renewed=renewHistoryCommand(history,'undo',[{id:records[0].id,revision:2,updatedAt:'2026-10-24T12:01:00Z',deletedAt:'2026-10-24T12:01:00Z'}]);expect(renewed?.redo.changes[0].operation.expectedRevision).toBe(2);expect(renewed?.redo.changes[0].annotation.stroke.textMarkup).toEqual(canonical.value.textMarkup);
  rerender({rows:{[`${floor}:0`]:JSON.parse(JSON.stringify(records))},active:true});
  await act(()=>textMarkupStore.run(id,{kind:'underline'}));expect(mutate.mock.calls[0][0][0]).toMatchObject({annotation:{id:records[0].id},stroke:null});
 });
 it('does not mutate for a cached inactive viewer',async()=>{
  const createCopies=vi.fn(),mutate=vi.fn();
  renderHook(()=>useTextMarkupCommands({walkthroughId:id,canMutate:true,activeTool:'text-select',annotationsByPage:{},createCopies,mutate}),{wrapper:({children}:{children:ReactNode})=><ViewerActiveStateProvider value={{walkthroughId:id,isActive:false}}>{children}</ViewerActiveStateProvider>});
  await act(()=>textMarkupStore.run(id,{kind:'redact'}));expect(createCopies).not.toHaveBeenCalled();expect(mutate).not.toHaveBeenCalled();
 });
});

describe('read-only markup guard',()=>{
 it('does not write when the active viewer has no edit right',async()=>{
  const createCopies=vi.fn(),mutate=vi.fn();
  renderHook(()=>useTextMarkupCommands({walkthroughId:id,canMutate:false,activeTool:'text-select',annotationsByPage:{},createCopies,mutate}),{wrapper:({children}:{children:ReactNode})=><ViewerActiveStateProvider value={{walkthroughId:id,isActive:true}}>{children}</ViewerActiveStateProvider>});
  await act(()=>textMarkupStore.run(id,{kind:'highlight'}));expect(createCopies).not.toHaveBeenCalled();expect(mutate).not.toHaveBeenCalled();
 });
});
it('creates a page link with its full stable target through the mutation batch',async()=>{
 const createCopies=vi.fn(async()=>[]),mutate=vi.fn();
 renderHook(()=>useTextMarkupCommands({walkthroughId:id,canMutate:true,activeTool:'text-select',annotationsByPage:{},createCopies,mutate}),{wrapper:({children}:{children:ReactNode})=><ViewerActiveStateProvider value={{walkthroughId:id,isActive:true}}>{children}</ViewerActiveStateProvider>});
 const pageTarget={floorId:floor,assetId:'00000000-0000-4000-8000-000000000004',pageIndex:1000001};
 await act(()=>textMarkupStore.run(id,{kind:'link',pageTarget}));
 expect(createCopies).toHaveBeenCalledWith([expect.objectContaining({stroke:expect.objectContaining({textMarkup:expect.objectContaining({kind:'link',pageTarget})})})]);
 expect(textMarkupStore.get(id).error).toBeNull();
});
