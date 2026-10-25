import type {ImportedPdfAnnotationStyle} from './imported-pdf-annotation-edit-contract';
/** Copied source opacity is readback, not a request to replace its appearance. */
export function importedPdfPaintOverrides(style:ImportedPdfAnnotationStyle|undefined,sourceOpacity:number|null=1):ImportedPdfAnnotationStyle {
 const overrides={...style};
 if(sourceOpacity===null||overrides.opacity===sourceOpacity)delete overrides.opacity;
 return overrides;
}
