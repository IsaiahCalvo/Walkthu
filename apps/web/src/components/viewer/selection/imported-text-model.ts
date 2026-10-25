import type {AnnotationTextFormat} from '@/lib/annotation-text';
import type {ImportedPdfAnnotationStyle} from '@/lib/imported-pdf-annotation-edit-contract';
import type {ImportedPdfTextStyle} from '@/lib/imported-pdf-text-style';
import type {PdfImportedAnnotation} from '../pdf-imported-annotations';
export type SelectedTextPatch={color?:string;opacity?:number;fontSizePx?:number;format?:AnnotationTextFormat;value?:string;lineStyle?:ImportedPdfAnnotationStyle['lineStyle']};
export function importedTextModel(annotation:PdfImportedAnnotation):ImportedPdfTextStyle{
 return {value:annotation.contents,fontFamily:'Helvetica',fontSizePx:16,color:'#000000',...annotation.sourceText,...annotation.style?.text};
}
export function importedTextFormat(annotation:PdfImportedAnnotation):AnnotationTextFormat{
 const {value:_,color:__,fontSizePx:___,...text}=importedTextModel(annotation);void _;void __;void ___;
 const style={...annotation.sourceTextStyle,...annotation.style};
 return {...text,cloudIntensity:style?.cloudIntensity??2,borderColor:style?.color??annotation.metadata.color??'#000000',borderWidth:style?.widthPx??(annotation.metadata.borderWidth??2)*4/3,borderOpacity:style?.borderOpacity??style?.opacity??annotation.sourceOpacity??1,fillColor:(style?.fillColor??annotation.metadata.fillColor??'none')==='none'?'transparent':style?.fillColor??annotation.metadata.fillColor,fillOpacity:style?.fillOpacity??1};
}
/** Translate the source Text controls without conflating font size and border width. */
export function importedTextPatch(annotation:PdfImportedAnnotation,patch:SelectedTextPatch):ImportedPdfAnnotationStyle{
 const style={...annotation.style},current=importedTextModel(annotation),format=importedTextFormat(annotation),text={...style.text};
 if(patch.color!==undefined&&patch.color!==current.color)text.color=patch.color;
 if(patch.fontSizePx!==undefined&&patch.fontSizePx!==current.fontSizePx)text.fontSizePx=patch.fontSizePx;
 if(patch.value!==undefined&&patch.value!==current.value)text.value=patch.value;
 if(patch.opacity!==undefined)style.opacity=patch.opacity;
 if(patch.lineStyle!==undefined)style.lineStyle=patch.lineStyle;
 for(const key of ['fontFamily','bold','italic','underline','strike','textAlign','verticalAlign'] as const){const value=patch.format?.[key];if(value!==undefined&&value!==format[key])Object.assign(text,{[key]:value});}
 const fields={cloudIntensity:'cloudIntensity',borderColor:'color',borderWidth:'widthPx',borderOpacity:'borderOpacity',fillColor:'fillColor',fillOpacity:'fillOpacity'} as const;
 for(const key of Object.keys(fields) as (keyof typeof fields)[]){const value=patch.format?.[key];if(value!==undefined&&value!==format[key])Object.assign(style,{[fields[key]]:value==='transparent'?'none':value});}
 if(Object.keys(text).length)style.text=text;
 return style;
}
