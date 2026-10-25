import type {ReactNode} from "react";
export type PdfToolSource={id:string;name:string;getBytes:()=>Promise<Uint8Array>};
export default function PdfToolsDialog(props:{open:boolean;onClose:()=>void;sources?:PdfToolSource[];others?:PdfToolSource[];initialTool?:string|null;onSave?:((files:File[])=>Promise<void>)|null;onOpen?:((file:File)=>void)|null}):ReactNode;
