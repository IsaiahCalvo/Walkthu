export function assignShortcut(original:string,chord:string|null):string|null;
export function resetShortcut(original:string):string|null;
export function shortcutBinding(chord:string):string;
export function canAssignShortcut(chord:string):boolean;
export function eventChord(event:Pick<KeyboardEvent,'key'|'metaKey'|'ctrlKey'|'altKey'|'shiftKey'>):string|null;
export function installShortcutRemapping(enabled?:()=>boolean):()=>void;
