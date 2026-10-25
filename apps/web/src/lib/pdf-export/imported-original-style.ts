import {parseDefaultAppearanceString,parseDefaultStyleString} from "./survey/freeTextDefaults";
import {PDFArray,PDFDict,PDFName,PDFNumber,PDFString,PDFHexString,PDFRawStream} from 'pdf-lib';
import type {ImportedPdfTextStyle} from '../imported-pdf-text-style';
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
 const ap=annotation.lookup(PDFName.of('AP')),normal=ap instanceof PDFDict?ap.lookup(PDFName.of('N')):undefined;
 const marker=normal instanceof PDFRawStream?normal.dict.lookup(PDFName.of('WalkthruTextFrame')):undefined,marked=marker instanceof PDFNumber&&marker.asNumber()===1;
 // Basic wrappers retain source APs whose DA may describe the border.
 const fontColor=ds?.fontColor??da?.fontColor;
 const textColor=fontColor?`#${fontColor.map(c=>Math.round(Math.max(0,Math.min(1,c))*255).toString(16).padStart(2,'0')).join('')}`:'#000000';
 const subtype=annotation.lookup(PDFName.of('Subtype'));
 let text:ImportedPdfTextStyle|undefined=subtype instanceof PDFName&&subtype.decodeText()==='FreeText'?{value:string('Contents'),fontSizePx:(da?.fontSize??ds?.fontSize??12)*4/3,fontFamily:da?.fontName??ds?.fontName??'Helvetica',color:textColor,textAlign:ds?.textAlign??'left' as const}:undefined;
 // Only our uniform exports use this richer readback; old imported runs keep
 // their source baseline. DA names are resource keys, not font-family labels.
 if(marked&&text){
  const resources=annotation.lookup(PDFName.of('DR')),fonts=resources instanceof PDFDict?resources.lookup(PDFName.of('Font')):undefined;
  const font=fonts instanceof PDFDict&&da?.fontName?fonts.lookup(PDFName.of(da.fontName)):undefined,base=font instanceof PDFDict?font.lookup(PDFName.of('BaseFont')):undefined;
  const baseName=base instanceof PDFName?base.decodeText().replace(/^[A-Z]{6}\+/,''):undefined;
  const css=string('DS'),field=(name:string)=>css.match(new RegExp(`(?:^|;)\\s*${name}\\s*:\\s*([^;]+)`,'i'))?.[1]?.trim();
  const weight=field('font-weight'),slant=field('font-style'),decoration=field('text-decoration'),vertical=field('vertical-align'),q=annotation.lookup(PDFName.of('Q'));
  text={...text,fontSizePx:(da?.fontSize??ds?.fontSize??12)*(4/3),fontFamily:ds?.fontName??baseName??text.fontFamily,
   bold:weight?weight==='bold'||Number(weight)>=600:/bold/i.test(baseName??''),
   italic:slant?slant==='italic'||slant==='oblique':/italic|oblique/i.test(baseName??''),
   underline:/\bunderline\b/i.test(decoration??''),strike:/\bline-through\b/i.test(decoration??''),
   textAlign:ds?.textAlign??(q instanceof PDFNumber&&q.asNumber()===1?'center':q instanceof PDFNumber&&q.asNumber()===2?'right':'left'),
   verticalAlign:vertical==='middle'||vertical==='bottom'?vertical:'top'};
 }
 const effect=annotation.lookup(PDFName.of('BE')),effectName=effect instanceof PDFDict?effect.lookup(PDFName.of('S')):undefined,intensity=effect instanceof PDFDict?effect.lookup(PDFName.of('I')):undefined;
 const borderName=border instanceof PDFDict?border.lookup(PDFName.of('S')):undefined;
 const lineStyle=effectName===PDFName.of('C')?'cloud':borderName===PDFName.of('D')?'dashed':'solid';
 return {lineStyle,...(intensity instanceof PDFNumber?{cloudIntensity:Math.min(20,Math.max(1,intensity.asNumber()))}:{}),...(text?{text}:{}),...(color('C')?{color:color('C')}:{}),fillColor:color('IC')??'none',widthPx:width instanceof PDFNumber?width.asNumber()*4/3:8/3,opacity:opacity instanceof PDFNumber?Math.max(0,Math.min(1,opacity.asNumber())):1};
}
