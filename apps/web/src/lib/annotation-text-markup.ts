export type TextMarkupPoint = {xPct:number;yPct:number};
/** PDF display coordinates before the user's page rotation/mirror, in TL/TR/BL/BR order. */
export type TextMarkupQuad = [TextMarkupPoint,TextMarkupPoint,TextMarkupPoint,TextMarkupPoint];
export type TextMarkupKind = 'highlight'|'underline'|'strikeout'|'squiggly'|'redact'|'link';
export type TextMarkupPageTarget = {floorId:string;assetId:string;pageIndex:number};
export type AnnotationTextMarkup = {kind:TextMarkupKind;quads:TextMarkupQuad[];text:string;url?:string;pageNumber?:number;pageTarget?:TextMarkupPageTarget;applied?:boolean;overlapMode?:"layered"|"uniform"};
export function safeTextMarkupUrl(value:string):string|null {
 const raw=value.trim();if(!raw||raw.length>2048)return null;
 try {const url=new URL(/^[a-z][a-z\d+.-]*:/i.test(raw)?raw:`https://${raw}`);
  return ['http:','https:','mailto:'].includes(url.protocol)&&!url.username&&!url.password&&(url.protocol!=='mailto:'||Boolean(url.pathname)) ? url.href:null;
 }catch{return null;}
}
export function validTextMarkup(value:unknown):value is AnnotationTextMarkup {
 if(!value||typeof value!=='object'||Array.isArray(value))return false;
 const m=value as AnnotationTextMarkup;
 if(Object.keys(m).some(key=>!['kind','quads','text','url','pageNumber','pageTarget','applied','overlapMode'].includes(key))||!['highlight','underline','strikeout','squiggly','redact','link'].includes(m.kind)||typeof m.text!=='string'||m.text.length>16000||!Array.isArray(m.quads)||!m.quads.length||m.quads.length>32)return false;
 if(!m.quads.every(q=>Array.isArray(q)&&q.length===4&&q.every(p=>p&&Object.keys(p).length===2&&Number.isFinite(p.xPct)&&Number.isFinite(p.yPct)&&p.xPct>=0&&p.xPct<=1&&p.yPct>=0&&p.yPct<=1)&&q[0].xPct<q[1].xPct&&q[0].yPct<q[2].yPct&&q[0].xPct===q[2].xPct&&q[1].xPct===q[3].xPct&&q[0].yPct===q[1].yPct&&q[2].yPct===q[3].yPct))return false;
 if(m.overlapMode!==undefined&&!['layered','uniform'].includes(m.overlapMode))return false;
 if(m.applied!==undefined&&(m.kind!=='redact'||typeof m.applied!=='boolean'))return false;
 if(m.pageTarget!==undefined){const target=m.pageTarget;if(!target||typeof target!=='object'||Array.isArray(target)||Object.keys(target).length!==3||!['floorId','assetId'].every(key=>typeof target[key as 'floorId'|'assetId']==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(target[key as 'floorId'|'assetId']))||!Number.isInteger(target.pageIndex)||target.pageIndex<0||target.pageIndex>2147483647)return false;}
 if(m.kind==='link'&&m.pageTarget)return m.url===undefined&&m.pageNumber===undefined;
 if(m.kind==='link')return (typeof m.url==='string'&&safeTextMarkupUrl(m.url)===m.url&&m.pageNumber===undefined)||(m.url===undefined&&Number.isInteger(m.pageNumber)&&Number(m.pageNumber)>0&&Number(m.pageNumber)<=10000);
 return m.url===undefined&&m.pageNumber===undefined&&m.pageTarget===undefined;
}
