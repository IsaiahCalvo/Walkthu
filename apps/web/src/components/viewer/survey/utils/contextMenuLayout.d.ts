export type MarkMenuItem = {key:string;label:string;disabled?:boolean;onClick:()=>void;submenu?:MarkMenuItem[]};
export type MarkMenuLayout = {quick:MarkMenuItem[];rows:MarkMenuItem[]};
export function layoutContextMenuItems(items:MarkMenuItem[]):MarkMenuLayout|null;
