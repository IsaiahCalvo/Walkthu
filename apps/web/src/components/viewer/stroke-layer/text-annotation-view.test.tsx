import {describe,it,expect} from 'vitest';
import {renderToStaticMarkup} from 'react-dom/server';
import {TextAnnotationView} from './text-annotation-view';
import type {AnnotationStroke} from '@/app/actions/annotation-actions';
const points=[{xPct:.1,yPct:.1},{xPct:.6,yPct:.1},{xPct:.6,yPct:.4},{xPct:.1,yPct:.4},{xPct:.1,yPct:.1}];
const stroke:AnnotationStroke={points,geometry:{type:'centerline',segments:[points]},color:'#123456',opacity:.8,widthPx:16,text:{kind:'text',value:'Plain note',fontSizePx:16,format:{borderColor:'#0000ff',fillColor:'#ff0000',borderWidth:4,borderOpacity:.3,fillOpacity:.4}}};
describe('plain Text paint',()=>{
 it.each(['solid','dashed','dotted'] as const)('renders saved %s paint in native SVG',lineStyle=>{
  const svg=renderToStaticMarkup(<svg><TextAnnotationView stroke={{...stroke,lineStyle}} width={800} height={600}/></svg>);
  expect(svg).toContain('fill="#ff0000"');expect(svg).toContain('stroke="#0000ff"');expect(svg).toContain('stroke-width="4"');expect(svg).toContain('fill-opacity="0.4"');expect(svg).toContain('stroke-opacity="0.3"');
  if(lineStyle!=='solid')expect(svg).toContain(`stroke-dasharray="${lineStyle==='dashed'?'6 4':'2 4'}"`);
 });
 it('keeps legacy unpainted text borderless',()=>{
  const svg=renderToStaticMarkup(<svg><TextAnnotationView stroke={{...stroke,text:{...stroke.text!,format:undefined}}} width={800} height={600}/></svg>);expect(svg).not.toContain('<rect');
 });
});
