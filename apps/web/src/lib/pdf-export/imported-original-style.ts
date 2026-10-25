import {parseDefaultAppearanceString,parseDefaultStyleString} from "./survey/freeTextDefaults";
import {PDFArray,PDFDict,PDFName,PDFNumber,PDFString,PDFHexString} from 'pdf-lib';
import type {ImportedPdfAnnotationStyle} from '../imported-pdf-annotation-edit-contract';

/** Dictionary defaults shared by selection readback and the semantic PDF writer. */
export function importedOriginalStyle(annotation:PDFDict):ImportedPdfAnnotationStyle {
 const color=(key:string)=>{
  const value=annotation.lookup(PDFName.of(key));if(!(value instanceof PDFArray))return undefined;
  const numbers=value.asArray().map(component=>component instanceof PDFNumber?component.asNumber():NaN);
  if(!numbers.every(Number.isFinite))return undefined;
  const channels=numbers.length===1?[numbers[0]!,numbers[0]!,numbers[0]!]:numbers.length===3?numbers:numbers.length===4?numbers.slice(0,3).map(c=>1-Math.min(1,c+numbers[3]!)):null;
  return channels?`#${channels.map(c=>Math.round(Math.max(0,Math.min(1,c))*255).toString(16).padStart(2,'0')).join('')}`:undefined;
 };
 const border=annotation.lookup(PDFName.of('BS')),width=border instanceof PDFDict?border.lookup(PDFName.of('W')):null,opacity=annotation.lookup(PDFName.of('CA'));
 const string=(key:string)=>{const value=annotation.lookup(PDFName.of(key));return value instanceof PDFString||value instanceof PDFHexString?value.decodeText():'';};
 const da=parseDefaultAppearanceString(string('DA')),ds=parseDefaultStyleString(string('DS'));
 const fontColor=ds?.fontColor??da?.fontColor;
 const textColor=fontColor?`#${fontColor.map(c=>Math.round(Math.max(0,Math.min(1,c))*255).toString(16).padStart(2,'0')).join('')}`:'#000000';
 const subtype=annotation.lookup(PDFName.of('Subtype'));
 const text=subtype instanceof PDFName&&subtype.decodeText()==='FreeText'?{value:string('Contents'),fontSizePx:(da?.fontSize??ds?.fontSize??12)*4/3,fontFamily:da?.fontName??ds?.fontName??'Helvetica',color:textColor,textAlign:ds?.textAlign??'left' as const}:undefined;
 return {...(text?{text}:{}),...(color('C')?{color:color('C')}:{}),fillColor:color('IC')??'none',widthPx:width instanceof PDFNumber?width.asNumber()*4/3:8/3,opacity:opacity instanceof PDFNumber?Math.max(0,Math.min(1,opacity.asNumber())):1};
}
