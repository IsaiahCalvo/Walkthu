export function computeFitScale(options:{mode:string;pageW:number;pageH:number;viewportW:number;viewportH:number;padX?:number;gap?:number;padTop?:number;padBottom?:number;maxPageWidth?:number|null}):number;
export function sanitizeZoomInput(raw:unknown):string;
export function parseZoomPercentInput(raw:unknown):number|null;
export const ZOOM_INPUT_MIN_PERCENT:number;
export const ZOOM_INPUT_MAX_PERCENT:number;

export function resolvePageInput(raw:unknown,numPages:number):number|null;
