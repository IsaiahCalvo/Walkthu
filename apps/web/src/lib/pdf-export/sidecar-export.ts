import {PDFDocument} from 'pdf-lib';
import {projectDrawingHistory,resolveDrawingHistoryPages} from '@/lib/drawing-history';
import {buildAuditLog} from "@/components/viewer/survey/utils/annotationBundle/auditLog";
import {buildXfdfFromAnnotatedPdf,xfdfFileNameForPdf} from '@/components/viewer/survey/utils/xfdfExport';
import {createStoredZip} from '@/components/viewer/survey/utils/annotationBundle/zipStore';
import {renderBundleThumbnails} from '@/components/viewer/survey/utils/annotationBundle/thumbnails';
import {PdfExportError,throwIfPdfExportAborted} from './errors';
import {exportFileName,type BakePdfLike,type ExportPdfRequest,type ExportPdfResult} from './download-export';
import type {ExportAnnotationsByPage} from './export-annotation';

export async function buildSidecarResult(request:ExportPdfRequest,sourceBytes:Uint8Array,bake:BakePdfLike):Promise<ExportPdfResult>{
 const fileName=exportFileName(request.fileName);
 // Sidecars carry redaction instructions. Only the PDF download applies them.
 const sidecarMarks:ExportAnnotationsByPage=Object.fromEntries(Object.entries(request.annotationsByPage).map(([page,marks])=>[page,marks.map(mark=>mark.type==='text-markup'?{...mark,...(mark.kind==='highlight'?{overlapMode:'layered' as const}:{}),...(mark.kind==='redact'?{applied:false}:{})}:mark)]));
 if(request.pageLayout?.some(page=>!page.hidden&&(page.blank||page.sourcePageIndex!==undefined)))throw new PdfExportError('Markup-only files use the original PDF pages. Export Annotated PDF to include copied or blank pages.');
 const visible=request.pageOrder?.length?new Set(request.pageOrder):null;
 const hidden=new Set(request.pageLayout?.filter(page=>page.hidden).map(page=>page.pageIndex)??[]);
 const included=(index:number)=>!hidden.has(index)&&(!visible||visible.has(index));
 const retained=(marks:ExportAnnotationsByPage):ExportAnnotationsByPage=>Object.fromEntries(Object.entries(marks).filter(([page])=>included(Number(page)-1)));
 const importedEdits=request.importedEdits?.filter(edit=>included(edit.pageIndex));
 if(importedEdits?.some(edit=>edit.hidden))throw new PdfExportError('Export Annotated PDF to include deleted source annotations. Markup only and Review package cannot apply those deletions.');
 // A sidecar names the untouched source, so its pages and coordinates stay in
 // source order even when the viewer turns, mirrors, hides or reorders pages.
 const write=(bytes:Uint8Array,marks:ExportAnnotationsByPage)=>bake(bytes,retained(marks),request.signal,importedEdits,undefined,undefined,request.documentIdentity,request.copySources);
 const sidecar=await write(sourceBytes.slice(),sidecarMarks);
 throwIfPdfExportAborted(request.signal);
 const includeSourceAnnotations=(importedEdits??[]).flatMap(edit=>{const match=/^([1-9]\d*)R(\d*)$/.exec(edit.sourceId);return match?[`${edit.pageIndex}:ref:${match[1]}:${Number(match[2]||0)}`]:[];});
 const {xfdf,summary}=await buildXfdfFromAnnotatedPdf({sourceBytes,annotatedBytes:sidecar.bytes,pdfFileName:fileName,includeSourceAnnotations});
 throwIfPdfExportAborted(request.signal);
 if(request.format==='xfdf')return {blob:new Blob([xfdf],{type:'application/vnd.adobe.xfdf'}),fileName:xfdfFileNameForPdf(fileName),written:summary.written,updated:sidecar.audit.updated,removed:sidecar.audit.removed};
 const pdf=await write(sourceBytes.slice(),request.annotationsByPage);
 throwIfPdfExportAborted(request.signal);
 const thumbs=await renderBundleThumbnails({annotatedBytes:pdf.bytes,pageNumbers:[...new Set([...summary.pages,...(importedEdits??[]).map(edit=>edit.pageIndex)])].map((n:number)=>n+1)});
 throwIfPdfExportAborted(request.signal);
 const now=new Date(),exportedAt=now.toISOString();
 const hash=async(data:Uint8Array)=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',data.slice().buffer))].map(b=>b.toString(16).padStart(2,'0')).join('');
 const sourceSha256=await hash(sourceBytes);
 const marks={total:summary.written+(summary.customStamps||0),byKind:summary.byElement,formFields:summary.fields,notInXfdf:summary.customStamps||0,changedSourceMarks:sidecar.audit.updated,deletedSourceMarks:sidecar.audit.removed};
 // Review sidecars address the untouched source PDF, including its original
 // ordinal gaps. Filter hidden/removed scopes without renumbering that source.
 const sourcePageCount=(await PDFDocument.load(sourceBytes)).getPageCount();
 const identity=request.documentIdentity;
 const projected=identity?projectDrawingHistory(request.historyRows??[],identity.floorId,identity.assetId):[];
 const historyRows=projected.flatMap(row=>{
  const scopes=row.scopes.filter(scope=>scope.pageIndex!==null&&scope.pageIndex<sourcePageCount&&included(scope.pageIndex));
  if(!scopes.length)return [];
  return projectDrawingHistory([{...row,scopes}],identity!.floorId,identity!.assetId);
 });
 const pages=identity?Array.from({length:sourcePageCount},(_,pageIndex)=>({...identity,pageIndex,sheetNumber:pageIndex+1})):[];
 const audit=buildAuditLog({rows:resolveDrawingHistoryPages(historyRows,pages),document:{name:fileName,sourceSha256},exportedAt,marks,historyAvailable:Boolean(identity&&request.historyAvailable)});
 audit.coverage.note += " History lists only included pages in this source PDF; unavailable pages and other assets are excluded. Recorded web drawing commands only; tracking begins when enabled. Older and unwrapped client changes are not reconstructed. At most the latest 500 walkthrough events within the response size limit are included; whole events beyond either limit are omitted.";
 const coverage=audit.coverage;
 const encoder=new TextEncoder(),json=(value:unknown)=>encoder.encode(JSON.stringify(value,null,2)+'\n');
 const content:Array<{name:string;data:Uint8Array}>=[{name:'annotations.xfdf',data:encoder.encode(xfdf)},{name:'audit-log.json',data:json(audit)},...thumbs.files];
 const files=await Promise.all(content.map(async f=>({name:f.name,bytes:f.data.length,sha256:await hash(f.data)})));
 const manifest={format:'survey-review-bundle',version:1,exportedAt,source:{name:fileName,sha256:sourceSha256,bytes:sourceBytes.length,changed:false},marks,history:coverage,thumbnails:{pages:thumbs.pages,truncated:thumbs.truncated},files};
 const zip=createStoredZip([{name:'manifest.json',data:json(manifest)},...content],{date:now});
 throwIfPdfExportAborted(request.signal);
 return {blob:new Blob([zip as Uint8Array<ArrayBuffer>],{type:'application/zip'}),fileName:fileName.replace(/\.pdf$/i,' review.zip'),written:summary.written,updated:pdf.audit.updated,removed:pdf.audit.removed};
}
