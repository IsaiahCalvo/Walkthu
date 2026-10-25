export function renderBundleThumbnails(input:{annotatedBytes:Uint8Array;pageNumbers:number[]}):Promise<{files:Array<{name:string;data:Uint8Array}>;pages:number[];truncated:boolean}>;
