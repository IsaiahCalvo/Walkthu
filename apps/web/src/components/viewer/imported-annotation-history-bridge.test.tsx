// @vitest-environment jsdom
import {useEffect} from 'react';
import {act,cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react';
import {afterEach,describe,expect,it,vi} from 'vitest';
const mocks=vi.hoisted(()=>({imported:vi.fn(),native:vi.fn()}));
vi.mock('@/app/actions/imported-pdf-annotation-actions',()=>({commitImportedPdfAnnotationEditsAction:mocks.imported}));
vi.mock('@/app/actions/annotation-actions',()=>({mutateSavedAnnotationsAction:mocks.native}));
import {onImportedHistory,onImportedHistoryEdits,publishImportedHistory,replayImportedHistory,type ImportedHistoryPayload} from './imported-annotation-history-bridge';
import {registerPageHistory} from './page-history-bridge';
import {useAnnotationHistoryActions} from './stroke-layer/use-annotation-history-actions';
import {useUndoStack} from './stroke-layer/use-undo-stack';
import type {AnnotationHistoryPayload} from './stroke-layer/annotation-history-mutation';
const scope={walkthroughId:'11111111-1111-4111-8111-111111111111',floorId:'22222222-2222-4222-8222-222222222222',assetId:'33333333-3333-4333-8333-333333333333',sourceAssetId:'44444444-4444-4444-8444-444444444444',pageIndex:0};
const payload=(leftPct:number):ImportedHistoryPayload=>({scope,edits:['a','b'].map((sourceId,i)=>({sourceId,box:{leftPct:leftPct+i*.2,topPct:.1,widthPct:.1,heightPct:.1},rotationDeg:0,hidden:false,expectedRevision:1}))});
function Harness(){
 const apply=useAnnotationHistoryActions({walkthroughId:scope.walkthroughId,setAnnotationPatch:()=>{},markAnnotationDeleted:()=>{},restoreAnnotationDeleted:()=>{}});
 const stack=useUndoStack<AnnotationHistoryPayload>({walkthroughId:scope.walkthroughId,ownsActiveViewer:true,apply});
 useEffect(()=>onImportedHistory(stack.commit),[stack.commit]);
 return <><button onClick={()=>stack.commit({walkthroughId:scope.walkthroughId,undo:{mutationId:'native-undo',changes:[]},redo:{mutationId:'native-redo',changes:[]}})}>Native edit</button><button onClick={()=>stack.commit({walkthroughId:scope.walkthroughId,undo:{mutationId:"page-undo",changes:[],pageOrder:[{floorId:scope.floorId,assetId:scope.assetId,pageIndex:0}]},redo:{mutationId:"page-redo",changes:[],pageOrder:[{floorId:scope.floorId,assetId:scope.assetId,pageIndex:1}]}})}>Page edit</button><button disabled={!stack.canUndo} onClick={()=>void stack.undo()}>Undo</button><button disabled={!stack.canRedo} onClick={()=>void stack.redo()}>Redo</button></>;
}
afterEach(()=>{cleanup();vi.clearAllMocks();});
describe('imported group chronological history',()=>{
 it('undoes a later native command first, then the imported group once, and renews both revisions for redo',async()=>{
  const order:string[]=[];let revision=1;
  mocks.native.mockImplementation(async()=>{order.push('native');return {ok:true,annotations:[]};});
  mocks.imported.mockImplementation(async(args:{edits:ImportedHistoryPayload['edits']})=>{order.push('imported');revision++;return {ok:true,edits:args.edits.map(edit=>({...edit,revision,updatedAt:'2026-10-24T00:00:00Z'}))};});
  const delivered=vi.fn(),remove=onImportedHistoryEdits(scope,delivered);
  try{
   render(<Harness/>);act(()=>publishImportedHistory({walkthroughId:scope.walkthroughId,undo:{mutationId:'import-undo',changes:[],importedEdits:payload(.1)},redo:{mutationId:'import-redo',changes:[],importedEdits:payload(.15)}},payload(.15).edits.map(edit=>({...edit,expectedRevision:0}))));
   fireEvent.click(screen.getByText('Native edit'));fireEvent.click(screen.getByText('Undo'));await waitFor(()=>expect(mocks.native).toHaveBeenCalledTimes(1));
   await waitFor(()=>expect((screen.getByText('Undo') as HTMLButtonElement).disabled).toBe(false));fireEvent.click(screen.getByText('Undo'));await waitFor(()=>expect(delivered).toHaveBeenCalledTimes(1));
   expect(order).toEqual(['native','imported']);expect(mocks.imported.mock.calls[0]![0].edits).toHaveLength(2);
   await waitFor(()=>expect((screen.getByText('Redo') as HTMLButtonElement).disabled).toBe(false));fireEvent.click(screen.getByText('Redo'));await waitFor(()=>expect(delivered).toHaveBeenCalledTimes(2));
   expect(mocks.imported.mock.calls[1]![0].edits.map((edit:{expectedRevision:number})=>edit.expectedRevision)).toEqual([2,2]);
   expect(mocks.imported.mock.calls[1]![0].edits[0].box.leftPct).toBe(.15);
  }finally{remove();}
 });
});


function savedCommand(name:string,before:number,after:number,revision:number){
 const historyPayload=(left:number)=>({...payload(left),edits:payload(left).edits.map(edit=>({...edit,sourceId:`${name}-${edit.sourceId}`,expectedRevision:revision}))});
 return {walkthroughId:scope.walkthroughId,undo:{mutationId:crypto.randomUUID(),changes:[],importedEdits:historyPayload(before)},redo:{mutationId:crypto.randomUUID(),changes:[],importedEdits:historyPayload(after)}};
}
function publishConfirmed(command:ReturnType<typeof savedCommand>){
 publishImportedHistory(command,command.redo.importedEdits.edits.map(edit=>({...edit,expectedRevision:edit.expectedRevision-1})));
}

it('rebases two confirmed group saves through strict revisions with native and page commands between them',async()=>{
 let revision=2;const order:string[]=[];
 mocks.native.mockImplementation(async()=>{order.push('native');return {ok:true,annotations:[]};});
 mocks.imported.mockImplementation(async(args:{edits:ImportedHistoryPayload['edits']})=>{
  if(args.edits.some(edit=>edit.expectedRevision!==revision))return {ok:false,reason:'revision conflict'};
  order.push(`imported:${args.edits[0]!.box.leftPct}`);revision++;
  return {ok:true,edits:args.edits.map(edit=>({...edit,revision,updatedAt:'2026-10-24T00:00:00Z'}))};
 });
 const unregister=registerPageHistory(scope.walkthroughId,async()=>{order.push('page');return true;});
 try {
  render(<Harness/>);
  act(()=>publishConfirmed(savedCommand('sequential',.1,.15,1)));
  fireEvent.click(screen.getByText('Native edit'));fireEvent.click(screen.getByText('Page edit'));
  act(()=>publishConfirmed(savedCommand('sequential',.15,.2,2)));
  for(let i=1;i<=4;i++){fireEvent.click(screen.getByText('Undo'));await waitFor(()=>expect(order).toHaveLength(i));await waitFor(()=>expect((screen.getByText('Redo') as HTMLButtonElement).disabled).toBe(false));}
  expect(order).toEqual(['imported:0.15','page','native','imported:0.1']);
  for(let i=5;i<=8;i++){fireEvent.click(screen.getByText('Redo'));await waitFor(()=>expect(order).toHaveLength(i));await waitFor(()=>expect((screen.getByText('Undo') as HTMLButtonElement).disabled).toBe(false));}
  expect(order).toEqual(['imported:0.15','page','native','imported:0.1','imported:0.15','native','page','imported:0.2']);
  expect(mocks.imported.mock.calls.map(call=>call[0].edits.map((edit:{expectedRevision:number})=>edit.expectedRevision))).toEqual([[2,2],[3,3],[4,4],[5,5]]);
 }finally{unregister();}
});

it('does not rebase across an outside writer even after a later local save and undo',async()=>{
 let revision=3;
 mocks.imported.mockImplementation(async(args:{edits:ImportedHistoryPayload['edits']})=>{
  if(args.edits.some(edit=>edit.expectedRevision!==revision))return {ok:false,reason:'revision conflict'};
  revision++;return {ok:true,edits:args.edits.map(edit=>({...edit,revision,updatedAt:'2026-10-24T00:00:00Z'}))};
 });
 const first=savedCommand('external-gap',.1,.15,1),later=savedCommand('external-gap',.25,.3,3);
 publishConfirmed(first);
 // Revision 2 belongs to another writer; only our actual 2 -> 3 save is recorded.
 publishConfirmed(later);
 expect((await replayImportedHistory(later.undo.importedEdits,later.undo.mutationId)).ok).toBe(true);
 expect((await replayImportedHistory(first.undo.importedEdits,first.undo.mutationId)).ok).toBe(false);
 expect(revision).toBe(4);
 expect(mocks.imported.mock.calls.map(call=>call[0].edits[0].expectedRevision)).toEqual([3,1]);
});

it('rebases only the shared members when successive imported groups overlap',async()=>{
 const revisions=new Map([['overlap-a',1],['overlap-b',2],['overlap-c',1]]);
 mocks.imported.mockImplementation(async(args:{edits:ImportedHistoryPayload['edits']})=>{
  if(args.edits.some(edit=>edit.expectedRevision!==revisions.get(edit.sourceId)))return {ok:false,reason:'revision conflict'};
  return {ok:true,edits:args.edits.map(edit=>{const revision=revisions.get(edit.sourceId)!+1;revisions.set(edit.sourceId,revision);return {...edit,revision,updatedAt:'2026-10-24T00:00:00Z'};})};
 });
 const first=savedCommand('overlap',.1,.15,1),second=savedCommand('overlap',.15,.2,1);
 for(const direction of ['undo','redo'] as const)second[direction].importedEdits.edits=second[direction].importedEdits.edits.map((edit,i)=>({...edit,sourceId:i===0?'overlap-b':'overlap-c',expectedRevision:i===0?2:1}));
 render(<Harness/>);act(()=>publishConfirmed(first));act(()=>publishConfirmed(second));
 for(const [index,button] of ['Undo','Undo','Redo','Redo'].entries()){
  fireEvent.click(screen.getByText(button));await waitFor(()=>expect(mocks.imported).toHaveBeenCalledTimes(index+1));
  await waitFor(()=>expect((screen.getByText(button==='Undo'?'Redo':'Undo') as HTMLButtonElement).disabled).toBe(false));
 }
 expect(mocks.imported.mock.calls.map(call=>call[0].edits.map((edit:{sourceId:string;expectedRevision:number})=>[edit.sourceId,edit.expectedRevision]))).toEqual([
  [['overlap-b',2],['overlap-c',1]], [['overlap-a',1],['overlap-b',3]],
  [['overlap-a',2],['overlap-b',4]], [['overlap-b',5],['overlap-c',2]],
 ]);
 expect([...revisions.values()]).toEqual([3,6,3]);
});
