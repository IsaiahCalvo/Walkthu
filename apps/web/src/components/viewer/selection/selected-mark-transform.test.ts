// @vitest-environment jsdom
import {it,expect,vi} from 'vitest';
vi.mock('./selected-mark-commands',()=>({runSelectedMarkCommand:vi.fn()}));
import {beginSelectedMarkTransform} from './selected-mark-transform';
import {resizedImportedAnnotation} from '../pdf-imported-annotation-overlay-model';
import type {SelectedMarkHost} from './selected-mark-host';
import type {PointerEvent} from 'react';
it.each(['mr','br'])('routes a rotated single imported %s handle through its rotation-aware owner',handle=>{
 const original={id:'8R',subtype:'Square',label:'',contents:'',left:80,top:80,width:40,height:20,rotation:90,originalRect:[0,0,40,20],metadata:{}};
 const resizeImported=vi.fn();const host={kind:'imported',walkthroughId:'w',boxes:[{left:90,top:70,width:20,height:40}],locked:false,pending:false,data:{width:200,height:200,screenRect:{left:0,top:0,width:200,height:200},imported:{annotations:[original]}},resizeImported} as unknown as SelectedMarkHost;
 const event={button:0,preventDefault:vi.fn(),stopPropagation:vi.fn(),clientX:100,clientY:110,pointerId:1} as unknown as PointerEvent<Element>;
 expect(beginSelectedMarkTransform([host],event,'resize',handle)).toBe(true);expect(resizeImported).toHaveBeenCalledWith(event,handle);
 const result=resizedImportedAnnotation(handle==='mr'?'resize-e':'resize-se',original,handle==='mr'?0:-10,10,200,200);expect(result.width).toBeCloseTo(50);if(handle==='br')expect(result.height).toBeCloseTo(30);
});

it.each([1,2])('does not start a selection transform from button %s',button=>{
 const resizeImported=vi.fn();
 const host={kind:'imported',walkthroughId:'w',boxes:[{left:0,top:0,width:20,height:20}],locked:false,pending:false,data:{width:200,height:200,screenRect:{left:0,top:0,width:200,height:200},imported:{annotations:[{id:'a'}]}},resizeImported} as unknown as SelectedMarkHost;
 const event={button,preventDefault:vi.fn(),stopPropagation:vi.fn(),pointerId:2} as unknown as PointerEvent<Element>;
 expect(beginSelectedMarkTransform([host],event,'resize','tl')).toBe(false);
 expect(resizeImported).not.toHaveBeenCalled();
});
