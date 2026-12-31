// Walkthru's types for Survey's pastedText.js.
/** `text` with the signs nobody sees taken out, and every kind of line break as "\n". */
export function cleanPastedText(text: unknown): string;
/** Once, at the start: words pasted from Word or a web page go in without their hidden signs. */
export function cleanEveryPaste(win?: Window): void;
