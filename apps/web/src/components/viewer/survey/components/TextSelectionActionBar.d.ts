import type {ComponentType} from 'react';
export type TextSelectionActionBarProps={selection:unknown;activeMarkupTypes?:string[];paintByMark?:Record<string,{color:string;opacity:number}>;focusedPaintMark?:string|null;linkEditorOpen?:boolean;linkEditorPosition?:{left:number;top:number;width:number}|null;linkMode?:string;linkValue?:string;linkError?:string;onAction:(kind:string)=>void;onFocusPaint:(kind:string)=>void;onLinkModeChange:(mode:string)=>void;onLinkValueChange:(value:string)=>void;onLinkSubmit:()=>void;onLinkOpen:()=>void;onLinkRemove:()=>void;onLinkEscape?:()=>void;onLinkCancel:()=>void};
declare const TextSelectionActionBar:ComponentType<TextSelectionActionBarProps>;
export default TextSelectionActionBar;
