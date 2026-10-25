// @vitest-environment jsdom
import {beforeEach,describe,expect,it} from 'vitest';
import {snappedSelectionMove} from './selection-move-snapping';
import {moveImportedSelection} from '../pdf-imported-annotation-snapping';
import type {PdfImportedAnnotation} from '../pdf-imported-annotations';
const options={boxes:[{left:10,top:20,width:20,height:20},{left:40,top:20,width:20,height:20}],targets:[{left:100,top:100,width:20,height:20}],dx:35,dy:20,width:300,height:300,inverseScale:1,event:{}};
const mark=(id:string,left:number,rotation=0):PdfImportedAnnotation=>({id,left,top:20,width:20,height:20,rotation,subtype:'Square',label:'Rectangle',contents:'',metadata:{},originalRect:[left,20,left+20,40]});
describe('Survey selected frame snapping',()=>{
 beforeEach(()=>localStorage.clear());
 it('snaps the union frame by six screen pixels and preserves member spacing',()=>{
  const result=snappedSelectionMove(options);expect(result.dx).toBe(40);expect(result.dy).toBe(20);expect(result.guides?.lines.length).toBeGreaterThan(0);
  const moved=moveImportedSelection({...options,annotations:[mark('a',10),mark('b',40)]});expect(moved.annotations.map(a=>a.left)).toEqual([50,80]);
 });
 it('honors Alt and keeps the snap tolerance fixed in screen pixels',()=>{
  expect(snappedSelectionMove({...options,event:{altKey:true}}).dx).toBe(35);
  expect(snappedSelectionMove({...options,inverseScale:.5}).dx).toBe(35);
  expect(snappedSelectionMove({...options,inverseScale:2}).dx).toBe(40);
 });
 it('clamps the whole frame once without changing relative positions or rotation',()=>{
  const result=moveImportedSelection({...options,annotations:[mark('a',10,90),mark('b',40,90)],dx:500});
  expect(result.annotations.map(a=>a.left)).toEqual([250,280]);expect(result.annotations.map(a=>a.rotation)).toEqual([90,90]);
 });
 it('does not make a freehand imported mark snap on its own',()=>{
  const ink={...mark('a',40),subtype:'Ink'};
  expect(moveImportedSelection({...options,annotations:[ink]}).dx).toBe(35);
 });
});
