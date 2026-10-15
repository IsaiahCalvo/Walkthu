export type ReadonlyInputContext = { canvas: boolean };
type KeyboardInput = Pick<KeyboardEvent, "key"|"ctrlKey"|"metaKey"|"altKey"|"shiftKey">;

export function readonlyKeyPolicy(event: KeyboardInput, context: ReadonlyInputContext): "allow"|"block"|"navigation" {
  const key=event.key.toLowerCase();
  // Native paragraph/list Delete joins Y.Text before the readonly Store check.
  // Tab must still leave a readonly editor through normal browser focus order.
  if(key === "tab")return "navigation";
  if(["delete","backspace","enter"].includes(key))return "block";
  if(context.canvas && key.startsWith("arrow"))return "navigation";
  if(event.ctrlKey || event.metaKey) {
    if(key === "l" && event.shiftKey)return "block";
    const navigation=["a","c","f","p","l","r","t","n","w","+","-","=","home","end","pageup","pagedown","escape"].includes(key) || /^[0-9]$/.test(key) || key.startsWith("arrow");
    return navigation ? "allow" : "block";
  }
  // Keep native canvas Select, Pan, temporary Space-pan and viewport shortcuts.
  if(event.altKey)return ["0","1","2"].includes(key) && context.canvas ? "allow" : ["home","end","pageup","pagedown","escape"].includes(key) || key.startsWith("arrow") ? "navigation" : "block";
  if(key === " ")return context.canvas ? "allow" : "navigation";
  if(context.canvas && ["h","v"].includes(key))return "allow";
  if(key.length === 1 && !event.altKey)return "block";
  return "allow";
}

export function isNotesMediaKeyboard(event: Event): boolean {
  return ["keydown","keyup","keypress"].includes(event.type) && typeof event.composedPath === "function" && event.composedPath().some(target=>typeof Element !== "undefined" && target instanceof Element && target.matches("audio,video"));
}

/** Run at host bubble, after UA controls and before native document keymaps. */
export function guardNotesMediaKeyboard(event: Event): boolean {
  if(!isNotesMediaKeyboard(event))return false;
  event.stopPropagation();
  return true;
}

export function guardReadonlyInput(event: Event, context: ReadonlyInputContext): boolean {
  // The host bubble guard isolates these keys after browser player handlers.
  if(isNotesMediaKeyboard(event))return false;
  const policy=event.type === "keydown" ? readonlyKeyPolicy(event as KeyboardEvent,context) : ["beforeinput","paste","cut","drop"].includes(event.type) ? "block" : "allow";
  if(policy === "allow")return false;
  event.stopImmediatePropagation();
  if(policy === "block")event.preventDefault();
  return true;
}
/** Stop only gestures originating in readonly document blank space. */
export function guardReadonlyBarePointer(event: Pick<PointerEvent, "type" | "pointerId" | "stopImmediatePropagation">, blocked: Set<number>, startsOnBlank: boolean): boolean {
  if (event.type === "pointerdown") {
    if (!startsOnBlank) return false;
    blocked.add(event.pointerId);
  } else if (event.type === "pointerup" || event.type === "pointercancel") {
    if (!blocked.delete(event.pointerId)) return false;
  } else return false;
  event.stopImmediatePropagation();
  return true;
}
