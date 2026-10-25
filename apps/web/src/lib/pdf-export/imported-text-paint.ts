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
export function editFreeTextPaint(content:string,style:{color?:string;text?:{color?:string};fillColor?:string;widthPx?:number;opacity?:number;borderOpacity?:number;fillOpacity?:number;lineStyle?:string}){
 const words=contentTokens(content);let inText=false,last=0;const edits:{start:number;end:number;value:string}[]=[];
 const w=style.widthPx===undefined?2:style.widthPx*.75;
 const dash=style.lineStyle===undefined?undefined:style.lineStyle==='dashed'?`[${w*4} ${w*2.5}] 0 d`:style.lineStyle==='dotted'?`[0 ${w*2.2}] 0 d`:'[] 0 d';
 for(let i=0;i<words.length;i++){
  const match=words[i]!,op=match[0];
  if(op==='BT'){inText=true;if(style.text?.color)edits.push({start:match.index+2,end:match.index+2,value:` ${rgb(style.text.color)} rg`});}
  if(op==='ET')inText=false;
  if(!inText&&['f','f*','B','B*','b','b*','S','s'].includes(op)){
   const fill=['f','f*','B','B*','b','b*'].includes(op),stroke=!['f','f*'].includes(op);
   let paint=op;
   if(style.lineStyle==='cloud'||fill&&!stroke&&style.fillColor==='none')paint='n';
   else if(fill&&stroke&&style.fillColor==='none')paint=op.startsWith('b')?'s':'S';
   const state:string[]=[];
   if(paint!=='n'){
    if(stroke){if(style.color)state.push(`${rgb(style.color)} RG`);if(style.widthPx!==undefined)state.push(`${w} w`);if(dash)state.push(dash);if(style.borderOpacity!==undefined)state.push('/WalkthruBorder gs');}
    if(fill&&style.fillColor!=='none'){if(style.fillColor)state.push(`${rgb(style.fillColor)} rg`);if(style.fillColor||style.fillOpacity!==undefined)state.push('/WalkthruFill gs');}
   }
   // Paint-time state also covers APs that relied on the PDF default graphics
   // state. q/Q keeps border changes out of later glyph paint.
   edits.push({start:match.index,end:match.index+op.length,value:state.length?`q ${state.join(' ')} ${paint} Q`:paint});
  }
  const count=op==='RG'||op==='rg'?3:op==='K'||op==='k'?4:op==='G'||op==='g'||op==='w'?1:0;
  if(!count||i<count)continue;
  const operands=words.slice(i-count,i);if(!operands.every(word=>number.test(word[0])))continue;
  if(inText&&['rg','k','g'].includes(op)&&style.text?.color)edits.push({start:operands[0]!.index,end:match.index+op.length,value:`${rgb(style.text.color)} rg`});
 }
 let result='';for(const edit of edits.sort((a,b)=>a.start-b.start)){if(edit.start<last)continue;result+=content.slice(last,edit.start)+edit.value;last=edit.end;}return result+content.slice(last);
}
