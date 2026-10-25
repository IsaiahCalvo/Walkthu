import {it,expect} from 'vitest';
import {importedTextPatch,importedTextFormat} from './imported-text-model';
import type {PdfImportedAnnotation} from '../pdf-imported-annotations';
const mark={subtype:'FreeText',contents:'original',metadata:{color:'#ff0000',fillColor:'#eeeeee',borderWidth:2},sourceText:{value:'original',fontSizePx:64/3,fontFamily:'Helv',color:'#112233'},sourceOpacity:.6} as PdfImportedAnnotation;
it('keeps source DA text defaults separate from C, IC and BS',()=>{expect(importedTextFormat(mark)).toMatchObject({fontFamily:'Helv',borderColor:'#ff0000',fillColor:'#eeeeee',borderWidth:8/3});});
it('does not flatten typography or materialize source defaults for basic border/fill edits',()=>{
 expect(importedTextPatch(mark,{format:{...importedTextFormat(mark),borderWidth:8,fillColor:'#abcdef'}})).toEqual({widthPx:8,fillColor:'#abcdef'});
 expect(importedTextPatch(mark,{color:'#0000ff'})).toEqual({text:{color:'#0000ff'}});
});
it('maps Cloud bump as border paint without a uniform text rewrite',()=>{
 expect(importedTextPatch(mark,{format:{...importedTextFormat(mark),cloudIntensity:8}})).toEqual({cloudIntensity:8});
});
