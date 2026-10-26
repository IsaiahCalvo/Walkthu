import {PDFDocument,StandardFonts,PDFName,PDFString,rgb} from "pdf-lib";
export async function GET(request: Request){
 if(process.env.NODE_ENV==="production")return new Response(null,{status:404});
 if(new URL(request.url).searchParams.get("stress")==="1"){
  const doc=await PDFDocument.create(),font=await doc.embedFont(StandardFonts.Helvetica);
  doc.setTitle("Opening readiness stress QA");
  for(let index=0;index<8;index++){
   const page=doc.addPage(index%2?[1224,612]:[612,792]),{width,height}=page.getSize();
   page.drawText("OPENING READINESS STRESS QA",{x:30,y:height-45,size:17,font});
   page.drawText(`Synthetic page ${index+1} - select this text immediately after opening.`,{x:30,y:height-70,size:10,font});
   for(let i=0;i<2000;i++){
    const x=30+(i*37%Math.floor(width-70)),y=45+(i*71%Math.floor(height-145));
    page.drawLine({start:{x,y},end:{x:x+10+i%27,y:y+i%17},thickness:.4,color:rgb(i%5/6,i%7/8,i%11/12),opacity:.25});
   }
  }
  return new Response(Buffer.from(await doc.save()),{headers:{"Content-Type":"application/pdf","Cache-Control":"no-store"}});
 }
const doc=await PDFDocument.create();doc.setTitle('Walkthru toolbar parity QA');doc.setAuthor('QA');const font=await doc.embedFont(StandardFonts.Helvetica);const page=doc.addPage([612,792]);page.drawText('WALKTHRU TOOLBAR PARITY QA',{x:40,y:740,size:20,font});page.drawText('Select this text to test a hyperlink.',{x:40,y:700,size:16,font});page.drawText('Only synthetic test content is on these pages.',{x:40,y:670,size:13,font});page.drawText('Use the blank area for shapes, text and measurements.',{x:40,y:640,size:13,font});const refs=[];for(let i=0;i<3;i++){const ap=doc.context.flateStream('0 0 1 RG 2 w 1 1 78 58 re S',{Type:'XObject',Subtype:'Form',BBox:[0,0,80,60]});const dict=doc.context.obj({Type:'Annot',Subtype:'Square',Rect:[80+i*140,480,160+i*140,540],NM:PDFString.of(`synthetic-square-${i+1}`),F:4,C:[0,0,1],BS:{W:2,S:'S'},AP:{N:doc.context.register(ap)}});refs.push(doc.context.register(dict));}page.node.set(PDFName.of('Annots'),doc.context.obj(refs));const second=doc.addPage([1224,612]);second.drawText('SECOND PAGE - MIXED PAGE SIZE QA',{x:40,y:550,size:24,font});second.drawText('Page links should arrive here.',{x:40,y:510,size:16,font});return new Response(Buffer.from(await doc.save()),{headers:{"Content-Type":"application/pdf","Cache-Control":"no-store"}});
}
