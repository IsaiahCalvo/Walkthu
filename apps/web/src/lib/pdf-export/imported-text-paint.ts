/** Tokenize content operands so paint edits never alter literal strings/comments. */
function contentTokens(content:string){
 const result:{0:string;index:number}[]=[];let i=0;
 while(i<content.length){
  if(/\s/.test(content[i]!)){i++;continue;}const start=i,c=content[i++]!;
  if(c==='%'){while(i<content.length&&!/[\r\n]/.test(content[i]!))i++;}
  else if(c==='('){let depth=1;while(i<content.length&&depth){const ch=content[i++]!;if(ch==='\\')i++;else if(ch==='(')depth++;else if(ch===')')depth--;}}
  else if(c==='<'){while(i<content.length&&content[i++]!=='>'){};}
  else if(c==='['){let depth=1,string=0;while(i<content.length&&depth){const ch=content[i++]!;if(ch==='%'&&!string){while(i<content.length&&!/[\r\n]/.test(content[i]!))i++;}else if(ch==='<'&&!string){while(i<content.length&&content[i++]!=='>'){};}else if(ch==='\\'&&string)i++;else if(ch==='(')string++;else if(ch===')'&&string)string--;else if(!string&&ch==='[')depth++;else if(!string&&ch===']')depth--;}}
  else {while(i<content.length&&!/\s|[()[\]<>%]/.test(content[i]!))i++;}
  result.push({0:content.slice(start,i),index:start});
 }
 return result;
}
const number=/^[-+]?(?:\d*\.\d+|\d+)(?:[Ee][-+]?\d+)?$/;
const rgb=(hex:string)=>{const raw=hex.slice(1),h=raw.length<=4?raw.slice(0,3).split('').map(c=>c+c).join(''):raw.slice(0,6);return [0,2,4].map(i=>parseInt(h.slice(i,i+2),16)/255).join(' ');};
export function freeTextHasFill(content:string){
 let inText=false;
 return contentTokens(content).some(token=>{if(token[0]==='BT')inText=true;if(token[0]==='ET')inText=false;return !inText&&['f','f*','B','B*','b','b*'].includes(token[0]);});
}
export type PaintPoint={x:number;y:number};
export type PaintMatrix=[number,number,number,number,number,number];
export type PaintRole='box'|'text'|undefined;
export const multiplyPaintMatrix=(a:PaintMatrix,b:PaintMatrix):PaintMatrix=>[a[0]*b[0]+a[2]*b[1],a[1]*b[0]+a[3]*b[1],a[0]*b[2]+a[2]*b[3],a[1]*b[2]+a[3]*b[3],a[0]*b[4]+a[2]*b[5]+a[4],a[1]*b[4]+a[3]*b[5]+a[5]];
export function inversePaintPoints(points:PaintPoint[],matrix:PaintMatrix){
 const [a,b,c,d,e,f]=matrix,det=a*d-b*c;if(!Number.isFinite(det)||Math.abs(det)<1e-12)return undefined;
 return points.map(point=>({x:(d*(point.x-e)-c*(point.y-f))/det,y:(a*(point.y-f)-b*(point.x-e))/det}));
}
/** A border centered half a source stroke inside the box stays within its AP. */
function insetPaintBox(corners:PaintPoint[],distance:number):PaintPoint[]|undefined{
 if(corners.length!==4||!(distance>0))return undefined;
 const cross=(a:PaintPoint,b:PaintPoint)=>a.x*b.y-a.y*b.x;
 const subtract=(a:PaintPoint,b:PaintPoint)=>({x:a.x-b.x,y:a.y-b.y});
 const area=corners.reduce((sum,p,i)=>sum+cross(p,corners[(i+1)%4]!),0),sign=Math.sign(area);
 if(!sign)return undefined;
 const edges=corners.map((p,i)=>{const v=subtract(corners[(i+1)%4]!,p),length=Math.hypot(v.x,v.y);return {v,p:{x:p.x-sign*v.y/length*distance,y:p.y+sign*v.x/length*distance}};});
 const result:PaintPoint[]=[];
 for(let i=0;i<4;i++){
  const a=edges[(i+3)%4]!,b=edges[i]!,det=cross(a.v,b.v);if(!Number.isFinite(det)||Math.abs(det)<1e-12)return undefined;
  const t=cross(subtract(b.p,a.p),b.v)/det,point={x:a.p.x+a.v.x*t,y:a.p.y+a.v.y*t};
  if(corners.some((p,j)=>sign*cross(subtract(corners[(j+1)%4]!,p),subtract(point,p))<-.01))return undefined;
  result.push(point);
 }
 return result;
}
type PaintContext={box?:PaintPoint[];role?:PaintRole;lineWidth?:number;replaceBox?:boolean;form?:(name:string,matrix:PaintMatrix,role:PaintRole,lineWidth:number)=>string|undefined};
export function editFreeTextPaint(content:string,style:{color?:string;text?:{color?:string};fillColor?:string;widthPx?:number;opacity?:number;borderOpacity?:number;fillOpacity?:number;lineStyle?:string},context?:PaintContext){
 const words=contentTokens(content);let inText=false,last=0;const edits:{start:number;end:number;value:string}[]=[];
 let state:{role:PaintRole;matrix:PaintMatrix;lineWidth:number}={role:context?.role,matrix:[1,0,0,1,0,0],lineWidth:context?.lineWidth??1};
 const stack:typeof state[]=[],path:PaintPoint[]=[];let closed=false,curved=false;
 const point=(x:number,y:number)=>{const m=state.matrix;path.push({x:m[0]*x+m[2]*y+m[4],y:m[1]*x+m[3]*y+m[5]});};
 const matchesBox=()=>{
  const corners=context?.box;if(!corners||curved||!closed)return false;
  const unique=path.filter((p,i)=>!path.slice(0,i).some(q=>Math.hypot(p.x-q.x,p.y-q.y)<.01));if(unique.length!==4)return false;
  const matches=(expected:PaintPoint[],actual:PaintPoint[])=>expected.every(p=>actual.some(q=>Math.hypot(p.x-q.x,p.y-q.y)<.01));
  if(matches(corners,unique))return true;
  // Use the original graphics-state width in path space, not the requested
  // new width or a broad near-edge tolerance that could capture other content.
  const localBox=inversePaintPoints(corners,state.matrix),localPath=inversePaintPoints(unique,state.matrix),inset=localBox&&insetPaintBox(localBox,state.lineWidth/2);
  return Boolean(inset&&localPath&&matches(inset,localPath));
 };
 const w=style.widthPx===undefined?2:style.widthPx*.75;
 const dash=style.lineStyle===undefined?undefined:style.lineStyle==='dashed'?`[${w*4} ${w*2.5}] 0 d`:style.lineStyle==='dotted'?`[0 ${w*2.2}] 0 d`:'[] 0 d';
 for(let i=0;i<words.length;i++){
  const match=words[i]!,op=match[0];
  const operands=(count:number)=>{const values=words.slice(i-count,i).map(word=>word[0]);return values.length===count&&values.every(value=>number.test(value))?values.map(Number):undefined;};
  if(op==='q')stack.push({...state,matrix:[...state.matrix]});
  if(op==='Q')state=stack.pop()??state;
  if(op==='w'){const values=operands(1);if(values&&values[0]!>=0)state.lineWidth=values[0]!;}
  if(op==='cm'){const values=operands(6);if(values)state.matrix=multiplyPaintMatrix(state.matrix,values as PaintMatrix);}
  if(op==='gs'){const name=words[i-1]?.[0];if(name==='/Text')state.role='text';else if(['/Border','/Fill','/WalkthruBorder','/WalkthruFill'].includes(name??''))state.role='box';}
  if(op==='Do'&&context?.form){const name=words[i-1]?.[0];if(name?.startsWith('/')){const replacement=context.form(name.slice(1).replace(/#([0-9a-f]{2})/gi,(_,hex)=>String.fromCharCode(parseInt(hex,16))),state.matrix,state.role,state.lineWidth);if(replacement)edits.push({start:words[i-1]!.index,end:words[i-1]!.index+name.length,value:replacement});}}
  if(op==='m'||op==='l'){const values=operands(2);if(values)point(values[0]!,values[1]!);}
  if(op==='re'){const values=operands(4);if(values){const [x,y,w,h]=values as [number,number,number,number];point(x,y);point(x+w,y);point(x+w,y+h);point(x,y+h);closed=true;}}
  if(['c','v','y'].includes(op))curved=true;
  if(['h','s','b','b*'].includes(op))closed=true;
  if(op==='BT'){inText=true;if(style.text?.color)edits.push({start:match.index+2,end:match.index+2,value:` ${rgb(style.text.color)} rg`});}
  if(op==='ET')inText=false;
  if(!inText&&['f','f*','B','B*','b','b*','S','s'].includes(op)){
   const fill=['f','f*','B','B*','b','b*'].includes(op),stroke=!['f','f*'].includes(op);
   const box=!context||state.role==='box'||state.role!=='text'&&matchesBox();
   let paint=op;
   if(box&&(context?.replaceBox||style.lineStyle==='cloud')||box&&fill&&!stroke&&style.fillColor==='none')paint='n';
   else if(box&&fill&&stroke&&style.fillColor==='none')paint=op.startsWith('b')?'s':'S';
   const paintState:string[]=[];
   if(paint!=='n'&&box){
    if(stroke){if(style.color)paintState.push(`${rgb(style.color)} RG`);if(style.widthPx!==undefined)paintState.push(`${w} w`);if(dash)paintState.push(dash);if(style.borderOpacity!==undefined)paintState.push('/WalkthruBorder gs');}
    if(fill&&style.fillColor!=='none'){if(style.fillColor)paintState.push(`${rgb(style.fillColor)} rg`);if(style.fillColor||style.fillOpacity!==undefined)paintState.push('/WalkthruFill gs');}
   }
   if(!box&&state.role==='text'&&style.text?.color){if(stroke)paintState.push(`${rgb(style.text.color)} RG`);if(fill)paintState.push(`${rgb(style.text.color)} rg`);}
   // Paint-time state also covers APs that relied on the PDF default graphics
   // state. q/Q keeps border changes out of later glyph paint.
   edits.push({start:match.index,end:match.index+op.length,value:paintState.length?`q ${paintState.join(' ')} ${paint} Q`:paint});
  }
  if(['n','f','f*','B','B*','b','b*','S','s'].includes(op)){path.length=0;closed=false;curved=false;}
  const count=op==='RG'||op==='rg'?3:op==='K'||op==='k'?4:op==='G'||op==='g'||op==='w'?1:0;
  if(!count||i<count)continue;
  const colorOperands=words.slice(i-count,i);if(!colorOperands.every(word=>number.test(word[0])))continue;
  if(inText&&['rg','k','g'].includes(op)&&style.text?.color)edits.push({start:colorOperands[0]!.index,end:match.index+op.length,value:`${rgb(style.text.color)} rg`});
 }
 let result='';for(const edit of edits.sort((a,b)=>a.start-b.start)){if(edit.start<last)continue;result+=content.slice(last,edit.start)+edit.value;last=edit.end;}return result+content.slice(last);
}
