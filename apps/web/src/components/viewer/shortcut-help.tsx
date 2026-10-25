"use client";
import "./survey/shortcut-help.css";
import KeyboardShortcutsOverlay from './survey/components/KeyboardShortcutsOverlay';

/** Host-owned view/document handlers add their chords only once wired. */
export function ShortcutHelp({isActive,readonly=false,supportedChords=[]}:{isActive:boolean;readonly?:boolean;supportedChords?:readonly string[]}) {
 return isActive ? <KeyboardShortcutsOverlay isActive={isActive} readonly={readonly} supportedChords={supportedChords}/> : null;
}
export {openKeyboardShortcuts} from './survey/utils/keyboardShortcuts';
