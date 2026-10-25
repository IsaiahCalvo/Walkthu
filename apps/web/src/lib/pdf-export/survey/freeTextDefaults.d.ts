type Defaults={fontName?:string;fontSize?:number;fontColor?:number[];textAlign?:"left"|"center"|"right"|"justify"};
export function parseDefaultAppearanceString(value:string):Defaults|null;
export function parseDefaultStyleString(value:string):Defaults|null;
