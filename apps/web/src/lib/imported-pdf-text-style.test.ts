import {it,expect} from 'vitest';
import {validImportedPdfAnnotationStyle,parsePersistedImportedPdfAnnotationEdit} from './imported-pdf-annotation-edit-contract';
it('accepts bounded optional text styles while keeping old styles and rejecting unknown nested keys',()=>{
 expect(validImportedPdfAnnotationStyle({color:'#ff0000',widthPx:2,text:{value:'Two\nlines',fontSizePx:24,fontFamily:'Times New Roman',bold:true,italic:true,underline:true,strike:true,textAlign:'center',verticalAlign:'bottom',color:'#123456'}})).toBe(true);
 expect(validImportedPdfAnnotationStyle({color:'#ff0000',widthPx:2})).toBe(true);
 for(const text of [{fontSizePx:0},{fontSizePx:201},{fontFamily:'x;url()'},{value:'x'.repeat(8193)},{bold:'true'},{textAlign:'else'},{verticalAlign:'else'},{arbitrary:true},null])expect(validImportedPdfAnnotationStyle({text})).toBe(false);
 const row={sourceId:'12R',box:{leftPct:.1,topPct:.1,widthPct:.3,heightPct:.2},rotationDeg:0,hidden:false,revision:1,updatedAt:'2026-10-25T00:00:00Z',style:{text:{value:'saved',bold:true}}};
 expect(parsePersistedImportedPdfAnnotationEdit(JSON.parse(JSON.stringify(row)))).toEqual(row);
});
it('accepts bounded Cloud bump while old styles remain valid',()=>{
 expect(validImportedPdfAnnotationStyle({lineStyle:'cloud',cloudIntensity:8})).toBe(true);
 for(const cloudIntensity of [0,21,NaN,'8',null])expect(validImportedPdfAnnotationStyle({cloudIntensity})).toBe(false);
});
