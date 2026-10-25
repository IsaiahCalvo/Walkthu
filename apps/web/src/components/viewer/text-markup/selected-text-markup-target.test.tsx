// @vitest-environment jsdom
import {act,renderHook,render,screen,fireEvent,cleanup} from '@testing-library/react';
import {it,expect,vi,afterEach} from 'vitest';
import {ViewerActiveStateProvider} from '../viewer-active-state';
import {useSelectedMarkHost,type SelectedMarkHost} from '../selection/selected-mark-host';
import {useTextMarkupCommands} from './use-text-markup-commands';
import {TextMarkupToolbar} from './text-markup-toolbar';
import {textMarkupStore} from './text-markup-store';
import {buildTextMarkupStroke} from './text-markup-model';
import type {AnnotationRecord} from '@/lib/walkthroughs';
const quads=[[{xPct:.1,yPct:.1},{xPct:.4,yPct:.1},{xPct:.1,yPct:.2},{xPct:.4,yPct:.2}]] as import('@/lib/annotation-text-markup').TextMarkupQuad[];
const record={id:'mark',floor_id:'floor',pageIndex:0,revision:1,kind:'pen',stroke:buildTextMarkupStroke({kind:'highlight',quads,text:'Selected saved text'})} as AnnotationRecord;
const host={key:'selected-markup-test',walkthroughId:'markup-target',pageKey:'floor:0',kind:'native',boxes:[{left:100,top:100,width:100,height:20}],locked:false,pending:false,gesture:false,data:{native:[record],width:100,height:100}} as SelectedMarkHost;
afterEach(cleanup);
it('applies/removes markup on picked saved quads without making a native range',async()=>{
 const createCopies=vi.fn<(copies:unknown[])=>Promise<AnnotationRecord[]>>(async()=>[]),mutate=vi.fn<(changes:unknown[],id:string)=>Promise<void>>(async()=>{});
 textMarkupStore.set('markup-target',{selection:null,busy:false,records:[]});
 const Wrapper=({children}:{children:React.ReactNode})=><ViewerActiveStateProvider value={{walkthroughId:'markup-target',isActive:true}}>{children}</ViewerActiveStateProvider>;
 renderHook(()=>{useSelectedMarkHost(host);useTextMarkupCommands({walkthroughId:'markup-target',activeTool:'select',canMutate:true,annotationsByPage:{'floor:0':[record]},createCopies,mutate});},{wrapper:Wrapper});
 render(<Wrapper><TextMarkupToolbar walkthroughId="markup-target" activeTool="select"/></Wrapper>);
 expect(screen.getByRole('button',{name:'Remove Highlight'})).toBeTruthy();expect(screen.getByRole('button',{name:'Blend'})).toBeTruthy();expect(screen.queryByRole('toolbar',{name:'Text selection actions'})).toBeNull();
 await act(async()=>fireEvent.click(screen.getByRole('button',{name:'Apply Underline'})));
 expect(createCopies.mock.calls[0]![0]).toEqual([expect.objectContaining({stroke:expect.objectContaining({textMarkup:expect.objectContaining({kind:'underline',quads})})})]);
 await act(()=>textMarkupStore.run('markup-target',{kind:'highlight'}));expect(mutate.mock.calls[0]![0]).toEqual([{annotation:record,stroke:null}]);expect(textMarkupStore.get('markup-target').selection).toBeNull();
});
it.each(['locked','pending'])('rejects picked %s markup commands',async field=>{
 const createCopies=vi.fn(),mutate=vi.fn();textMarkupStore.set('markup-target',{selection:null,busy:false});
 renderHook(()=>{useSelectedMarkHost({...host,[field]:true});useTextMarkupCommands({walkthroughId:'markup-target',activeTool:'select',canMutate:true,annotationsByPage:{'floor:0':[record]},createCopies,mutate});},{wrapper:({children})=><ViewerActiveStateProvider value={{walkthroughId:'markup-target',isActive:true}}>{children}</ViewerActiveStateProvider>});
 await act(()=>textMarkupStore.run('markup-target',{kind:'highlight'}));expect(mutate).not.toHaveBeenCalled();expect(createCopies).not.toHaveBeenCalled();
});
it('uses a new Text Select range instead of an old picked mark',async()=>{
 const createCopies=vi.fn(async()=>[]),mutate=vi.fn();
 const next=quads.map(quad=>quad.map(point=>({...point,yPct:point.yPct+.4}))) as typeof quads;
 textMarkupStore.set('markup-target',{selection:{text:'New range',anchor:{left:100,top:300,width:100,height:20},pages:[{floorId:'floor',pageIndex:0,pageNumber:1,text:'New range',quads:next}]},busy:false});
 renderHook(()=>{useSelectedMarkHost(host);useTextMarkupCommands({walkthroughId:'markup-target',activeTool:'text-select',canMutate:true,annotationsByPage:{'floor:0':[record]},createCopies,mutate});},{wrapper:({children})=><ViewerActiveStateProvider value={{walkthroughId:'markup-target',isActive:true}}>{children}</ViewerActiveStateProvider>});
 await act(()=>textMarkupStore.run('markup-target',{kind:'highlight'}));
 expect(mutate).not.toHaveBeenCalled();expect(createCopies).toHaveBeenCalledWith([expect.objectContaining({stroke:expect.objectContaining({textMarkup:expect.objectContaining({quads:next,text:'New range'})})})]);
});
it('keeps the picked mark as the main Blend target after applying another type',async()=>{
 const run=vi.fn(async()=>{}),unbind=textMarkupStore.bind('markup-target',run);textMarkupStore.set('markup-target',{selection:null,busy:false,records:[record]});
 const Wrapper=({children}:{children:React.ReactNode})=><ViewerActiveStateProvider value={{walkthroughId:'markup-target',isActive:true}}>{children}</ViewerActiveStateProvider>;
 renderHook(()=>useSelectedMarkHost(host),{wrapper:Wrapper});render(<Wrapper><TextMarkupToolbar walkthroughId="markup-target" activeTool="select"/></Wrapper>);
 fireEvent.click(screen.getByRole('button',{name:'Apply Underline'}));fireEvent.click(screen.getByRole('button',{name:'Blend'}));fireEvent.click(screen.getByRole('option',{name:'Solid'}));expect(run).toHaveBeenLastCalledWith({kind:'highlight',overlapMode:'uniform'});unbind();
});
