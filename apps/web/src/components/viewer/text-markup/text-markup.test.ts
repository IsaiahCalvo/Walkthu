import {describe,it,expect} from 'vitest';
import {buildTextMarkupStroke,clientRectToNormalizedQuad} from './text-markup-model';
import {normalizeAnnotationStroke} from '@/lib/annotation-mutation';
import {mapSourceAnnotation} from '@/lib/pdf-export/annotation-mapping';
const quad=[{xPct:.1,yPct:.2},{xPct:.4,yPct:.2},{xPct:.1,yPct:.25},{xPct:.4,yPct:.25}] as const;
describe('native text markup',()=>{
 it('persists every markup with quads and stable native export identity',()=>{
  for(const kind of ['highlight','underline','strikeout','squiggly','redact','link'] as const){
   const stroke=buildTextMarkupStroke({kind,quads:[[...quad]],text:'Selected text',url:kind==='link'?'https://example.com':undefined});
   const normalized=normalizeAnnotationStroke(JSON.parse(JSON.stringify(stroke)));
   expect(normalized.ok).toBe(true);if(!normalized.ok)return;
   expect(normalized.value.textMarkup?.quads).toEqual([quad]);
   expect(mapSourceAnnotation({id:'mark-1',kind:'pen',stroke:normalized.value})[0]).toMatchObject({type:'text-markup',id:'mark-1',kind});
  }
 });
 it('rejects unsafe links and invalid quad metadata',()=>{
  expect(()=>buildTextMarkupStroke({kind:'link',quads:[[...quad]],text:'bad',url:'javascript:alert(1)'})).toThrow();
  const stroke=buildTextMarkupStroke({kind:'highlight',quads:[[...quad]],text:'text'});
  expect(normalizeAnnotationStroke({...stroke,textMarkup:{...stroke.textMarkup,quads:[[...quad.slice(0,3)]]}}).ok).toBe(false);
  expect(normalizeAnnotationStroke({...stroke,textMarkup:{...stroke.textMarkup,applied:true}}).ok).toBe(false);
 });
 it('undoes page view rotation and mirror without undoing intrinsic PDF rotation',()=>{
  const q=clientRectToNormalizedQuad({left:60,right:80,top:40,bottom:70},{left:10,top:20,width:100,height:100},{rotation:90,mirrorH:true});
  expect(q).toEqual([{xPct:.2,yPct:.5},{xPct:.5,yPct:.5},{xPct:.2,yPct:.7},{xPct:.5,yPct:.7}]);
 });
});

it('persists stable copied-page identity and rejects malformed targets',()=>{
 const base=buildTextMarkupStroke({kind:'link',quads:[[...quad]],text:'link',url:'https://example.com'});
 const pageTarget={floorId:'11111111-1111-4111-8111-111111111111',assetId:'22222222-2222-4222-8222-222222222222',pageIndex:1000001};
 const stroke={...base,textMarkup:{...base.textMarkup!,url:undefined,pageTarget}};
 expect(normalizeAnnotationStroke(JSON.parse(JSON.stringify(stroke))).ok).toBe(true);
 for(const bad of [{...pageTarget,pageIndex:-1},{...pageTarget,pageIndex:2147483648},{...pageTarget,assetId:''},{...pageTarget,extra:true}])expect(normalizeAnnotationStroke({...stroke,textMarkup:{...stroke.textMarkup,pageTarget:bad}}).ok).toBe(false);
});
