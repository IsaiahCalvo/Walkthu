import {PDF_EXPORT_LIMITS} from './limits';
import {editFreeTextPaint,freeTextHasFill,inversePaintPoints,multiplyPaintMatrix,type PaintMatrix,type PaintPoint,type PaintRole} from "./imported-text-paint";
import {importedPdfPaintOverrides} from "../imported-pdf-paint-overrides";
import {PDFArray,PDFDict,PDFName,PDFNumber,PDFRawStream,decodePDFRawStream,type PDFDocument} from "pdf-lib";
import type {ImportedPdfAnnotationStyle} from "../imported-pdf-annotation-edit-contract";
import {buildCloudRenderPaths,ellipseCloudPoints} from "@/components/viewer/survey/utils/pdfAnnotationAppearance";

function rgb(hex:string){const raw=hex.slice(1),value=raw.length<=4?raw.slice(0,3).split("").map(c=>c+c).join(""):raw.slice(0,6);return [0,2,4].map(i=>parseInt(value.slice(i,i+2),16)/255).join(" ");}
export function importedEditAppearance(doc:PDFDocument,source:PDFRawStream,style:ImportedPdfAnnotationStyle,subtype:string,rotation:number,originalStyle:ImportedPdfAnnotationStyle={},depth=0,textBox?:{left:number;bottom:number;right:number;top:number},paintContext?:{box?:PaintPoint[];role?:PaintRole;lineWidth?:number;budget:{remaining:number}}):PDFRawStream{
 const budget=paintContext?.budget??{remaining:PDF_EXPORT_LIMITS.maxGeneratedObjects};
 if(--budget.remaining<0)throw new Error('The imported text appearance exceeds the generated-object budget.');
 if(depth>8)throw new Error("The imported text appearance contains too many nested forms.");
 style=importedPdfPaintOverrides(style,originalStyle.opacity??1);
 if(textBox)style={...style,lineStyle:style.lineStyle??originalStyle.lineStyle??'solid'};
 const shapePaint=["Square","Circle"].includes(subtype)&&[style.color,style.fillColor,style.fillOpacity,style.widthPx,style.opacity,style.lineStyle,style.cloudIntensity].some(value=>value!==undefined);
 // The screen paints semantic Square/Circle paths after a style edit. Build
 // those paths here too; source XObjects may set their own device colors.
 if(shapePaint)style={color:"#111827",fillColor:"none",widthPx:8/3,...originalStyle,...style};
 const box=source.dict.lookup(PDFName.of("BBox")) as PDFArray;
 const [x1,y1,x2,y2]=box.asArray().map(value=>(value as PDFNumber).asNumber());
 const width=x2!-x1!,height=y2!-y1!;
 const bytes=decodePDFRawStream(source).decode();
 let content="";for(let offset=0;offset<bytes.length;offset+=16384)content+=String.fromCharCode(...bytes.subarray(offset,offset+16384));
 const sourceResources=source.dict.lookup(PDFName.of('Resources')),sourceObjects=sourceResources instanceof PDFDict?sourceResources.lookup(PDFName.of('XObject')):undefined;
 const editedObjects=sourceObjects instanceof PDFDict?sourceObjects.clone(doc.context):undefined,uses=new Map<string,number>(),instances=new Map<string,string>();
 const logical=textBox??{left:x1!,bottom:y1!,right:x2!,top:y2!};
 const targetBox=paintContext?paintContext.box:[{x:logical.left,y:logical.bottom},{x:logical.right,y:logical.bottom},{x:logical.right,y:logical.top},{x:logical.left,y:logical.top}];
 const numeric="[-+]?(?:\\d*\\.\\d+|\\d+)(?:[Ee][-+]?\\d+)?";
 if(subtype==="FreeText"){
  const hasFill=(form:PDFRawStream,level=0):boolean=>{
   if(level>8)throw new Error('The imported text appearance contains too many nested forms.');
   const data=decodePDFRawStream(form).decode();let body='';for(let i=0;i<data.length;i+=16384)body+=String.fromCharCode(...data.subarray(i,i+16384));
   if(freeTextHasFill(body))return true;
   const res=form.dict.lookup(PDFName.of('Resources')),objects=res instanceof PDFDict?res.lookup(PDFName.of('XObject')):null;
   return objects instanceof PDFDict&&objects.keys().some(key=>{const child=objects.lookup(key);return child instanceof PDFRawStream&&child.dict.lookup(PDFName.of('Subtype'))===PDFName.of('Form')&&hasFill(child,level+1);});
  };
  const addBackground=!textBox&&depth===0&&style.fillColor&&style.fillColor!=='none'&&style.lineStyle!=='cloud'&&!hasFill(source);
  content=editFreeTextPaint(content,style,{box:targetBox,role:paintContext?.role,lineWidth:paintContext?.lineWidth,replaceBox:Boolean(textBox)||style.lineStyle==='cloud',form:(name,matrix,role,lineWidth)=>{
   const instance=JSON.stringify([name,matrix,role,lineWidth]);const cached=instances.get(instance);if(cached)return cached;
   const child=sourceObjects instanceof PDFDict?sourceObjects.lookup(PDFName.of(name)):undefined;
   if(!(child instanceof PDFRawStream)||child.dict.lookup(PDFName.of('Subtype'))!==PDFName.of('Form')||!editedObjects)return undefined;
   const childMatrix=child.dict.lookup(PDFName.of('Matrix')),values=childMatrix instanceof PDFArray?childMatrix.asArray().map(n=>n instanceof PDFNumber?n.asNumber():NaN):[1,0,0,1,0,0];
   // One Form can be called at different placements or with a different paint
   // role. Resolve its exact local box per call without changing shared input.
   const localBox=targetBox&&values.length===6&&values.every(Number.isFinite)?inversePaintPoints(targetBox,multiplyPaintMatrix(matrix,values as PaintMatrix)):undefined;
   const count=uses.get(name)??0;uses.set(name,count+1);let key=count?`${name}Walkthru${count}`:name;
   while(count&&editedObjects.has(PDFName.of(key)))key+='X';
   editedObjects.set(PDFName.of(key),doc.context.register(importedEditAppearance(doc,child,style,subtype,0,originalStyle,depth+1,textBox,{box:localBox,role,lineWidth,budget})));
   const token=PDFName.of(key).toString();instances.set(instance,token);return token;
  }});
  if(addBackground)content=`q /WalkthruFill gs ${rgb(style.fillColor!)} rg ${x1} ${y1} ${width} ${height} re f Q\n${content}`;
 }
 if(style.color&&subtype!=="FreeText"){
  const color=rgb(style.color);
  content=content.replace(new RegExp(`(?:${numeric}\\s+){3}RG\\b|(?:${numeric}\\s+){4}K\\b|${numeric}\\s+G\\b`,"g"),`${color} RG`);
  if(["Highlight","Underline","StrikeOut","Squiggly"].includes(subtype))content=content.replace(new RegExp(`(?:${numeric}\\s+){3}rg\\b|(?:${numeric}\\s+){4}k\\b|${numeric}\\s+g\\b`,"g"),`${color} rg`);
  content=`${color} RG ${subtype==="FreeText"?"":`${color} rg`}\n${content}`;
 }
 const lineWidth=style.widthPx===undefined?undefined:style.widthPx*.75;
 if(lineWidth!==undefined&&subtype!=="FreeText"){content=content.replace(new RegExp(`${numeric}\\s+w\\b`,"g"),`${lineWidth} w`);content=`${lineWidth} w\n${content}`;}
 let cloudPaint=false;
 if(style.lineStyle){
  const w=lineWidth??2,dash=style.lineStyle==="dashed"?`[${w*4} ${w*2.5}] 0 d`:style.lineStyle==="dotted"?`[0 ${w*2.2}] 0 d`:"[] 0 d";
  if(subtype!=="FreeText"){content=content.replace(/\[[^\]]*\]\s+[-+\d.]+\s+d\b/g,dash);content=`${dash}\n${content}`;}
  if(style.lineStyle==="cloud"&&(subtype==="Square"||subtype==="Circle")){
   const vertices=subtype==="Circle"?ellipseCloudPoints(0,0,width,height):[{x:0,y:0},{x:width,y:0},{x:width,y:height},{x:0,y:height}];
   const cloud=buildCloudRenderPaths(vertices,style.cloudIntensity??originalStyle.cloudIntensity??2,w,1,subtype==="Circle"?"ellipse":"rect",{fill:style.fillColor!==undefined&&style.fillColor!=="none"});
   if(cloud){
    const path=(commands:typeof cloud.outline)=>commands.map(command=>command[0]==="Z"?"h":`${command.slice(1).join(" ")} ${{M:"m",L:"l",C:"c",Q:"v"}[command[0]]??"m"}`).join("\n");
    const border=cloud.outlineRuns.map(run=>`${path(run)}\nS`).join("\n");
    const fill=cloud.fill&&style.fillColor&&style.fillColor!=="none"?`q /WalkthruFill gs ${rgb(style.fillColor)} rg ${path(cloud.fill)} f Q\n`:"";
    content=`q 1 0 0 1 ${x1} ${y1} cm ${fill}${rgb(style.color??"#111827")} RG ${w} w 1 J 1 j\n${border}\nQ`;cloudPaint=true;
   }
  }
 }
 if(!cloudPaint&&style.fillColor!==undefined&&(subtype==="Square"||subtype==="Circle")){
  const w=lineWidth??Number((content.match(/([-+\d.]+)\s+w\b/)??[])[1]??2),stroke=style.color?rgb(style.color):(content.match(/((?:[-+\d.]+\s+){3})RG\b/)??[])[1]??"0 0 0";
  const path=subtype==="Square"?`0 0 ${width} ${height} re`:`${width} ${height/2} m ${width} ${height*.776142} ${width*.776142} ${height} ${width/2} ${height} c ${width*.223858} ${height} 0 ${height*.776142} 0 ${height/2} c 0 ${height*.223858} ${width*.223858} 0 ${width/2} 0 c ${width*.776142} 0 ${width} ${height*.223858} ${width} ${height/2} c h`;
  const dash=style.lineStyle==="dashed"?`[${w*4} ${w*2.5}] 0 d`:style.lineStyle==="dotted"?`[0 ${w*2.2}] 0 d`:"[] 0 d";
  content=`q 1 0 0 1 ${x1} ${y1} cm ${style.fillColor!=="none"?`q /WalkthruFill gs ${rgb(style.fillColor)} rg ${path} f Q\n`:""}${stroke} RG ${w} w ${dash} ${path} S Q`;
 }
 let expandedCloudBox:number[]|undefined;
 if(subtype==='FreeText'&&style.lineStyle==='cloud'&&depth===0){
  const w=lineWidth??(originalStyle.widthPx??8/3)*.75;
  const fill=style.fillColor??originalStyle.fillColor??'none';
  const boxWidth=textBox?textBox.right-textBox.left:width,boxHeight=textBox?textBox.top-textBox.bottom:height,boxLeft=textBox?.left??x1!,boxBottom=textBox?.bottom??y1!;
  const vertices=[{x:0,y:0},{x:boxWidth,y:0},{x:boxWidth,y:boxHeight},{x:0,y:boxHeight}];
  const cloud=buildCloudRenderPaths(vertices,style.cloudIntensity??originalStyle.cloudIntensity??2,w,1,'rect',{fill:fill!=='none'});
  if(cloud){
   const path=(commands:typeof cloud.outline)=>commands.map(command=>command[0]==='Z'?'h':`${command.slice(1).join(' ')} ${{M:'m',L:'l',C:'c',Q:'v'}[command[0]]??'m'}`).join('\n');
   const border=cloud.outlineRuns.map(run=>`${path(run)} S`).join('\n');
   const points=cloud.outline.flatMap(command=>{const points:{x:number;y:number}[]=[];for(let i=1;i<command.length;i+=2)points.push({x:Number(command[i]),y:Number(command[i+1])});return points;});
   const padding=w/2+1;
   expandedCloudBox=[boxLeft+Math.min(0,...points.map(p=>p.x))-padding,boxBottom+Math.min(0,...points.map(p=>p.y))-padding,boxLeft+Math.max(boxWidth,...points.map(p=>p.x))+padding,boxBottom+Math.max(boxHeight,...points.map(p=>p.y))+padding];
   content=`q 1 0 0 1 ${boxLeft} ${boxBottom} cm ${fill!=='none'&&cloud.fill?`/WalkthruFill gs ${rgb(fill)} rg ${path(cloud.fill)} f`:''} /WalkthruBorder gs ${rgb(style.color??originalStyle.color??'#000000')} RG ${w} w ${border} Q\n${content}`;
  }
 }
 if(textBox&&depth===0&&style.lineStyle!=='cloud'){
  const w=(style.widthPx??originalStyle.widthPx??8/3)*.75,fill=style.fillColor??originalStyle.fillColor??'none',path=`${textBox.left} ${textBox.bottom} ${textBox.right-textBox.left} ${textBox.top-textBox.bottom} re`;
  const dash=style.lineStyle==='dashed'?`[${w*4} ${w*2.5}] 0 d`:style.lineStyle==='dotted'?`[0 ${w*2.2}] 0 d`:'[] 0 d';
  content=`q ${fill!=='none'?`/WalkthruFill gs ${rgb(fill)} rg ${path} f`:''} /WalkthruBorder gs ${rgb(style.color??originalStyle.color??'#000000')} RG ${w} w ${dash} ${path} S Q\n${content}`;
  expandedCloudBox=[textBox.left-w/2-1,textBox.bottom-w/2-1,textBox.right+w/2+1,textBox.top+w/2+1];
 }
 const resources=source.dict.lookup(PDFName.of("Resources"));
 const dictionary=source.dict.clone(doc.context);dictionary.delete(PDFName.of("Filter"));dictionary.delete(PDFName.of("DecodeParms"));dictionary.delete(PDFName.of("Length"));
 if(expandedCloudBox)dictionary.set(PDFName.of('BBox'),doc.context.obj(expandedCloudBox));
 if(resources instanceof PDFDict)dictionary.set(PDFName.of("Resources"),resources.clone(doc.context));
 if(subtype==='FreeText'&&editedObjects){const res=dictionary.lookup(PDFName.of('Resources'));if(res instanceof PDFDict)res.set(PDFName.of('XObject'),editedObjects);}
 if(style.fillColor&&style.fillColor!=="none"||subtype==="FreeText"&&(style.fillOpacity!==undefined||style.lineStyle==="cloud"||Boolean(textBox))){
  const resources=dictionary.lookup(PDFName.of("Resources")),res=resources instanceof PDFDict?resources:doc.context.obj({});const ext=res.lookup(PDFName.of("ExtGState")),states=ext instanceof PDFDict?ext.clone(doc.context):doc.context.obj({});states.set(PDFName.of("WalkthruFill"),doc.context.obj({Type:"ExtGState",ca:(style.fillOpacity??1)*(style.opacity??(subtype==="FreeText"?originalStyle.opacity:1)??1)}));res.set(PDFName.of("ExtGState"),states);dictionary.set(PDFName.of("Resources"),res);
 }
 if(subtype==='FreeText'&&(style.borderOpacity!==undefined||style.lineStyle==='cloud'||Boolean(textBox))){
  const resources=dictionary.lookup(PDFName.of('Resources')),res=resources instanceof PDFDict?resources:doc.context.obj({}),ext=res.lookup(PDFName.of('ExtGState')),states=ext instanceof PDFDict?ext.clone(doc.context):doc.context.obj({});
  states.set(PDFName.of('WalkthruBorder'),doc.context.obj({Type:'ExtGState',CA:style.borderOpacity??style.opacity??originalStyle.opacity??1}));res.set(PDFName.of('ExtGState'),states);dictionary.set(PDFName.of('Resources'),res);
 }
 if(style.opacity!==undefined){
  const res=dictionary.lookup(PDFName.of("Resources"));const next=res instanceof PDFDict?res:doc.context.obj({});
  const ext=next.lookup(PDFName.of("ExtGState"));const states=ext instanceof PDFDict?ext.clone(doc.context):doc.context.obj({});
  // Source streams can select alpha after our initial gs. Clone those states
  // before replacing alpha so the immutable source AP remains usable for Undo.
  if(subtype==="FreeText")for(const key of states.keys()){
   if(["WalkthruFill","WalkthruBorder"].includes(key.decodeText()))continue;
   const original=states.lookup(key);if(!(original instanceof PDFDict))continue;
   const state=original.clone(doc.context);state.set(PDFName.of("CA"),PDFNumber.of(style.opacity));state.set(PDFName.of("ca"),PDFNumber.of(style.opacity));states.set(key,state);
  }
  states.set(PDFName.of("WalkthruPaint"),doc.context.obj({Type:"ExtGState",CA:style.opacity,ca:style.opacity}));next.set(PDFName.of("ExtGState"),states);dictionary.set(PDFName.of("Resources"),next);content=`/WalkthruPaint gs\n${content}`;
 }
 if(rotation){
  const a=rotation*Math.PI/180,c=Math.cos(a),s=Math.sin(a),cx=(x1!+x2!)/2,cy=(y1!+y2!)/2;
  content=`q ${c} ${s} ${-s} ${c} ${cx-c*cx+s*cy} ${cy-s*cx-c*cy} cm\n${content}\nQ`;
  const ew=Math.abs(c)*width+Math.abs(s)*height,eh=Math.abs(s)*width+Math.abs(c)*height;
  dictionary.set(PDFName.of("BBox"),doc.context.obj([cx-ew/2,cy-eh/2,cx+ew/2,cy+eh/2]));
 }
 return PDFRawStream.of(dictionary,Uint8Array.from(content,character=>character.charCodeAt(0)&255));
}
