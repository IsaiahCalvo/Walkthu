export type HistoryEntry={key:string;ms:number;page:number|null;status:string;kind:string;glyph:string;verb:string;noun:string;suffix:string;actorName:string;actorShort:string;row:Record<string,unknown>};
export type HistoryGroup={key:string;entries:HistoryEntry[];first:HistoryEntry;last:HistoryEntry;count:number};
export const HISTORY_STATUS_LEGEND:readonly {id:string;label:string}[];
export const HISTORY_FILTERS:readonly {id:string;label:string}[];
export function historyClockLabel(ms:number):string;
export function buildHistoryFeed(rows:readonly unknown[],opts?:{currentUserId?:string|null;filter?:string;statuses?:string[]|null;query?:string;now?:number;markIds?:string[]|null}):{items:Array<{type:'day';label:string;key:string}|{type:'group';group:HistoryGroup}>;groupCount:number};
