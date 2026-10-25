export function isShortcutsSheetKey(event:Pick<KeyboardEvent,'key'|'code'|'altKey'|'metaKey'|'ctrlKey'|'shiftKey'>):boolean;
export function isSnappingToggleKey(event:KeyboardEvent):boolean;
export function openKeyboardShortcuts():void;
export function shortcutSectionsFor(options?:{isDesktopApp?:boolean;supportedChords?:readonly string[];readonly?:boolean}): {title:string;items:{chords:string[];label:string}[]}[];
export function chordKeycaps(chord:string,options?:{isMac?:boolean}):string[];
