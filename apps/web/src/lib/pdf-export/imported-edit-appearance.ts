import {importedPdfPaintOverrides} from "../imported-pdf-paint-overrides";
import {PDFArray,PDFDict,PDFName,PDFNumber,PDFRawStream,decodePDFRawStream,type PDFDocument} from "pdf-lib";
import type {ImportedPdfAnnotationStyle} from "../imported-pdf-annotation-edit-contract";
import {buildCloudRenderPaths,ellipseCloudPoints} from "@/components/viewer/survey/utils/pdfAnnotationAppearance";

function rgb(hex:string){const raw=hex.slice(1),value=raw.length<=4?raw.slice(0,3).split("").map(c=>c+c).join(""):raw.slice(0,6);return [0,2,4].map(i=>parseInt(value.slice(i,i+2),16)/255).join(" ");}
export function importedEditAppearance(doc:PDFDocument,source:PDFRawStream,style:ImportedPdfAnnotationStyle,subtype:string,rotation:number,originalStyle:ImportedPdfAnnotationStyle={}):PDFRawStream{
 style=importedPdfPaintOverrides(style,originalStyle.opacity??1);
 const shapePaint=["Square","Circle"].includes(subtype)&&[style.color,style.fillColor,style.fillOpacity,style.widthPx,style.opacity,style.lineStyle].some(value=>value!==undefined);
 // The screen paints semantic Square/Circle paths after a style edit. Build
 // those paths here too; source XObjects may set their own device colors.
 if(shapePaint)style={color:"#111827",fillColor:"none",widthPx:8/3,...originalStyle,...style};
 const box=source.dict.lookup(PDFName.of("BBox")) as PDFArray;
 const [x1,y1,x2,y2]=box.asArray().map(value=>(value as PDFNumber).asNumber());
 const width=x2!-x1!,height=y2!-y1!;
 let content=Buffer.from(decodePDFRawStream(source).decode()).toString("latin1");
 const numeric="[-+]?(?:\\d*\\.\\d+|\\d+)(?:[Ee][-+]?\\d+)?";
 if(style.color){
  const color=rgb(style.color);
  content=content.replace(new RegExp(`(?:${numeric}\\s+){3}RG\\b|(?:${numeric}\\s+){4}K\\b|${numeric}\\s+G\\b`,"g"),`${color} RG`);
  if(["FreeText","Highlight","Underline","StrikeOut","Squiggly"].includes(subtype))content=content.replace(new RegExp(`(?:${numeric}\\s+){3}rg\\b|(?:${numeric}\\s+){4}k\\b|${numeric}\\s+g\\b`,"g"),`${color} rg`);
  content=`${color} RG ${color} rg\n${content}`;
 }
 const lineWidth=style.widthPx===undefined?undefined:style.widthPx*.75;
 if(lineWidth!==undefined){content=content.replace(new RegExp(`${numeric}\\s+w\\b`,"g"),`${lineWidth} w`);content=`${lineWidth} w\n${content}`;if(subtype==="FreeText")content=content.replace(new RegExp(`(/[^\\s]+)\\s+${numeric}\\s+Tf\\b`,"g"),`$1 ${Math.max(4.5,lineWidth)} Tf`);}
 let cloudPaint=false;
 if(style.lineStyle){
  const w=lineWidth??2,dash=style.lineStyle==="dashed"?`[${w*4} ${w*2.5}] 0 d`:style.lineStyle==="dotted"?`[0 ${w*2.2}] 0 d`:"[] 0 d";
  content=content.replace(/\[[^\]]*\]\s+[-+\d.]+\s+d\b/g,dash);content=`${dash}\n${content}`;
  if(style.lineStyle==="cloud"&&(subtype==="Square"||subtype==="Circle")){
   const vertices=subtype==="Circle"?ellipseCloudPoints(0,0,width,height):[{x:0,y:0},{x:width,y:0},{x:width,y:height},{x:0,y:height}];
   const cloud=buildCloudRenderPaths(vertices,2,w,1,subtype==="Circle"?"ellipse":"rect",{fill:style.fillColor!==undefined&&style.fillColor!=="none"});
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
 const resources=source.dict.lookup(PDFName.of("Resources"));
 const dictionary=source.dict.clone(doc.context);dictionary.delete(PDFName.of("Filter"));dictionary.delete(PDFName.of("DecodeParms"));dictionary.delete(PDFName.of("Length"));
 if(resources instanceof PDFDict)dictionary.set(PDFName.of("Resources"),resources.clone(doc.context));
 if(style.fillColor&&style.fillColor!=="none"){
  const resources=dictionary.lookup(PDFName.of("Resources")),res=resources instanceof PDFDict?resources:doc.context.obj({});const ext=res.lookup(PDFName.of("ExtGState")),states=ext instanceof PDFDict?ext.clone(doc.context):doc.context.obj({});states.set(PDFName.of("WalkthruFill"),doc.context.obj({Type:"ExtGState",ca:(style.fillOpacity??1)*(style.opacity??1)}));res.set(PDFName.of("ExtGState"),states);dictionary.set(PDFName.of("Resources"),res);
 }
 if(style.opacity!==undefined){
  const res=dictionary.lookup(PDFName.of("Resources"));const next=res instanceof PDFDict?res:doc.context.obj({});
  const ext=next.lookup(PDFName.of("ExtGState"));const states=ext instanceof PDFDict?ext.clone(doc.context):doc.context.obj({});
  states.set(PDFName.of("WalkthruPaint"),doc.context.obj({Type:"ExtGState",CA:style.opacity,ca:style.opacity}));next.set(PDFName.of("ExtGState"),states);dictionary.set(PDFName.of("Resources"),next);content=`/WalkthruPaint gs\n${content}`;
 }
 if(rotation){
  const a=rotation*Math.PI/180,c=Math.cos(a),s=Math.sin(a),cx=(x1!+x2!)/2,cy=(y1!+y2!)/2;
  content=`q ${c} ${s} ${-s} ${c} ${cx-c*cx+s*cy} ${cy-s*cx-c*cy} cm\n${content}\nQ`;
  const ew=Math.abs(c)*width+Math.abs(s)*height,eh=Math.abs(s)*width+Math.abs(c)*height;
  dictionary.set(PDFName.of("BBox"),doc.context.obj([cx-ew/2,cy-eh/2,cx+ew/2,cy+eh/2]));
 }
 return PDFRawStream.of(dictionary,Uint8Array.from(Buffer.from(content,"latin1")));
}
