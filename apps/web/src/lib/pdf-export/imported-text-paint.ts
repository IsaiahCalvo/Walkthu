/** Tokenize content operands so paint edits never alter literal strings/comments. */
function contentTokens(content:string){
 const result:{0:string;index:number}[]=[];let i=0;
 while(i<content.length){
  if(/\s/.test(content[i]!)){i++;continue;}const start=i,c=content[i++]!;
  if(c==='%'){while(i<content.length&&!/[\r\n]/.test(content[i]!))i++;}
  else if(c==='('){let depth=1;while(i<content.length&&depth){const ch=content[i++]!;if(ch==='\\')i++;else if(ch==='(')depth++;else if(ch===')')depth--;}}
  else if(c==='<'){while(i<content.length&&content[i++]!=='>'){};}
  else if(c==='['){let depth=1,string=0;while(i<content.length&&depth){const ch=content[i++]!;if(ch==='\\'&&string)i++;else if(ch==='(')string++;else if(ch===')'&&string)string--;else if(!string&&ch==='[')depth++;else if(!string&&ch===']')depth--;}}
  else {while(i<content.length&&!/\s|[()[\]<>%]/.test(content[i]!))i++;}
  result.push({0:content.slice(start,i),index:start});
 }
 return result;
}
const number=/^[-+]?(?:\d*\.\d+|\d+)(?:[Ee][-+]?\d+)?$/;
const rgb=(hex:string)=>{const raw=hex.slice(1),h=raw.length<=4?raw.slice(0,3).split('').map(c=>c+c).join(''):raw.slice(0,6);return [0,2,4].map(i=>parseInt(h.slice(i,i+2),16)/255).join(' ');};
export function editFreeTextPaint(content:string,style:{color?:string;text?:{color?:string};fillColor?:string;widthPx?:number;opacity?:number;borderOpacity?:number;fillOpacity?:number;lineStyle?:string}){
 const words=contentTokens(content);let inText=false,last=0;const edits:{start:number;end:number;value:string}[]=[];
 for(let i=0;i<words.length;i++){
  const match=words[i]!,op=match[0];
  if(op==='BT'){inText=true;if(style.text?.color)edits.push({start:match.index+2,end:match.index+2,value:` ${rgb(style.text.color)} rg`});}
  if(op==='ET')inText=false;
  if(!inText&&['f','f*','B','B*','b','b*','S','s'].includes(op)){
   const fill=['f','f*'].includes(op),both=['B','B*','b','b*'].includes(op);
   if(style.lineStyle==='cloud'||fill&&style.fillColor==='none')edits.push({start:match.index,end:match.index+op.length,value:'n'});
   else if(both&&style.fillColor==='none')edits.push({start:match.index,end:match.index+op.length,value:'S'});
   else if(fill&&style.fillOpacity!==undefined)edits.push({start:match.index,end:match.index+op.length,value:`q /WalkthruFill gs ${op} Q`});
   else if(!fill&&style.borderOpacity!==undefined)edits.push({start:match.index,end:match.index+op.length,value:`q /WalkthruBorder gs ${op} Q`});
  }
  const count=op==='RG'||op==='rg'?3:op==='K'||op==='k'?4:op==='G'||op==='g'||op==='w'?1:0;
  if(!count||i<count)continue;
  const operands=words.slice(i-count,i);if(!operands.every(word=>number.test(word[0])))continue;
  const isStroke=['RG','K','G'].includes(op),isFill=['rg','k','g'].includes(op);
  const color=isStroke?style.color:isFill?(inText?style.text?.color:style.fillColor):undefined;
  if(color&&color!=='none')edits.push({start:operands[0]!.index,end:match.index+op.length,value:`${rgb(color)} ${isStroke?'RG':'rg'}`});
  if(op==='w'&&!inText&&style.widthPx!==undefined)edits.push({start:operands[0]!.index,end:match.index+1,value:`${style.widthPx*.75} w`});
 }
 let result='';for(const edit of edits.sort((a,b)=>a.start-b.start)){if(edit.start<last)continue;result+=content.slice(last,edit.start)+edit.value;last=edit.end;}return result+content.slice(last);
}
