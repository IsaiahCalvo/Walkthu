import {PDFDict,PDFName,type PDFDocument,type PDFPage} from 'pdf-lib';
import type {ImportedPdfAnnotationStyle} from '../imported-pdf-annotation-edit-contract';
import {importedOriginalStyle} from './imported-original-style';
import {writeTextAnnotation,standardFonts} from './text-appearance';
import {layoutFlattenedText,type SurveyTextFonts} from './survey/textLayout';
import type {ImportedPdfTextStyle} from '../imported-pdf-text-style';
/** Same source layout used for the edited raster and exported FreeText AP. */
export function importedTextReflowHeight(text:ImportedPdfTextStyle,widthPx:number,fonts:SurveyTextFonts):number{
 const fontSize=text.fontSizePx??16;
 const layout=layoutFlattenedText({text:text.value??'',width:widthPx,height:100000,fontSize,fontFamily:text.fontFamily??'Helvetica',bold:text.bold,italic:text.italic,underline:text.underline,strikethrough:text.strike,textAlign:text.textAlign??'left',verticalAlign:'top',lineHeight:1.16},fonts);
 if(layout.droppedCodePoints.size)throw new Error('A PDF font could not represent part of this text.');
 return Math.max(fontSize*1.31+12,(layout.lines.at(-1)?.appBaseline??fontSize)+fontSize*.35+6);
}
export function writeImportedTextAppearance(doc:PDFDocument,page:PDFPage,original:PDFDict,style:ImportedPdfAnnotationStyle,widthPt:number,heightPt:number,fonts?:SurveyTextFonts){
 const source=importedOriginalStyle(original),text={...source.text,...style.text};
 const ref=writeTextAnnotation({type:'text',id:'imported-text',leftPct:0,topPct:0,widthPct:1,heightPct:1,value:text.value??'',fontSizePx:text.fontSizePx??16,color:text.color??'#000000',opacity:style.opacity??source.opacity??1,callout:false,lineStyle:style.lineStyle??'solid',format:{cloudIntensity:style.cloudIntensity??source.cloudIntensity??2,fontFamily:text.fontFamily??'Helvetica',bold:text.bold,italic:text.italic,underline:text.underline,strike:text.strike,textAlign:text.textAlign,verticalAlign:text.verticalAlign,borderColor:style.color??source.color??'#000000',borderWidth:style.widthPx??source.widthPx??8/3,borderOpacity:style.borderOpacity??style.opacity??source.opacity??1,fillColor:(style.fillColor??source.fillColor)==='none'?'transparent':style.fillColor??source.fillColor,fillOpacity:(style.fillOpacity??1)*(style.opacity??source.opacity??1)}},{pdfDoc:doc,page,media:{widthPt,heightPt},rotation:0,userUnit:1,textFonts:fonts??standardFonts(doc)});
 if(!ref)throw new Error('Enter text before saving.');
 const generated=doc.context.lookup(ref) as PDFDict;
 for(const key of ['AP','DA','DR','RC','Contents','C','CA','BS','Border','IC','Q','BE']){
  const value=generated.get(PDFName.of(key));if(value)original.set(PDFName.of(key),value);else original.delete(PDFName.of(key));
 }
}
