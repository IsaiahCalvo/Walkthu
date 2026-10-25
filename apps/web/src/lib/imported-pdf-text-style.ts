import {validTextFormat, type AnnotationTextFormat} from './annotation-text';
/** Survey imports FreeText as one uniform text object, not arbitrary RC runs. */
export type ImportedPdfTextStyle=Pick<AnnotationTextFormat,'fontFamily'|'bold'|'italic'|'underline'|'strike'|'textAlign'|'verticalAlign'> & {value?:string;fontSizePx?:number;color?:string};
export const IMPORTED_TEXT_MAX_LENGTH=8192;
const keys=new Set(['value','fontSizePx','color','fontFamily','bold','italic','underline','strike','textAlign','verticalAlign']);
export function validImportedPdfTextStyle(value:unknown):value is ImportedPdfTextStyle{
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(key=>!keys.has(key)))return false;
 const {value:text,fontSizePx,color,...format}=value as ImportedPdfTextStyle;
 return (text===undefined||typeof text==='string'&&Array.from(text).length<=IMPORTED_TEXT_MAX_LENGTH&&!/[\u0000]/.test(text))
 &&(fontSizePx===undefined||typeof fontSizePx==='number'&&Number.isFinite(fontSizePx)&&fontSizePx>=6&&fontSizePx<=200)
 &&(color===undefined||typeof color==='string'&&/^#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(color))&&validTextFormat(format);
}
export function importedTextNeedsLayout(text:ImportedPdfTextStyle|undefined){return Boolean(text&&Object.keys(text).some(key=>key!=='color'));}
