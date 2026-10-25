// @vitest-environment jsdom
import {cleanup,fireEvent,render,screen} from '@testing-library/react';
import {afterEach,it,expect,vi} from 'vitest';
import {AnnotationToolDock} from './annotation-tool-dock';
import {ShapeEndControl,CloudBumpControl} from './shape-style-controls';
import {TextAnnotationView} from './stroke-layer/text-annotation-view';
import {shapePaintModel} from './stroke-layer/shape-render-model';
import {textCloudStroke} from './stroke-layer/text-cloud-stroke';
import {normalizeAnnotationStroke} from '@/lib/annotation-mutation';
afterEach(cleanup);
it('offers End/Both/None with source default restoration',()=>{
 const change=vi.fn();render(<ShapeEndControl style={{color:'#000000',widthPx:2,opacity:1,shapeStyle:{arrowheadStyle:'none'}}} onChange={change}/>);
 fireEvent.click(screen.getByRole('button',{name:'Arrow ends'}));expect(screen.getAllByRole('option').map(n=>n.textContent)).toEqual(['End','Both','None']);fireEvent.click(screen.getByRole('option',{name:'Both'}));expect(change).toHaveBeenCalledWith({shapeStyle:{arrowheadStyle:'solidTriangle',startArrowheadStyle:'solidTriangle'}});
});
it('clamps the source Bump input and ignores nonnumeric values',()=>{
 const change=vi.fn();render(<CloudBumpControl onChange={change}/>);const field=screen.getByRole('textbox',{name:'Cloud bump size'});
 fireEvent.change(field,{target:{value:'21'}});expect(change).toHaveBeenLastCalledWith(20);fireEvent.change(field,{target:{value:''}});expect(change).toHaveBeenLastCalledWith(1);fireEvent.change(field,{target:{value:'bad'}});expect(change).toHaveBeenCalledTimes(2);
});
it.each(['shape-arrow','shape-line','shape-polyline'] as const)('limits Arrowhead and Arrow ends slots to the Arrow tool: %s',tool=>{
 render(<AnnotationToolDock activeTool={tool}/>);expect(!!screen.queryByRole('button',{name:'Arrow ends'})).toBe(tool==='shape-arrow');expect(!!screen.queryByRole('button',{name:'Arrowhead'})).toBe(tool==='shape-arrow');
});
it.each(['text','callout'] as const)('draws source cloud curves with independent paint and a stored Bump size: %s',kind=>{
 const corners=[{xPct:.3,yPct:.3},{xPct:.6,yPct:.3},{xPct:.6,yPct:.5},{xPct:.3,yPct:.5}],points=[...corners,corners[0]!],format={cloudIntensity:12,fillColor:'#abcdef',fillOpacity:.4,borderOpacity:.3,borderWidth:3};
 const stroke={points,geometry:{type:'centerline' as const,segments:kind==='callout'?[points,[{xPct:.3,yPct:.4},{xPct:.2,yPct:.4},{xPct:.1,yPct:.2}]]:[points]},color:'#123456',widthPx:2,opacity:1,lineStyle:'cloud' as const,text:{kind,value:'Cloud note',fontSizePx:16,format}};
 expect(normalizeAnnotationStroke(stroke)).toMatchObject({ok:true,value:{text:{format:{cloudIntensity:12}}}});
 expect(normalizeAnnotationStroke({...stroke,text:{...stroke.text,format:{...format,cloudIntensity:21}}}).ok).toBe(false);
 const {container}=render(<svg><TextAnnotationView stroke={stroke} width={1200} height={960}/></svg>);expect([...container.querySelectorAll('path')].some(path=>path.getAttribute('d')?.includes('C'))).toBe(true);expect(container.querySelector('path[fill-opacity="0.4"]')).toBeTruthy();
 const a=shapePaintModel(textCloudStroke(corners,format,stroke.color,1,kind==='callout'),1200,960)!.cloud!;const b=shapePaintModel(textCloudStroke(corners,{...format,cloudIntensity:2},stroke.color,1,kind==='callout'),1200,960)!.cloud!;expect(a.outline).not.toEqual(b.outline);
 if(kind==='callout')expect(container.querySelector('[data-callout-leader] polyline')?.getAttribute('stroke-dasharray')).toBeNull();
});
