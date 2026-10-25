export function buildXfdfFromAnnotatedPdf(input:{sourceBytes:Uint8Array;annotatedBytes:Uint8Array;pdfFileName?:string;includeSourceAnnotations?:string[]}):Promise<{xfdf:string;summary:{written:number;byElement:Record<string,number>;skipped:number;pages:number[];customStamps:number;fields:number}}>;
export function xfdfFileNameForPdf(name:string):string;
