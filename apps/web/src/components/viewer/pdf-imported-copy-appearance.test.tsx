// @vitest-environment jsdom
import {it,expect} from 'vitest';
import {renderToStaticMarkup} from 'react-dom/server';
import {PdfImportedAnnotationItem} from './pdf-imported-annotation-overlay-components';
import type {PdfImportedAnnotation} from './pdf-imported-annotations';
function html(annotation:PdfImportedAnnotation){return renderToStaticMarkup(<PdfImportedAnnotationItem annotation={annotation} appearance={{canvas:document.createElement('canvas'),rasterScale:2}} selected={false} interactive={false} userScale={1} pageKey='f:0' onSelect={()=>{}} startDrag={()=>{}} moveDrag={()=>{}} stopDrag={()=>{}}/>);}
it.each(['FreeText','Ink','Circle'])('preserves the source %s AP on unchanged Duplicate/Paste with default or non-default opacity',subtype=>{
 for(const opacity of [1,.6]){const original:PdfImportedAnnotation={id:'8R',subtype,label:'Distinctive AP',contents:'stored text',left:10,top:10,width:80,height:40,rotation:0,sourceOpacity:opacity,originalRect:[10,10,90,50],metadata:{hasAppearance:true}};const copy={...original,id:'copy:11111111-1111-4111-8111-111111111111',copySourceId:'8R',style:{opacity,order:1024,locked:false}};
  for(const mark of [original,copy]){expect(html(mark)).toContain('data-pdf-imported-annotation-appearance-id');expect(html(mark)).not.toContain('data-pdf-imported-annotation-styled');expect(html(mark)).not.toContain('Arial,sans-serif');}
 }
});
it('still applies a genuinely different opacity edit',()=>{const mark:PdfImportedAnnotation={id:'8R',subtype:'Circle',label:'',contents:'',left:10,top:10,width:40,height:40,rotation:0,sourceOpacity:.6,originalRect:[10,10,50,50],metadata:{},style:{opacity:.3}};expect(html(mark)).toContain('data-pdf-imported-annotation-styled');expect(html(mark)).toContain('0.3');});
