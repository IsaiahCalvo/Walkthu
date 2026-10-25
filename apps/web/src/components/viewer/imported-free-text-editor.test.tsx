// @vitest-environment jsdom
import {cleanup,fireEvent,render,screen} from '@testing-library/react';
import {afterEach,expect,it,vi} from 'vitest';
import {ImportedFreeTextEditor} from './imported-free-text-editor';
import type {PdfImportedAnnotation} from './pdf-imported-annotations';
vi.mock('./stroke-layer/text-editor-actions',()=>({TextEditorActions:({onCancel}:{onCancel:()=>void})=><button onClick={onCancel}>Discard changes</button>}));
const mark={id:'1R',left:100,top:100,width:120,height:40,rotation:90,subtype:'FreeText',contents:'Text',metadata:{}} as PdfImportedAnnotation;
afterEach(cleanup);
it('keeps a fixed saved-box center while a non-square rotated editor grows and Discard closes it',()=>{
 const close=vi.fn();render(<ImportedFreeTextEditor walkthroughId="w" annotation={mark} userScale={.5} screenScale={1} pageWidth={600} pageHeight={800} onClose={close}/>);
 const frame=document.querySelector<HTMLElement>('[data-imported-text-frame]');expect(frame).not.toBeNull();expect(frame!.style.transformOrigin).toBe('50% 50%');expect(frame!.style.width).toBe('60px');expect(frame!.style.height).toBe('20px');expect(frame!.style.transform).toBe('rotate(90deg)');
 const input=screen.getByRole('textbox',{name:'Edit imported text'});Object.defineProperty(input,'scrollHeight',{value:100,configurable:true});input.innerText='More lines';fireEvent.input(input);expect(frame!.style.height).toBe('20px');
 fireEvent.click(screen.getByRole('button',{name:'Discard changes'}));expect(close).toHaveBeenCalledOnce();
});
it('keeps the selected text font above the viewer chrome font rule while editing',()=>{
 const props={walkthroughId:'w',annotation:{...mark,sourceText:{fontFamily:'Times New Roman'}},userScale:1,screenScale:1,pageWidth:600,pageHeight:800,onClose:vi.fn()};
 const view=render(<ImportedFreeTextEditor {...props}/>);const input=screen.getByRole('textbox',{name:'Edit imported text'});
 expect(input.style.getPropertyValue('font-family')).toBe('"Times New Roman"');expect(input.style.getPropertyPriority('font-family')).toBe('important');
 view.rerender(<ImportedFreeTextEditor {...props} annotation={{...props.annotation,style:{text:{fontFamily:'Courier New'}}}}/>);
 expect(input.style.getPropertyValue('font-family')).toBe('"Courier New"');
});
