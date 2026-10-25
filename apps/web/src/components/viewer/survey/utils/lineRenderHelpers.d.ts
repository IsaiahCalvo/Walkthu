type Attributes=Record<string,string|number>;
export function buildArrowheadRenderSpec(style:string,tipX:number,tipY:number,angle:number,color:string,width:number):{kind:string;polygon?:Attributes;circle?:Attributes;polyline?:Attributes;line?:Attributes};
export function lineEndingBodyInset(style:string,width:number):number;
export function insetOpenPolylinePoints(points:{x:number;y:number}[],startInset?:number,endInset?:number):{x:number;y:number}[];
