export const DUPLICATE_OFFSET_PAGE_UNITS:16;
export function planFamilyMarkPaste<T extends {id:string}>(clipboard:{items:{kind:"mark";object:T}[]},options:{dx?:number;dy?:number;translate:(object:T,dx:number,dy:number)=>T;newId?:()=>string;makeOwn:(object:T)=>void;applyScope:(object:T,scope:unknown)=>void;scope?:unknown}):T[];
